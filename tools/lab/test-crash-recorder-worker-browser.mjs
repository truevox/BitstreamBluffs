/**
 * P0 #122: observe actual production GhostRecorder finalization without
 * modifying the source-pinned physics runner. Replay each captured terminal
 * tape through a fresh RunScene/TapePlayer on main and in a real module Worker.
 */
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,stat} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname,resolve,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {build} from 'vite';
import {chromium} from 'playwright';
import {createHash} from 'node:crypto';

const root=process.cwd();
const dist=await mkdtemp(resolve(tmpdir(),'bsb122-crash-recorder-'));
let server,browser;
const sourceSha=createHash('sha256')
  .update(await readFile(resolve(root,'tools/lab/qa-real-physics-runner.mjs'))).digest('hex');

try{
  await build({
    configFile:false,
    root,
    publicDir:false,
    resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
    build:{outDir:dist,emptyOutDir:true,rollupOptions:{input:{qa:resolve(root,'tools/lab/qa-real-physics-recorder.html')}}},
  });
  server=createServer(async(req,res)=>{
    const pathname=decodeURIComponent(new URL(req.url,'http://local.invalid').pathname);
    const rel=pathname.slice(1);
    if(pathname==='/favicon.ico'){res.writeHead(204).end();return;}
    const file=resolve(dist,rel);
    if(!rel||!file.startsWith(dist+sep)){res.writeHead(403).end();return;}
    try{
      if(!(await stat(file)).isFile())throw Error('missing');
      res.writeHead(200,{
        'Content-Type':extname(file)==='.js'?'text/javascript':'text/html',
        'Cache-Control':'no-store',
      }).end(await readFile(file));
    }catch{res.writeHead(404).end();}
  });
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  browser=await chromium.launch({
    executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
    headless:true,
    args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'],
  });
  const page=await browser.newPage({viewport:{width:960,height:540}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.stack||error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.goto('http://127.0.0.1:'+server.address().port+'/tools/lab/qa-real-physics-recorder.html',
    {waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>!!window.__realPhysicsRecorderQa,{timeout:15000});

  const outcome=await page.evaluate(async()=>{
    const qa=window.__realPhysicsRecorderQa;
    const masks=[0,1,2,4,8,16,32,64,128,256,512,1024,2047];
    const targetTicks=36000;
    const selected=[];
    const scanned=[];
    let actualTicks=0;
    let episodes=0;
    while(actualTicks<targetTicks){
      if(episodes>=1000)throw Error('crash-recorder cohort safety cap reached');
      const biomeMask=masks[episodes%masks.length];
      const policy=episodes%2?'tricks':'neutral';
      const spec={
        seed:'BB-300S-AGGREGATE-'+episodes,
        biomeMask,
        level:12,
        policy,
        ticks:Math.min(1200,targetTicks-actualTicks),
        stubRender:true,
      };
      const main=qa.run(spec);
      if(!Number.isSafeInteger(main.tick)||main.tick<1||main.tick>spec.ticks)
        throw Error('invalid real-physics cohort progress at episode '+episodes);
      scanned.push({seed:spec.seed,tick:main.tick,crashed:main.crashed,cause:main.crashWitness?.cause||null});
      if(main.crashed){
        if(!main.terminalReceipt?.tape)
          throw Error('a crash-ending run had no production terminal recorder receipt: '+spec.seed);
        selected.push({spec,main});
      }else if(main.terminalReceipt){
        throw Error('surviving run unexpectedly emitted a crash terminal receipt: '+spec.seed);
      }
      actualTicks+=main.tick;
      episodes++;
    }
    if(actualTicks!==targetTicks)
      throw Error('crash-recorder cohort did not reach exactly 300 simulated seconds');
    if(episodes!==43||selected.length!==28)
      throw Error('pinned 300-second cohort changed: episodes='+episodes+' crashes='+selected.length);
    const selectedCauses=new Set(selected.map(row=>row.main.crashWitness?.cause));
    if(!selectedCauses.has('hazard')||!selectedCauses.has('terrain'))
      throw Error('full crash cohort must include both real hazard and terrain deaths: '+JSON.stringify(scanned));

    const workerCall=(spec,kind,tape,id)=>{
      const worker=qa.spawn();
      return new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>{
          worker.terminate();
          reject(Error('terminal recorder Worker timeout '+id));
        },60000);
        worker.onmessage=event=>{
          clearTimeout(timeout);
          worker.terminate();
          if(event.data?.id!==id){reject(Error('terminal recorder Worker id mismatch '+id));return;}
          if(event.data.kind==='terminal-physics-qa-error'){reject(Error(event.data.error));return;}
          if(event.data.kind!=='terminal-physics-qa-result'){reject(Error('terminal recorder Worker invalid response'));return;}
          resolve(event.data.result);
        };
        worker.onerror=event=>{clearTimeout(timeout);worker.terminate();reject(Error(event.message));};
        worker.onmessageerror=()=>{clearTimeout(timeout);worker.terminate();reject(Error('terminal recorder Worker decode error'));};
        worker.postMessage({kind,spec,tape,id});
      });
    };
    const normalizeReceipt=receipt=>{
      const out=structuredClone(receipt);
      if(out.record){
        delete out.record.id;
        delete out.record.startedAt;
        delete out.record.endedAt;
        delete out.record.ledgerHash;
      }
      if(out.tape){
        delete out.tape.runId;
        delete out.tape.startedAt;
        delete out.tape.endedAt;
      }
      if(out.recorder?.header)delete out.recorder.header.startedAt;
      return out;
    };
    const summary=[];
    for(let i=0;i<selected.length;i++){
      const {spec,main}=selected[i];
      const receipt=main.terminalReceipt;
      const recorder=receipt.recorder;
      const tape=receipt.tape;
      if(!recorder||!tape||!receipt.recorderClearedByProduction)
        throw Error('production recorder was not captured before the real clear boundary: '+spec.seed);
      if(receipt.record?.cause!=='crash'||receipt.record.id!==tape.runId||receipt.recordLedgerValid!==true)
        throw Error('RunRecord/GhostTape identity or terminal cause mismatch: '+spec.seed);
      if(recorder.lastTick!==tape.endTick||recorder.lastTick!==main.tick-1)
        throw Error('terminal tick accounting mismatch: '+spec.seed);
      if(recorder.fingerprintErrorCount!==0||recorder.fingerprints.length!==Math.floor(recorder.lastTick/120))
        throw Error('incomplete terminal recorder fingerprints: '+spec.seed);
      const expectedTicks=Array.from({length:Math.floor(recorder.lastTick/120)},(_,n)=>(n+1)*120);
      if(JSON.stringify(recorder.fingerprints.map(row=>row.tick))!==JSON.stringify(expectedTicks)||
         JSON.stringify(recorder.checkpoints.map(row=>row[0]))!==JSON.stringify(expectedTicks)||
         JSON.stringify(tape.checkpoints.map(row=>row[0]))!==JSON.stringify(expectedTicks))
        throw Error('recorder/tape checkpoint coverage mismatch: '+spec.seed);
      if(JSON.stringify(recorder.inputs)!==JSON.stringify(tape.inputs)||
         JSON.stringify(recorder.checkpoints)!==JSON.stringify(tape.checkpoints))
        throw Error('finished GhostTape differs from pre-clear recorder input/checkpoint bytes: '+spec.seed);
      if(JSON.stringify(recorder.fingerprints.map(({tick,combined})=>({tick,combined})))!==
         JSON.stringify(main.checkpoints.map(({tick,combined})=>({tick,combined}))))
        throw Error('terminal recorder fingerprints differ from full causal report: '+spec.seed);
      if(!Array.isArray(tape.inputs)||tape.inputs.length===0||!tape.trace)
        throw Error('terminal tape omitted inputs or trace: '+spec.seed);
      if(receipt.crash.cause!==main.crashWitness?.cause||receipt.crash.tick!==main.tick)
        throw Error('fatal cause/tick witness mismatch: '+spec.seed);
      if(Math.round(receipt.record.score)!==Math.round(main.score)||
         receipt.record.distanceM!==Math.floor(main.distance))
        throw Error('terminal RunRecord does not reconcile with RunScene: '+spec.seed);

      const worker=await workerCall(spec,'run-terminal-physics-qa',null,100+i);
      if(JSON.stringify({
        seed:worker.seed,tick:worker.tick,crashed:worker.crashed,score:worker.score,
        distance:worker.distance,checkpoints:worker.checkpoints,
      })!==JSON.stringify({
        seed:main.seed,tick:main.tick,crashed:main.crashed,score:main.score,
        distance:main.distance,checkpoints:main.checkpoints,
      })||JSON.stringify(normalizeReceipt(worker.terminalReceipt))!==JSON.stringify(normalizeReceipt(receipt))||
         JSON.stringify(worker.crashWitness)!==JSON.stringify(main.crashWitness))
        throw Error('main/Worker crash-ending receipt mismatch: '+spec.seed);

      const replayMain=qa.replay(spec,tape);
      const replayWorker=await workerCall(spec,'replay-terminal-physics-qa',tape,200+i);
      const expectedFingerprints=recorder.fingerprints.map(({tick,combined})=>({tick,combined}));
      for(const [label,replay] of [['main',replayMain],['worker',replayWorker]]){
        if(!replay.crashed||replay.tick!==main.tick||replay.score!==main.score||
           replay.distance!==main.distance||replay.replay?.desync!==null||
           replay.replay?.checked!==tape.checkpoints.length||
           JSON.stringify(replay.checkpoints)!==JSON.stringify(main.checkpoints)||
           JSON.stringify(replay.recorderFingerprints)!==JSON.stringify(expectedFingerprints)||
           JSON.stringify(replay.crashWitness)!==JSON.stringify(main.crashWitness))
          throw Error(label+' TapePlayer replay diverged from captured crash receipt: '+spec.seed);
      }
      summary.push({
        seed:spec.seed,biomeMask:spec.biomeMask,policy:spec.policy,
        crash:main.crashWitness.cause,tick:main.tick,recordedSafeTick:tape.endTick,
        inputs:tape.inputs.length,causalCheckpoints:recorder.fingerprints.length,
        tapeCheckpoints:tape.checkpoints.length,mainAndWorkerParity:true,
        mainAndWorkerTapeReplay:true,
      });
    }
    return {actualTicks,episodes,scanned,summary};
  });

  assert.equal(outcome.actualTicks,36000);
  assert.equal(outcome.episodes,43);
  assert.equal(outcome.summary.length,28);
  assert.deepEqual(errors,[],'browser errors');
  console.log('PASS_REAL_RUNSCENE_CRASH_RECORDER_MAIN_WORKER_REPLAY',JSON.stringify({
    sourceSha,actualTicks:outcome.actualTicks,episodes:outcome.episodes,crashes:outcome.summary.length,scanned:outcome.scanned,receipts:outcome.summary,
  }));
}finally{
  await browser?.close();
  if(server)await new Promise(done=>server.close(done));
  await rm(dist,{recursive:true,force:true});
}

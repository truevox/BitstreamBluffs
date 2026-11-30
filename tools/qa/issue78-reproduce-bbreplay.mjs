/** #78: developer-only local .bbreplay -> real Matter reproduction, NEVER public verification.
 * An explicit file name is the expected SHA-256; no profile/identity files are read.
 */
import {createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {open,readFile,stat} from 'node:fs/promises';
import {basename,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {preview} from 'vite';
import {chromium} from 'playwright';
import {prepareReplayEvidence,compareReplayObservation} from '../../server/trust/replayEvidence.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const MAX_FILE=16*1024*1024;
const FILENAME=/^([a-f0-9]{64})(?: \([1-9][0-9]{0,5}\))?\.bbreplay$/i;
const refusal=()=>new Error('REFUSED: malformed, incompatible, or unverified local evidence');

export async function inspectEvidenceFile(filePath){
 const name=basename(filePath),match=FILENAME.exec(name);
 if(!match)throw refusal();
 let fd;
 try{
  fd=await open(filePath,constants.O_RDONLY|(constants.O_NOFOLLOW||0));
  const before=await fd.stat();
  if(!before.isFile()||before.size<=0||before.size>MAX_FILE)throw refusal();
  const bytes=new Uint8Array(await fd.readFile());
  const after=await fd.stat();
  if(bytes.length!==before.size||after.size!==before.size||
    after.mtimeMs!==before.mtimeMs||after.ino!==before.ino)throw refusal();
  if(createHash('sha256').update(bytes).digest('hex')!==match[1].toLowerCase())throw refusal();
  const current=JSON.parse(await readFile(resolve(ROOT,'tools/ruleset/current.json'),'utf8'));
  if(!/^sha256:[a-f0-9]{64}$/.test(current.rulesetId)||
     !/^tools\/ruleset\/archive\/[a-f0-9]{64}\.json$/.test(current.archivePath))throw refusal();
  const ruleset=JSON.parse(await readFile(resolve(ROOT,current.archivePath),'utf8'));
  const prepared=prepareReplayEvidence(bytes,{rulesetId:current.rulesetId,ruleset});
  if(!prepared.ok)throw refusal();
  if(prepared.identity.bundleDigest!=='sha256:'+match[1].toLowerCase())throw refusal();
  return prepared; // NEVER print this object: it contains player-provided seed/tape.
 }catch{throw refusal();}
 finally{await fd?.close();}
}

/** Reproduce on a fresh browser profile with all nonloopback HTTP/WS blocked.
 * No client file, score, run record or profile is imported into the game.
 */
export async function reproduceEvidence(prepared,{dist='dist',browserPath}={}){
 if(!prepared?.ok||!prepared.tape||!prepared.expected)throw refusal();
 const dir=resolve(ROOT,dist),index=resolve(dir,'index.html');
 if(!(await stat(index).catch(()=>null))?.isFile())throw refusal();
 let server,browser,context;
 let blockedExternal=0,blockedMutations=0,blockedSocket=0;
 try{
  server=await preview({root:ROOT,base:'/',logLevel:'silent',
    build:{outDir:dir},preview:{host:'127.0.0.1',port:0,strictPort:true}});
  const origin='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await chromium.launch({headless:true,executablePath:browserPath||chromium.executablePath(),
    args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  context=await browser.newContext({viewport:{width:960,height:540},serviceWorkers:'block'});
  await context.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==origin){blockedExternal++;await route.abort();return;}
   if(!['GET','HEAD'].includes(req.method())){blockedMutations++;await route.abort();return;}
   try{
    const response=await route.fetch({maxRedirects:0});
    if(response.status()>=300&&response.status()<400){await route.abort();return;}
    await route.fulfill({response});
   }catch{await route.abort();}
  });
  await context.routeWebSocket('**/*',async ws=>{blockedSocket++;await ws.close();});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.clock.setFixedTime(new Date('2026-01-05T12:00:00.000Z'));
  await page.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:40000});
  await page.waitForFunction(()=>window.__bbGame?.scene?.isActive('TitleScene')&&
    window.__bbGame.registry.get('currentRuleset')&&window.__bbGame.registry.get('currentBuildId'),
    null,{timeout:40000});
  const actual=await page.evaluate(({tape,expected})=>{
   const g=window.__bbGame,registry=g.registry;
   const oldRecord=registry.get('lastRecord'),oldTape=registry.get('lastGhostTape');
   let credited=0;g.events.on('bb:runEnd',()=>credited++);
   g.loop.sleep();
   const title=g.scene.getScene('TitleScene');
   title.startRun(tape.seed);
   g.scene.stop('TitleScene');g.scene.start('RunScene');g.headlessStep(0,0);
   const original=g.scene.getScene('RunScene');
   if(!original?.ghostRecorder)return {refused:'normal-recorder-unavailable'};
   const Recorder=original.ghostRecorder.constructor;
   g.scene.stop('RunScene');registry.set('ghostReplay',tape);
   g.scene.start('RunScene');g.headlessStep(0,0);
   const run=g.scene.getScene('RunScene');
   if(!run?.tapePlayer||run.simClock.tick!==0)return {refused:'replay-init-failed'};
   const h=run._ghostHeader();
   const start={pose:h.startPose.map(n=>{
    const d=new DataView(new ArrayBuffer(8));d.setFloat64(0,n);
    return 'f64:'+d.getBigUint64(0).toString(16).padStart(16,'0');
   }),rng:h.random.physicsScramble,initial:[
    h.bsod.leftEdgeX,h.bsod.initial.wallX,h.bsod.initial.wallSpeedPxS,
    h.bsod.initial.accelerationPxS2].map(n=>{
      const d=new DataView(new ArrayBuffer(8));d.setFloat64(0,n);
      return 'f64:'+d.getBigUint64(0).toString(16).padStart(16,'0');
    })};
   const points=[];
   for(const [tick] of expected.checkpoints){
    const seek=run.seekTo(tick,{maxTicks:40000,stopOnCrash:true});
    if(!seek.done||seek.crashed||seek.desync)return {start,points,seek,refused:'checkpoint-failed'};
    const receiver={fingerprints:[],fingerprintErrorCount:0,fingerprintErrors:[]};
    Recorder.prototype._fingerprint.call(receiver,tick,run);
    if(receiver.fingerprintErrorCount||receiver.fingerprints.length!==1)
      return {start,points,seek,refused:'fingerprint-failed'};
    points.push([tick,receiver.fingerprints[0].combined.replace(/^xxh32x2:/,'')]);
   }
   const seek=run.seekTo(expected.endTick+1,{maxTicks:40000,stopOnCrash:true});
   const snap=run.score.getSnapshot();
   return {start,points,seek,score:Math.max(0,Math.round(snap.total)),
     distanceM:Math.floor(snap.distanceM),checked:run.tapePlayer.checked,
     noSavedRecord:registry.get('lastRecord')===oldRecord,
     noSavedTape:registry.get('lastGhostTape')===oldTape,credited};
  },{tape:prepared.tape,expected:prepared.expected});
  const compared=compareReplayObservation(prepared.expected,actual);
  if(!compared.ok||actual.refused||!actual.noSavedRecord||!actual.noSavedTape||
     actual.credited!==0||errors.length)throw refusal();
  return Object.freeze({format:'bb-local-blackbox-reproduction-v1',
    verdict:'reproduced-unverified',
    checkpointsMatched:prepared.expected.checkpoints.length,
    localOnly:true,publicVerified:false,originalHumanClaimVerified:false,
    externalRequestsBlocked:blockedExternal,
    mutationRequestsBlocked:blockedMutations,webSocketsBlocked:blockedSocket});
 }catch{throw refusal();}
 finally{await context?.close().catch(()=>{});await browser?.close().catch(()=>{});
   if(server?.httpServer)await new Promise(resolve=>server.httpServer.close(resolve));}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const {values}=parseArgs({options:{file:{type:'string'},dist:{type:'string'},help:{type:'boolean'}},
    strict:true});
  if(values.help){
   process.stdout.write('Usage: node tools/qa/issue78-reproduce-bbreplay.mjs --file /path/<sha256>.bbreplay [--dist dist]\n');
  }else{
   if(!values.file||values.file.length>4096)throw refusal();
   const prepared=await inspectEvidenceFile(resolve(values.file));
   const result=await reproduceEvidence(prepared,{dist:values.dist||'dist',
     browserPath:process.env.CHROMIUM_EXECUTABLE});
   process.stdout.write(JSON.stringify(result)+'\n');
  }
 }catch{
  process.stderr.write('REFUSED: malformed, incompatible, or unverified local evidence\n');
  process.exitCode=1;
 }
}

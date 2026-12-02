/** #424: whole-run Suspend/Resume parity against an uninterrupted original, with a FIXED input tape.
 *
 * Arm A  : uninterrupted stock run (seed+mask+tape) to its natural terminal (crash).
 * Arm B  : same seed+mask+tape; the real player Pause -> physical SUSPEND RUN at exactly tick K, source page
 *          closed, page cold-reopened OFFLINE from the service-worker cache, physical R RESUME SAVE, the SAME
 *          remaining tape from tick K, to the same natural terminal.
 * Arm C  : NEGATIVE CONTROL. Identical to B except that ONE input window after Resume is perturbed. The same
 *          comparison must FAIL against A, proving it can detect divergence.
 *
 * Input tape: the page-side test hook replaces SimClock.prototype.padsFor (QA monkeypatch; no production change)
 * so the pad for sim tick t is a pure function of t, independent of display frame timing. The hook also stops
 * stepping after tick K so Pause lands on exactly K. Everything else (Pause, Suspend, IndexedDB slot,
 * Resume, GhostRecorder, terminal RunRecord/evidence) is the production path.
 *
 * usage: node test-resume-whole-run-parity-browser.mjs [dist-dir] [--k=300,900] [--mask=1] [--no-control]
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {existsSync} from 'node:fs';
import {chromium} from 'playwright';

const args=process.argv.slice(2);
const root=resolve(args.find(a=>!a.startsWith('--'))||'dist');
const opt=name=>args.find(a=>a.startsWith('--'+name+'='))?.slice(name.length+3);
// Scenario = seed:mask:K-list. A K token is an integer tick, `airN` (first tick >= N at which the reference sled
// is AIRBORNE) or `lateN` (last sampled tick <= terminal-N). `negN` = first sampled tick >= N where live
// RunScene.hitStopMs is already negative (spent hit-stop residual; Suspend was refused here before the fix). Defaults differ from #612 (seed compiled-biome-mask,
// masks 1/3, saves at ticks ~181): other seeds/masks, deep and airborne saves.
const MIN_SUFFIX_TICKS=60;
const scenarios=(opt('scenarios')||'whole-run-parity-424:1:air420,air900;whole-run-parity-b:3:air700,late150;whole-run-parity-f:1:neg180')
 .split(';').map(x=>{const [seed,mask,k]=x.split(':');return {seed,mask:Number(mask),ks:k.split(',')};});
const noControl=args.includes('--no-control');
for(const sc of scenarios)assert(Number.isSafeInteger(sc.mask)&&sc.mask>0&&sc.mask<=0xffffffff,'positive uint32 biome mask needed');
assert((await stat(resolve(root,'sw.js'))).isFile(),'compiled PWA worker required');
const exe=process.env.CHROMIUM_EXECUTABLE||(existsSync('/opt/pw-browsers/chromium-1243/chrome-linux64/chrome')?'/opt/pw-browsers/chromium-1243/chrome-linux64/chrome':undefined);
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json',
 '.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2',
 '.webmanifest':'application/manifest+json','.bin':'application/octet-stream'};
const errors=[],outbound=[];

// ---- the fixed input tape (page-side source text; pure function of the sim tick) ----
const TAPE_SRC=`(t)=>{
 const tilts=[0,0.5039,-0.5039,0.2520,0,-0.2520];
 const hopStarts=[240,700,1150,1600];
 const hopAt=hopStarts.find(h=>t>=h&&t<h+24);
 const p=window.__perturb;
 let tilt=tilts[Math.floor(t/150)%tilts.length];
 if(p&&t>=p.from&&t<p.from+p.len)tilt=p.tilt;
 return {push:true,tilt,hop:hopAt!==undefined,tuck:t%400>=330&&t%400<360,
  pressed:{hop:hopAt===t}};
}`;

const sha=x=>createHash('sha256').update(x).digest('hex');
const canon=v=>Array.isArray(v)?'['+v.map(canon).join(',')+']':
 v&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canon(v[k])).join(',')+'}':JSON.stringify(v);
// Independent runs legitimately differ in wall-time identity only.
const causalTape=t=>{const {runId,startedAt,endedAt,...c}=t;return c;};
const causalRecord=r=>{const {id,startedAt,endedAt,ledgerHash,...c}=r;return c;};

const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://local.invalid'),rel=url.pathname==='/'?'index.html':url.pathname.slice(1);
 const target=resolve(root,rel);
 if(!rel||rel.split('/').some(x=>!x||x==='..'||x==='.')||!target.startsWith(root+sep)){res.writeHead(403).end();return;}
 try{
  if(!(await stat(target)).isFile())throw Error('not file');
  res.writeHead(200,{'Content-Type':mime[extname(target)]||'application/octet-stream','Cache-Control':'no-store'})
   .end(await readFile(target));
 }catch{res.writeHead(404).end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
const t0=Date.now();
try{
 browser=await chromium.launch({executablePath:exe||process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const newCtx=async()=>{
  const c=await browser.newContext({serviceWorkers:'allow',viewport:{width:960,height:540}});
  await c.route('**/*',route=>{
   if(route.request().url().startsWith(origin+'/'))return route.continue();
   outbound.push(route.request().method()+':'+route.request().url());return route.abort();
  });
  return c;
 };
 const watch=p=>p.on('pageerror',e=>errors.push(String(e.message)));
 const boot=async ctx=>{
  const p=await ctx.newPage();watch(p);
  await p.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:45000});
  await p.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene'),null,{timeout:120000});
  await p.evaluate(()=>navigator.serviceWorker.ready);
  await p.reload({waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene')&&!!navigator.serviceWorker.controller,
   null,{timeout:120000});
  return p;
 };
 // Install the tape hook BEFORE the run exists: RUN_START is emitted from RunScene.create, before tick 1.
 const armTape=(p,{stopAt=null,perturb=null,sampleAir=false}={})=>p.evaluate(({src,stopAt,perturb,sampleAir})=>{
  window.__rawPad=eval(src);window.__perturb=perturb;window.__stopAt=stopAt;window.__stopFired=false;
  window.__tapeHookRuns=[];window.__air=sampleAir?[]:null;
  if(window.__tapeHooked)return;
  window.__tapeHooked=true;
  window.__bbGame.events.on('bb:runStart',payload=>{
   const run=window.__bbGame.scene.getScene('RunScene');
   const proto=Object.getPrototypeOf(run.simClock);
   if(!proto.__origPadsFor)proto.__origPadsFor=proto.padsFor;
   proto.padsFor=function(pad,ticks){
    const r=window.__bbGame.scene.getScene('RunScene'),out=[];
    for(let i=0;i<ticks;i++){
     const t=this.tick+1+i;
     if(window.__stopAt!=null&&t>window.__stopAt)break;
     out.push(r.normalizePad(window.__rawPad(t)));
    }
    if(window.__stopAt!=null&&this.tick+out.length>=window.__stopAt&&!window.__stopFired){
     window.__stopFired=true;setTimeout(()=>r.pauseRun(),0);
    }
    return out;
   };
   // Sample airborne / negative hit-stop state after EVERY simulation tick (not once per rendered frame),
   // so the chosen save ticks are identical on fast and slow machines. Observation only; the step is unchanged.
   if(window.__air&&!run.__airSampled){
    run.__airSampled=true;const step=run._stepTick;
    run._stepTick=function(tickPad,verify){const res=step.call(this,tickPad,verify);
     if(window.__air&&this.sled)window.__air.push([this.simClock.tick,this.sled.grounded===false?1:0,this.hitStopMs<0?1:0]);
     return res;};
   }
   window.__tapeHookRuns.push({runId:payload.runId,resumed:!!payload.resumed,tick:run.simClock.tick});
  });
 },{src:TAPE_SRC,stopAt,perturb,sampleAir});
 const begin=async(p,{seed,mask})=>{
  await p.evaluate(({seed,mask})=>window.__bbGame.scene.getScene('TitleScene').startRun(seed,mask),{seed,mask});
  await p.waitForFunction(()=>window.__bbGame?.scene.isActive('RunScene')&&
   window.__bbGame.scene.getScene('RunScene').simClock?.tick>=1,null,{timeout:30000});
 };
 const results=async p=>{
  await p.waitForFunction(()=>{
   const r=window.__bbGame?.registry,t=r?.get('lastGhostTape'),rec=r?.get('lastRecord');
   const s=r?.get('evidenceStatusByRun')?.get(t?.runId);
   return t?.runId&&rec?.id===t.runId&&s?.runId===t.runId&&s.ok===true&&s.detail==='combined'&&r.get('pwaEvidencePending')===0;
  },null,{timeout:240000});
  return p.evaluate(async()=>{
   const reg=window.__bbGame.registry,tape=reg.get('lastGhostTape'),record=reg.get('lastRecord');
   const status=reg.get('evidenceStatusByRun').get(tape.runId);
   const evidence=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('bitstream-replay-evidence',3);
    req.onsuccess=()=>{
     const db=req.result,q=db.transaction('bundles','readonly').objectStore('bundles').get(status.digest);
     q.onsuccess=()=>{try{resolve(JSON.parse(new TextDecoder().decode(q.result.bytes)));}
      catch(e){reject(e);}finally{db.close();}};
     q.onerror=()=>{reject(q.error);db.close();};
    };
    req.onerror=()=>reject(req.error);
   });
   return {tape:JSON.parse(JSON.stringify(tape)),record:JSON.parse(JSON.stringify(record)),
    evidence,status:JSON.parse(JSON.stringify(status))};
  });
 };
 const slot=p=>p.evaluate(()=>new Promise((resolve,reject)=>{
  const req=indexedDB.open('bb-single-use-suspend-v1',1);
  req.onsuccess=()=>{
   const db=req.result,q=db.transaction('slots','readonly').objectStore('slots').get('local-suspend');
   q.onsuccess=()=>{db.close();resolve(q.result?{status:q.result.status,runId:q.result.runId,tick:q.result.tick,
    bytes:q.result.bytes?.length??null}:null);};
   q.onerror=()=>{db.close();reject(q.error);};
  };
  req.onerror=()=>reject(req.error);
 }));
 const click=async(p,pt)=>{assert(Number.isFinite(pt?.x)&&Number.isFinite(pt?.y));await p.mouse.click(pt.x,pt.y);};
 const summarize=r=>{
  const tapeDigest=sha(canon(causalTape(r.tape))),recordDigest=sha(canon(causalRecord(r.record)));
  return {tapeDigest,recordDigest,evidenceDigest:r.status.digest,
   evidenceCoreDigest:sha(canon({inputs:r.evidence.inputs,checkpoints:r.evidence.checkpoints,exact:r.evidence.exact,claims:r.evidence.claims})),
   endTick:r.tape.endTick,score:r.record.score,distanceM:r.record.distanceM,cause:r.record.cause??r.record.deathCause??r.tape.cause??null,
   inputRows:r.tape.inputs.length,checkpoints:r.tape.checkpoints.length};
 };

 const scenarioRuns=[];
 for(const [si,sc] of scenarios.entries()){const {seed,mask}=sc;
 // ---- Arm A: uninterrupted original ----
 const ctxA=await newCtx();
 const pA=await boot(ctxA);
 await armTape(pA,{sampleAir:true});
 await begin(pA,sc);
 const A=await results(pA);
 const air=await pA.evaluate(()=>window.__air);
 const sumA=summarize(A);
 await ctxA.close();
 const end=A.tape.endTick;
 const ks=sc.ks.map(tok=>{
  if(/^\d+$/.test(tok))return Number(tok);
  const n=Number(tok.replace(/^(air|late|neg)/,''));
  // One minimum resumed suffix (MIN_SUFFIX_TICKS) for token picks and the range check below.
  const pick=tok.startsWith('air')?air.find(([t,a])=>t>=n&&a&&t+MIN_SUFFIX_TICKS<=end)
   // negN: the first tick at or after N with a live negative hit-stop residual; physics tuning can move landings,
   // so fall back to the latest such tick before N (still >=180). The residual itself is asserted at save time.
   :tok.startsWith('neg')?(air.find(([t,a,neg])=>t>=n&&neg&&t+MIN_SUFFIX_TICKS<=end)||
     [...air].reverse().find(([t,a,neg])=>t<n&&t>=180&&neg))
   :[...air].reverse().find(([t])=>t<=end-n&&t>=180);
  if(!pick){const spans=[];for(const [t,a] of air){if(!a)continue;const last=spans[spans.length-1];
    if(last&&t===last[1]+1)last[1]=t;else spans.push([t,t]);}
   const negTicks=air.filter(x=>x[2]).map(x=>x[0]);
   assert.fail(`no sampled tick for ${tok} in ${seed} mask ${mask}: terminal ${end}, airborne spans ${JSON.stringify(spans.slice(-12))}, negative hit-stop ticks ${negTicks.length} (first ${negTicks[0]}, last ${negTicks[negTicks.length-1]})`);}
  return pick[0];
 });
 for(const K of ks)assert(K>=180&&K+MIN_SUFFIX_TICKS<=end,`K=${K} outside run (terminal ${end})`);

 // ---- Arm B/C: suspend at K, offline cold resume, same remaining tape ----
 const resumeArm=async(K,perturb)=>{
  const ctx=await newCtx();
  const src=await boot(ctx);
  await armTape(src,{stopAt:K});
  await begin(src,sc);
  await src.waitForFunction(()=>window.__bbGame.scene.isActive('PauseScene')&&
   window.__bbGame.scene.getScene('PauseScene')._menuOpening===false,null,{timeout:120000});
  const before=await src.evaluate(()=>{
   const r=window.__bbGame.scene.getScene('RunScene');
   return {runId:r.runId,tick:r.simClock.tick,crashed:r.crashed,
    inputs:JSON.parse(JSON.stringify(r.ghostRecorder?.inputs||[])),
    checkpoints:JSON.parse(JSON.stringify(r.ghostRecorder?.checkpoints||[]))};
  });
  assert.equal(before.tick,K,'source did not pause at exactly tick K');
  const hitStopAtK=await src.evaluate(()=>window.__bbGame.scene.getScene('RunScene').hitStopMs);
  const airborneAtK=await src.evaluate(()=>window.__bbGame.scene.getScene('RunScene').sled.grounded===false);
  assert(!before.crashed,'source already crashed before K');
  assert.deepEqual(A.tape.inputs.slice(0,before.inputs.length),before.inputs,'source input prefix differs from reference');
  assert.deepEqual(A.tape.checkpoints.slice(0,before.checkpoints.length),before.checkpoints,'source checkpoint prefix differs from reference');
  await src.waitForTimeout(650);
  const pt=await src.evaluate(()=>{
   const g=window.__bbGame,p=g.scene.getScene('PauseScene');
   const i=p.menu.items.findIndex(row=>row.label==='SUSPEND RUN');
   if(i<0||!p.canSuspend)throw Error('Pause offers no SUSPEND RUN for stock run');
   const z=p.menu.rows[i].zone,m=z.getWorldTransformMatrix(),q=m.transformPoint(z.width/2,z.height/2),rect=g.canvas.getBoundingClientRect();
   return {x:rect.x+q.x*rect.width/g.scale.gameSize.width,y:rect.y+q.y*rect.height/g.scale.gameSize.height};
  });
  // Diagnostics only: record Error messages thrown while the production Suspend path runs, because the
  // controller deliberately collapses every failure into the generic 'suspend-refused'.
  await src.evaluate(()=>{window.__errLog=[];const O=window.Error;
   const W=function(m,...r){const e=new O(m,...r);window.__errLog.push(String(m).slice(0,300));return e;};
   W.prototype=O.prototype;Object.setPrototypeOf(W,O);window.Error=W;});
  await click(src,pt);
  try{
   await src.waitForFunction(()=>window.__bbGame.scene.isActive('TitleScene')&&
    window.__bbGame.scene.getScene('TitleScene')._suspendReady===true,null,{timeout:45000});
  }catch(e){
   console.error('SUSPEND_DIAG',JSON.stringify({seed:sc.seed,mask:sc.mask,K,airborneAtK,errors,errLog:await src.evaluate(()=>window.__errLog).catch(String),slot:await slot(src).catch(String),
    ...(await src.evaluate(()=>{const g=window.__bbGame,p=g.scene.getScene('PauseScene');
     const r=g.scene.getScene('RunScene'),bad={};
     for(const k of 'runTimeMs _hudMs crashTimerMs maxAirtimeMs slowMs scrambleMs boostMs slowmoMs _safeTimer resetCooldownMs hitStopMs blinkMs _steepMs glideMs stabilizeMs blindMs blindTotalMs magnetMs gymAttemptStartTimeMs gymReadyMs gymBeatWaitMs kodiakShoveCdMs'.split(' '))
      if(!(r[k]>=0))bad[k]=String(r[k]);
     return {badTimers:bad,pauseActive:g.scene.isActive('PauseScene'),status:p?.suspendStatus?.main?.text,notice:p?.suspendNotice?.main?.text,
      tick:g.scene.getScene('RunScene').simClock?.tick};}).catch(String))}));
   throw e;
  }
  const saved=await slot(src);
  assert(saved?.status==='ready'&&saved.runId===before.runId&&saved.tick===K,'slot does not hold the source run '+JSON.stringify(saved));
  await src.close();
  await ctx.setOffline(true);
  const cold=await ctx.newPage();watch(cold);
  await cold.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:30000});
  await cold.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene')&&
   window.__bbGame.scene.getScene('TitleScene')._suspendReady&&!!navigator.serviceWorker.controller,null,{timeout:45000});
  await armTape(cold,{stopAt:null,perturb});
  const rpt=await cold.evaluate(()=>{
   const g=window.__bbGame,b=g.scene.getScene('TitleScene').suspendButton,
    m=b.getWorldTransformMatrix(),q=m.transformPoint(b.w/2,b.h/2),rect=g.canvas.getBoundingClientRect();
   if(!b.visible||b.disabled||b.label.main.text!=='R RESUME SAVE')throw Error('Resume unavailable');
   return {x:rect.x+q.x*rect.width/g.scale.gameSize.width,y:rect.y+q.y*rect.height/g.scale.gameSize.height};
  });
  await click(cold,rpt);
  await cold.waitForFunction(()=>window.__tapeHookRuns?.length===1&&window.__bbGame.scene.isActive('RunScene'),null,{timeout:30000});
  const started=await cold.evaluate(()=>window.__tapeHookRuns[0]);
  assert.deepEqual(started,{runId:before.runId,resumed:true,tick:K},'Resume changed run identity/tick');
  assert.equal(await slot(cold),null,'slot not consumed by Resume');
  const R=await results(cold);
  assert.equal(await slot(cold),null,'slot reappeared');
  await ctx.close();
  return {R,saved,before,started,airborneAtK,hitStopAtK,sum:summarize(R)};
 };
 const fields=['tapeDigest','recordDigest','evidenceCoreDigest','endTick','score','distanceM','cause','inputRows','checkpoints'];
 const diff=(a,b)=>fields.filter(f=>a[f]!==b[f]);
 const arms=[];
 for(const K of ks){
  const B=await resumeArm(K,null);
  const d=diff(sumA,B.sum);
  assert.deepEqual(d,[],`K=${K}: resumed run diverged from uninterrupted original in ${d.join(',')}`);
  assert.deepEqual(causalTape(B.R.tape),causalTape(A.tape),`K=${K}: causal GhostTape not deep-equal`);
  assert.deepEqual(causalRecord(B.R.record),causalRecord(A.record),`K=${K}: RunRecord not deep-equal`);
  if(sc.ks[arms.length].startsWith('neg'))assert(B.hitStopAtK<0,'neg arm did not save at hitStopMs<0: '+B.hitStopAtK);
  assert.equal(B.R.tape.runId,B.before.runId,`K=${K}: final tape runId must be the ORIGINAL (suspended) run id`);
  assert.equal(B.R.record.id,B.before.runId);
  assert.notEqual(B.R.tape.runId,A.tape.runId,'independent arms unexpectedly share a run id');
  arms.push({K,airborneAtSave:B.airborneAtK,hitStopAtSave:B.hitStopAtK,runId:B.before.runId,savedTick:B.saved.tick,slotBytes:B.saved.bytes,slotConsumedOnce:true,
   resumedTick:B.started.tick,terminalTick:B.sum.endTick,suffixTicks:B.sum.endTick-K,...B.sum});
 }
 let control=null;
 if(!noControl&&si===0){
  const K=ks[0],from=K+90;
  const C=await resumeArm(K,{from,len:40,tilt:-1});
  const d=diff(sumA,C.sum);
  assert(d.length>0&&d.includes('tapeDigest'),'NEGATIVE CONTROL FAILED: perturbed arm still matches the original');
  control={K,perturb:{fromTick:from,ticks:40,tilt:-1},divergentFields:d,tapeDigest:C.sum.tapeDigest,
   endTick:C.sum.endTick,score:C.sum.score,distanceM:C.sum.distanceM};
 }
 scenarioRuns.push({seed,mask,reference:{runId:A.tape.runId,...sumA},resumedArms:arms,negativeControl:control});
 }
 assert.deepEqual(errors,[],'browser errors');
 assert(!outbound.some(x=>!x.startsWith('GET:')&&!x.startsWith('HEAD:')),'outbound mutation');
 const idx=await readFile(resolve(root,'index.html'));
 console.log('PASS_P0_424_WHOLE_RUN_RESUME_PARITY',JSON.stringify({
  build:{indexSha256:sha(idx)},tape:'push+tilt/150t, hop@240/700/1150/1600 (24t), tuck@t%400',scenarios:scenarioRuns,
  errors,outbound,elapsedSec:Math.round((Date.now()-t0)/1000)}));
}finally{
 await browser?.close();
 await new Promise(done=>server.close(done));
}

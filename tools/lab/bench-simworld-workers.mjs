#!/usr/bin/env node
/** #134 evidence bench: SAME fixed batch of real SimWorld/Matter episodes at
 * worker counts 1/2/4 through the EXISTING governed batch path
 * (runRealPhysicsQaBatch -> runEpisodeBatch + evaluateLabWorkerBudget, real
 * module Workers), plus an abort/cancellation check. QA/diagnostic only: not a
 * production Lab pool, no entitlements, no scoring/Verified authority.
 * Numbers from a shared container are indicative, NOT device acceptance.
 *
 *   CHROMIUM_EXECUTABLE=/path/to/chrome node tools/lab/bench-simworld-workers.mjs \
 *     [--episodes 16] [--reps 3] [--counts 1,2,4] [--json out.json]
 */
import {createServer,get as httpGet} from 'node:http';
import {createServer as netServer} from 'node:net';
import {readFile,stat,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {readFileSync,readdirSync} from 'node:fs';
import {tmpdir,loadavg,cpus,totalmem} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {build} from 'vite';
import {chromium} from 'playwright';
import {episodeSeed} from './episode-batch.mjs';

const arg=(name,def)=>{const i=process.argv.indexOf('--'+name);return i>0?process.argv[i+1]:def;};
const EPISODES=Number(arg('episodes',16)),REPS=Number(arg('reps',3));
const COUNTS=arg('counts','1,2,4').split(',').map(Number);
const JSON_OUT=arg('json',null);
const CAMPAIGN='P0-134-WORKER-COUNT-BENCH';
const root=resolve(import.meta.dirname,'../..');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const median=a=>{const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};
const load=()=>loadavg().map(x=>+x.toFixed(2));

// ---- process-tree RSS/PSS sampler (system-level memory, Linux /proc) ----
const kb=(pid,key)=>{try{const m=readFileSync(`/proc/${pid}/smaps_rollup`,'utf8').match(new RegExp('^'+key+':\\s+(\\d+) kB','m'));return m?+m[1]:0;}catch{return 0;}};
function descendants(rootPid){
 const kids=new Map();
 for(const d of readdirSync('/proc')){
  if(!/^\d+$/.test(d))continue;
  try{const st=readFileSync(`/proc/${d}/stat`,'utf8');
   const ppid=+st.slice(st.lastIndexOf(')')+2).split(' ')[1];
   (kids.get(ppid)||kids.set(ppid,[]).get(ppid)).push(+d);}catch{}
 }
 const out=[rootPid],q=[rootPid];
 while(q.length)for(const c of kids.get(q.shift())||[]){out.push(c);q.push(c);}
 return out;
}
const treeMiB=pid=>{let pss=0,rss=0;for(const p of descendants(pid)){pss+=kb(p,'Pss');rss+=kb(p,'Rss');}
 return {pssMiB:pss/1024,rssMiB:rss/1024};};

// ---- CDP sampler: V8 used heap of page + every dedicated-worker target ----
class CdpHeapSampler{
 constructor(wsUrl){this.wsUrl=wsUrl;this.id=0;this.pending=new Map();this.sessions=new Map();
  this.reset();}
 reset(){this.peakWorkersTotalMiB=0;this.peakSingleWorkerMiB=0;this.peakPageMiB=0;
  this.maxLiveWorkerTargets=0;this.sampleCount=0;this.targetsSeen=0;}
 async open(){
  this.ws=new WebSocket(this.wsUrl);
  await new Promise((ok,bad)=>{this.ws.onopen=ok;this.ws.onerror=bad;});
  this.ws.onmessage=ev=>{
   const m=JSON.parse(ev.data);
   if(m.id&&this.pending.has(m.id)){this.pending.get(m.id)(m);this.pending.delete(m.id);return;}
   if(m.method==='Target.targetCreated'&&['page','worker'].includes(m.params.targetInfo.type))
    this.attach(m.params.targetInfo);
   if(m.method==='Target.targetDestroyed'||m.method==='Target.detachedFromTarget'){
    const tid=m.params.targetId;for(const [sid,s] of this.sessions)
     if(s.targetId===tid||sid===m.params.sessionId)this.sessions.delete(sid);}
  };
  await this.send('Target.setDiscoverTargets',{discover:true});
  this.timer=setInterval(()=>this.sample(),20);
 }
 send(method,params={},sessionId){return new Promise(ok=>{const id=++this.id;this.pending.set(id,ok);
  setTimeout(()=>{if(this.pending.delete(id))ok({});},300); // dead target never answers
  this.ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});}
 async attach(info){
  try{const r=await this.send('Target.attachToTarget',{targetId:info.targetId,flatten:true});
   const sid=r.result?.sessionId;if(!sid)return;
   await this.register(sid,info);}catch{}
 }
 async register(sid,info){
  this.sessions.set(sid,{targetId:info.targetId,type:info.type});this.targetsSeen++;
  }
 async sample(){
  if(this.busy)return;this.busy=true;
  try{
   let workers=0,total=0;
   await Promise.all([...this.sessions].map(async([sid,s])=>{
    // Runtime.getHeapUsage works for both page and dedicated-worker targets.
    const r=await this.send('Runtime.getHeapUsage',{},sid);
    if(r.result?.usedSize===undefined)return;
    const mib=r.result.usedSize/1048576;
    if(s.type==='worker'){workers++;total+=mib;this.peakSingleWorkerMiB=Math.max(this.peakSingleWorkerMiB,mib);}
    else this.peakPageMiB=Math.max(this.peakPageMiB,mib);
   }));
   this.maxLiveWorkerTargets=Math.max(this.maxLiveWorkerTargets,workers);
   this.peakWorkersTotalMiB=Math.max(this.peakWorkersTotalMiB,total);this.sampleCount++;
  }finally{this.busy=false;}
 }
 close(){clearInterval(this.timer);this.ws?.close();}
}
class TreeSampler{
 constructor(pid){this.pid=pid;this.reset();}
 reset(){this.peakPssMiB=0;this.peakRssMiB=0;this.n=0;}
 start(){this.timer=setInterval(()=>{const t=treeMiB(this.pid);
  this.peakPssMiB=Math.max(this.peakPssMiB,t.pssMiB);this.peakRssMiB=Math.max(this.peakRssMiB,t.rssMiB);this.n++;},50);}
 stop(){clearInterval(this.timer);}
}
const browserPid=port=>{ // Playwright hides the child process: find the browser main process by its flag
 for(const d of readdirSync('/proc')){if(!/^\d+$/.test(d))continue;
  try{const c=readFileSync(`/proc/${d}/cmdline`,'utf8');
   if(c.includes(`--remote-debugging-port=${port}`)&&!c.includes('--type='))return +d;}catch{}}
 throw Error('browser pid not found');};
const freePort=()=>new Promise(ok=>{const s=netServer().listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>ok(p));});});
const getJson=url=>new Promise((ok,bad)=>httpGet(url,r=>{let b='';r.on('data',d=>b+=d);r.on('end',()=>ok(JSON.parse(b)));}).on('error',bad));

// ---- build + serve the compiled QA page exactly like test-simworld-worker-browser.mjs ----
const dist=await mkdtemp(join(tmpdir(),'bsb134-bench-'));
let server,browser,cdp,tree;
try{
 await build({configFile:false,root,publicDir:false,logLevel:'warn',
  resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
  build:{outDir:dist,emptyOutDir:true,rollupOptions:{input:{qa:resolve(root,'tools/lab/qa-simworld.html')}}}});
 server=createServer(async(req,res)=>{
  const rel=decodeURIComponent(new URL(req.url,'http://local.invalid').pathname).slice(1);
  const file=resolve(dist,rel);
  if(!rel||!file.startsWith(dist+sep)){res.writeHead(403).end();return;}
  try{if(!(await stat(file)).isFile())throw Error('missing');
   res.writeHead(200,{'Content-Type':extname(file)==='.js'?'text/javascript':'text/html',
    'Cache-Control':'no-store'}).end(await readFile(file));}
  catch{res.writeHead(404).end();}
 });
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 const debugPort=await freePort();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
   `--remote-debugging-port=${debugPort}`]});
 const page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.stack||e.message));
 const workerCloseEpochs=[];
 page.on('worker',w=>w.on('close',()=>workerCloseEpochs.push(Date.now())));
 await page.goto(`http://127.0.0.1:${server.address().port}/tools/lab/qa-simworld.html`);
 await page.waitForFunction(()=>!!window.__simWorldQa,{timeout:20000});
 const version=browser.version();
 const wsUrl=(await getJson(`http://127.0.0.1:${debugPort}/json/version`)).webSocketDebuggerUrl;
 cdp=new CdpHeapSampler(wsUrl);await cdp.open();
 tree=new TreeSampler(browserPid(debugPort));
 const pageInfo=await page.evaluate(()=>({hardwareConcurrency:navigator.hardwareConcurrency,
  deviceMemory:navigator.deviceMemory??null,crossOriginIsolated:window.crossOriginIsolated,
  hasPerformanceMemory:!!performance.memory,
  hasMeasureUserAgentSpecificMemory:typeof performance.measureUserAgentSpecificMemory==='function',
  ua:navigator.userAgent}));

 const specs=Array.from({length:EPISODES},(_,i)=>({seed:`lab-physics-v1/${episodeSeed(CAMPAIGN,i)}`,
  biomeMask:3,policy:'tricks',ticks:360}));
 // In-page helpers (installed once).
 await page.evaluate(()=>{
  const OrigWorker=window.Worker;
  const rec=window.__benchRec={live:0,peak:0,started:0,terminated:0,messages:[],epochAbort:null};
  window.Worker=class extends OrigWorker{
   constructor(u,o){super(u,o);rec.started++;rec.live++;rec.peak=Math.max(rec.peak,rec.live);
    this.addEventListener('message',()=>rec.messages.push(Date.now()));
    this._dead=false;}
   terminate(){if(!this._dead){this._dead=true;rec.terminated++;rec.live--;}return super.terminate();}
  };
  const hex=buf=>[...new Uint8Array(buf)].map(b=>b.toString(16).padStart(2,'0')).join('');
  window.__digest=async o=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(o))));
  window.__probe=()=>{ // setTimeout(0) latency + rAF gap probe
   const p={lat:[],raf:[],on:true};let last=performance.now(),lastRaf=performance.now();
   const tick=()=>{if(!p.on)return;const t0=performance.now();
    setTimeout(()=>{const t=performance.now();p.lat.push([Date.now(),t-t0]);tick();},0);};
   const raf=()=>{if(!p.on)return;requestAnimationFrame(t=>{p.raf.push([Date.now(),t-lastRaf]);lastRaf=t;raf();});};
   tick();raf();
   p.stop=()=>{p.on=false;};return p;};
  window.__sum=(arr,from,to)=>{const v=arr.filter(([t])=>t>=from&&t<to).map(x=>x[1]).sort((a,b)=>a-b);
   if(!v.length)return null;return {n:v.length,max:+v[v.length-1].toFixed(2),
    p95:+v[Math.min(v.length-1,Math.floor(v.length*.95))].toFixed(2),
    mean:+(v.reduce((a,b)=>a+b,0)/v.length).toFixed(2)};};
 });

 const settingsFor=c=>({campaignSeed:CAMPAIGN,count:EPISODES,requestedSlots:c,authorizedSlots:c,
  activeWorkers:0,rideActive:false,visibility:'visible',
  // Explicit documented governor inputs (as test-simworld-worker-browser.mjs does
  // for its own hints): real hints are recorded separately below.
  hardwareConcurrency:8,deviceMemoryGiB:16,timeoutMs:60000});
 const runBatch=(c)=>page.evaluate(async({settings})=>{
  const rec=window.__benchRec;rec.live=0;rec.peak=0;rec.started=0;rec.terminated=0;
  const probe=window.__probe();
  await new Promise(r=>setTimeout(r,50));
  const t0=performance.now(),e0=Date.now();
  const r=await window.__simWorldQa.batch(settings);
  const ms=performance.now()-t0,e1=Date.now();
  probe.stop();
  const digests=r.ok?await Promise.all(r.results.map(window.__digest)):null;
  return {ok:r.ok,code:r.code,ms,digests,ticks:r.ok?r.results.reduce((a,x)=>a+x.tick,0):0,
   crashed:r.ok?r.results.filter(x=>x.crashed).length:0,
   budget:r.budget,observed:{...r.observed},pagePeakLive:rec.peak,
   rafGap:window.__sum(probe.raf,e0,e1),timeoutLatency:window.__sum(probe.lat,e0,e1)};
 },{settings:settingsFor(c)});

 // Governor with REAL browser hints per count (admission cap & reason, no bypass).
 const {evaluateLabWorkerBudget}=await import('../../src/systems/lab/LabResourceGovernor.js');
 const realHintBudget=Object.fromEntries(COUNTS.map(c=>{
  const b=evaluateLabWorkerBudget({authorizedSlots:c,requestedSlots:c,activeWorkers:0,rideActive:false,
   visibility:'visible',hardwareConcurrency:pageInfo.hardwareConcurrency,
   deviceMemoryGiB:pageInfo.deviceMemory??undefined});
  return [c,{admissionLimit:b.admissionLimit,reasons:[...b.reasons],observations:b.observations}];}));

 // Main-thread oracle for per-episode digests.
 const oracle=await page.evaluate(async({specs})=>
  Promise.all(specs.map(s=>window.__digest(window.__simWorldQa.run(s)))),{specs});

 console.log('warm-up batch (not recorded)...');
 await runBatch(1);

 const rows=[];
 for(const c of COUNTS){
  for(let rep=1;rep<=REPS;rep++){
   const loadBefore=load();
   cdp.reset();tree.reset();tree.start();
   const base=treeMiB(tree.pid);
   const r=await runBatch(c);
   tree.stop();await sleep(60);
   const loadAfter=load();
   const row={workers:c,rep,ok:r.ok,wallMs:+r.ms.toFixed(1),episodes:EPISODES,ticks:r.ticks,
    crashedEpisodes:r.crashed,
    episodesPerSec:+(EPISODES/(r.ms/1000)).toFixed(2),ticksPerSec:Math.round(r.ticks/(r.ms/1000)),
    governorAdmissionLimit:r.budget?.admissionLimit,observedPeakWorkers:r.observed.peak,
    started:r.observed.started,terminated:r.observed.terminated,
    digestsMatchOracle:r.ok&&r.digests.every((d,i)=>d===oracle[i]),digests:r.digests,
    heap:{cdpPeakWorkersTotalMiB:+cdp.peakWorkersTotalMiB.toFixed(1),
     cdpPeakSingleWorkerMiB:+cdp.peakSingleWorkerMiB.toFixed(1),
     cdpPeakPageMiB:+cdp.peakPageMiB.toFixed(1),cdpMaxLiveWorkerTargets:cdp.maxLiveWorkerTargets,
     cdpSamples:cdp.sampleCount},
    processTree:{baselinePssMiB:+base.pssMiB.toFixed(1),peakPssMiB:+tree.peakPssMiB.toFixed(1),
     peakRssMiB:+tree.peakRssMiB.toFixed(1),samples:tree.n},
    mainThread:{rafGap:r.rafGap,timeoutLatency:r.timeoutLatency},
    loadBefore,loadAfter};
   rows.push(row);
   console.log(`BENCH workers=${c} rep=${rep} wall=${row.wallMs}ms ep/s=${row.episodesPerSec} ticks/s=${row.ticksPerSec} peakWorkers=${row.observedPeakWorkers} workerHeapPeak=${row.heap.cdpPeakWorkersTotalMiB}MiB pssPeak=${row.processTree.peakPssMiB}MiB match=${row.digestsMatchOracle} load=${loadBefore}->${loadAfter}`);
  }
 }

 // ---- determinism across counts ----
 const ref=JSON.stringify(rows[0].digests);
 const determinism={episodes:EPISODES,oracleMainThread:oracle,
  allRowsOk:rows.every(r=>r.ok),
  allByteIdenticalAcrossCountsAndReps:rows.every(r=>JSON.stringify(r.digests)===ref),
  allMatchMainThreadOracle:rows.every(r=>r.digestsMatchOracle)};

 // ---- summary per count ----
 const summary=COUNTS.map(c=>{
  const rs=rows.filter(r=>r.workers===c),w=rs.map(r=>r.wallMs);
  return {workers:c,wallMsMedian:median(w),wallMsMin:Math.min(...w),wallMsMax:Math.max(...w),
   episodesPerSecMedian:+median(rs.map(r=>r.episodesPerSec)).toFixed(2),
   ticksPerSecMedian:Math.round(median(rs.map(r=>r.ticksPerSec))),
   peakWorkersObserved:Math.max(...rs.map(r=>r.observedPeakWorkers)),
   peakWorkerHeapTotalMiBMedian:+median(rs.map(r=>r.heap.cdpPeakWorkersTotalMiB)).toFixed(1),
   peakWorkerHeapSingleMiBMax:Math.max(...rs.map(r=>r.heap.cdpPeakSingleWorkerMiB)),
   peakPageHeapMiBMedian:+median(rs.map(r=>r.heap.cdpPeakPageMiB)).toFixed(1),
   peakTreePssMiBMedian:+median(rs.map(r=>r.processTree.peakPssMiB)).toFixed(1),
   peakTreePssMiBMax:Math.max(...rs.map(r=>r.processTree.peakPssMiB)),
   maxRafGapMs:Math.max(...rs.map(r=>r.mainThread.rafGap?.max??0)),
   maxTimeoutLatencyMs:Math.max(...rs.map(r=>r.mainThread.timeoutLatency?.max??0))};});
 const base1=summary.find(s=>s.workers===1)?.wallMsMedian;
 for(const s of summary)s.speedupVs1=base1?+(base1/s.wallMsMedian).toFixed(2):null;

 // ---- cancellation ----
 const cancellations=[];
 for(let rep=1;rep<=REPS;rep++){
  workerCloseEpochs.length=0;
  const loadBefore=load();
  const out=await page.evaluate(async({settings,afterMs})=>{
   const rec=window.__benchRec;rec.live=0;rec.peak=0;rec.started=0;rec.terminated=0;rec.messages.length=0;
   const probe=window.__probe();
   await new Promise(r=>setTimeout(r,50));
   const ac=new AbortController(),eStart=Date.now();
   const batch=window.__simWorldQa.batch({...settings,signal:ac.signal});
   // wait until the 4 workers are physically live, then abort mid-run
   const deadline=performance.now()+10000;
   while(rec.live<settings.requestedSlots&&performance.now()<deadline)await new Promise(r=>setTimeout(r,5));
   await new Promise(r=>setTimeout(r,150));
   const liveAtAbort=rec.live,startedAtAbort=rec.started;
   const eAbort=Date.now();ac.abort();
   const r=await batch;const eResolved=Date.now();
   const terminatedSyncAfterAbort=rec.terminated,liveAfterResolve=rec.live;
   await new Promise(res=>setTimeout(res,afterMs));
   probe.stop();
   const eEnd=Date.now();
   return {result:{ok:r.ok,code:r.code,hasResults:'results' in r},liveAtAbort,startedAtAbort,
    startedFinal:rec.started,terminatedFinal:rec.terminated,liveFinal:rec.live,
    terminatedSyncAfterAbort,liveAfterResolve,
    batchResolvedAfterAbortMs:eResolved-eAbort,
    messagesAfterAbort:rec.messages.filter(t=>t>=eAbort).length,
    messagesBeforeAbort:rec.messages.filter(t=>t<eAbort).length,
    epochAbort:eAbort,
    rafGap:{before:window.__sum(probe.raf,eStart,eAbort),after:window.__sum(probe.raf,eAbort,eEnd)},
    timeoutLatency:{before:window.__sum(probe.lat,eStart,eAbort),after:window.__sum(probe.lat,eAbort,eEnd)}};
  },{settings:{...settingsFor(4),count:EPISODES},afterMs:1500});
  await sleep(100);
  const lastClose=Math.max(0,...workerCloseEpochs.filter(t=>t>=out.epochAbort));
  const liveTargets=page.workers().length;
  cancellations.push({rep,...out,
   playwrightWorkerTargetsRemaining:liveTargets,
   lastWorkerTargetClosedAfterAbortMs:lastClose?lastClose-out.epochAbort:null,
   loadBefore,loadAfter:load()});
  console.log('CANCEL',JSON.stringify({rep,code:out.result.code,liveAtAbort:out.liveAtAbort,
   startedFinal:out.startedFinal,liveFinal:out.liveFinal,late:out.messagesAfterAbort,
   targetsRemaining:liveTargets,closeMs:cancellations.at(-1).lastWorkerTargetClosedAfterAbortMs,
   rafAfter:out.rafGap.after,toAfter:out.timeoutLatency.after}));
 }
 // After cancellation the path must still work and stay deterministic.
 const post=await runBatch(2);
 const postCancelIdentical=post.ok&&JSON.stringify(post.digests)===ref;

 const report={generatedBy:'tools/lab/bench-simworld-workers.mjs',date:new Date().toISOString(),
  episodes:EPISODES,reps:REPS,counts:COUNTS,ticksPerEpisode:360,campaignSeed:CAMPAIGN,
  host:{nproc:cpus().length,cpuModel:cpus()[0]?.model,totalMemMiB:Math.round(totalmem()/1048576),
   loadavgAtEnd:load(),chromium:version,headless:true,pageInfo,
   memorySources:{
    cdpPerTargetJSHeap:'Chromium CDP Runtime.getHeapUsage usedSize on the page and every worker target (sampled 20 ms)',
    processTreePss:'Linux /proc smaps_rollup Pss summed over the Chromium process tree (sampled 50 ms)',
    measureUserAgentSpecificMemory:pageInfo.hasMeasureUserAgentSpecificMemory&&pageInfo.crossOriginIsolated?'available':'NOT used (needs cross-origin isolation / not available; page is not crossOriginIsolated)',
    performanceMemory:pageInfo.hasPerformanceMemory?'present but main-thread only; not used':'absent'}},
  governorWithRealBrowserHints:realHintBudget,
  governorInputsUsedForMeasurement:{hardwareConcurrency:8,deviceMemoryGiB:16,note:'explicit authorization/hint inputs so count 4 is admitted; see realHints cap above'},
  rows,summary,determinism,cancellations,postCancelBatchIdenticalDigests:postCancelIdentical,
  pageErrors:errors};
 if(JSON_OUT)await writeFile(JSON_OUT,JSON.stringify(report,null,1));
 console.log('SUMMARY '+JSON.stringify(summary));
 console.log('DETERMINISM '+JSON.stringify({...determinism,oracleMainThread:undefined}));
 console.log('REAL_HINT_GOVERNOR '+JSON.stringify(realHintBudget));
 console.log('HOST '+JSON.stringify({...report.host,pageInfo}));
 const cancelOk=cancellations.every(c=>c.result.ok===false&&c.result.code==='aborted'&&!c.result.hasResults&&
  c.liveAtAbort===4&&c.liveFinal===0&&c.startedFinal===c.terminatedFinal&&c.messagesAfterAbort===0&&
  c.playwrightWorkerTargetsRemaining===0&&(c.lastWorkerTargetClosedAfterAbortMs??0)<2000);
 console.log('CANCELLATION_PASS',cancelOk);
 if(errors.length)console.log('PAGE_ERRORS',errors);
 if(!determinism.allByteIdenticalAcrossCountsAndReps||!determinism.allMatchMainThreadOracle||
  !postCancelIdentical||!cancelOk||errors.length)process.exitCode=1;
}finally{cdp?.close();tree?.stop();await browser?.close();await new Promise(ok=>server?.close(ok)||ok());
 await rm(dist,{force:true,recursive:true});}

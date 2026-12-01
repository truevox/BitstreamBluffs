/**
 * P0 #424: genuine waiting -> active service-worker update, SAME save layout and
 * SAME compiled game source. Preserve the player's READY across TWO live tabs;
 * after cold offline activation, physically Resume exactly once and continue.
 *
 * The served B sw.js differs only by one appended QA comment. The game assets,
 * build ID, savestate envelopes, code and cache namespace are byte-identical.
 * No fake IndexedDB rows, direct restore API or simulation tick injection.
 */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';

const root=resolve(process.argv[2]||'dist');
const sw=await readFile(resolve(root,'sw.js'));
assert((await stat(resolve(root,'index.html'))).isFile()&&sw.length>100,
 'compiled published PWA missing');
const sha=b=>createHash('sha256').update(b).digest('hex');
const oldSha=sha(sw);
// A meaningful new worker version through the actual browser SW update
// lifecycle, without changing ANY game/runtime identity or shipped source.
const newSw=Buffer.concat([sw,Buffer.from('\n// QA worker-script revision: same exact installed build; no game change.\n')]);
assert(sha(newSw)!==oldSha&&newSw.subarray(0,sw.length).equals(sw));
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json',
 '.png':'image/png','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2',
 '.webmanifest':'application/manifest+json','.bin':'application/octet-stream'};
const errors=[],outbound=[];
let activeVersion='a',server,browser,servedA=0,servedB=0;
const readSlot=async page=>page.evaluate(async()=>new Promise((yes,no)=>{
 const req=indexedDB.open('bb-single-use-suspend-v1',1);
 req.onsuccess=()=>{
  const db=req.result,tx=db.transaction('slots','readonly'),get=tx.objectStore('slots').get('local-suspend');
  get.onsuccess=async()=>{
   try{
    const r=get.result;
    if(!r){yes(null);return;}
    const bytes=Uint8Array.from(r.bytes);
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    yes({status:r.status,runId:r.runId,tick:r.tick,buildId:r.buildId,
     bytes:bytes.length,sha256:Array.from(digest,v=>v.toString(16).padStart(2,'0')).join('')});
   }catch(e){no(e);}finally{db.close();}
  };
  get.onerror=()=>{db.close();no(get.error);};
 };
 req.onerror=()=>no(req.error);
}));
const getPoint=(page,kind)=>page.evaluate(k=>{
 const g=window.__bbGame;
 const zone=k==='suspend'?(()=>{
  const p=g.scene.getScene('PauseScene'),i=p.menu.items.findIndex(x=>x.label==='SUSPEND RUN');
  if(i<0||!p.canSuspend)throw Error('no native player Suspend');
  return p.menu.rows[i].zone;
 })():g.scene.getScene('TitleScene').suspendButton;
 if(k==='resume'&&(zone.disabled||!zone.visible||zone.label.main.text!=='R RESUME SAVE'))
  throw Error('no native one-use Resume');
 const rect=g.canvas.getBoundingClientRect();
 const pt=k==='suspend'
  ?zone.getWorldTransformMatrix().transformPoint(zone.width/2,zone.height/2)
  :zone.getWorldTransformMatrix().transformPoint(zone.w/2,zone.h/2);
 return {x:rect.x+pt.x*rect.width/g.scale.gameSize.width,
  y:rect.y+pt.y*rect.height/g.scale.gameSize.height};
},kind);
try{
 server=createServer(async(req,res)=>{
  const rel=new URL(req.url,'http://local.invalid').pathname.slice(1)||'index.html';
  if(!rel||rel.split('/').some(x=>!x||x==='.'||x==='..'))return res.writeHead(403).end();
  const file=resolve(root,rel);
  if(!file.startsWith(root+sep))return res.writeHead(403).end();
  if(rel==='sw.js'){
   if(activeVersion==='a')servedA++;else servedB++;
   return res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'})
    .end(activeVersion==='a'?sw:newSw);
  }
  try{
   if(!(await stat(file)).isFile())throw Error('missing');
   res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream',
    'Cache-Control':'no-store'}).end(await readFile(file));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const ctx=await browser.newContext({serviceWorkers:'allow',viewport:{width:960,height:540}});
 await ctx.route('**/*',route=>{
  const url=route.request().url();
  if(url.startsWith(origin+'/'))return route.continue();
  outbound.push(route.request().method()+':'+url);return route.abort();
 });
 const watch=page=>page.on('pageerror',e=>errors.push(String(e.message)));
 const first=await ctx.newPage();watch(first);
 await first.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await first.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene'),null,{timeout:60000});
 await first.evaluate(()=>navigator.serviceWorker.ready);
 await first.reload({waitUntil:'domcontentloaded'});
 await first.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene')&&
  navigator.serviceWorker.controller,null,{timeout:30000});
 const originalBuild=await first.evaluate(()=>({
  version:window.__bbGame.registry.get('gameVersion'),
  buildId:window.__bbGame.registry.get('currentBuildId'),
  worker:(navigator.serviceWorker.controller?.state),
 }));
 assert(originalBuild.buildId&&originalBuild.worker==='activated');
 await first.evaluate(()=>window.__bbGame.scene.getScene('TitleScene').startRun('same-build-sw-update-proof',1));
 await first.waitForFunction(()=>window.__bbGame?.scene.isActive('RunScene')&&
  window.__bbGame.scene.getScene('RunScene').simClock?.tick>=180,null,{timeout:80000});
 await first.evaluate(()=>window.__bbGame.scene.getScene('RunScene').pauseRun());
 await first.waitForFunction(()=>window.__bbGame.scene.isActive('PauseScene')&&
  window.__bbGame.scene.getScene('PauseScene').canSuspend,null,{timeout:20000});
 await first.waitForTimeout(650);
 const originalRun=await first.evaluate(()=>{
  const r=window.__bbGame.scene.getScene('RunScene');
  return {runId:r.runId,tick:r.simClock.tick};
 });
 await first.mouse.click(...Object.values(await getPoint(first,'suspend')));
 await first.waitForFunction(()=>window.__bbGame.scene.isActive('TitleScene')&&
  window.__bbGame.scene.getScene('TitleScene')._suspendReady,null,{timeout:30000});
 const before=await readSlot(first);
 assert(before?.status==='ready'&&before.runId===originalRun.runId&&
  before.tick===originalRun.tick&&before.bytes>60000&&before.buildId===originalBuild.buildId,
  'real native stock READY missing');
 const second=await ctx.newPage();watch(second);
 await second.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await second.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene')&&
  window.__bbGame.scene.getScene('TitleScene')._suspendStatus==='ready'&&
  navigator.serviceWorker.controller,null,{timeout:30000,polling:250});
 // Both clients really hold the old worker. A new worker must WAIT; cannot
 // unilaterally seize an open old client or consume the native IDB slot.
 activeVersion='b';
 const waiting=await first.evaluate(async()=>{
  const r=await navigator.serviceWorker.getRegistration();
  await r.update();
  for(let i=0;i<120;i++){
   if(r.waiting?.state==='installed')return {installed:true,active:r.active?.state};
   await new Promise(ok=>setTimeout(ok,100));
  }
  return {installed:false};
 });
 assert(waiting.installed&&waiting.active==='activated'&&servedB>0,
  'new script did not enter genuine SW waiting state');
 assert.deepEqual(await readSlot(first),before,'worker download modified READY');
 assert.deepEqual(await readSlot(second),before,'second old tab saw changed READY');
 // Close the first client. The second still holds the old SW and original
 // unmodified build. No intervening old-tab reload or synthetic deletion.
 await first.close();
 await second.bringToFront();
 await second.waitForFunction(async()=>{
  const r=await navigator.serviceWorker.getRegistration();
  return r?.waiting?.state==='installed'&&
   window.__bbGame?.scene?.isActive('TitleScene');
 },null,{timeout:30000,polling:250});
 assert.deepEqual(await readSlot(second),before,'closing first tab lost native READY');
 await second.close();
 // All old clients are really gone. Newly installed B activates; old indexed
 // bytes stay because this is the SAME exact-source build, not migration.
 await new Promise(ok=>setTimeout(ok,900));
 await ctx.setOffline(true);
 const offline=await ctx.newPage();watch(offline);
 await offline.goto(origin+'/',{waitUntil:'domcontentloaded',timeout:30000});
 await offline.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene')&&
  !!navigator.serviceWorker.controller&&
  window.__bbGame.scene.getScene('TitleScene')._suspendReady,null,{timeout:30000,polling:250});
 const activated=await offline.evaluate(async()=>{
  const g=window.__bbGame,r=await navigator.serviceWorker.getRegistration();
  return {version:g.registry.get('gameVersion'),buildId:g.registry.get('currentBuildId'),
   active:r.active?.state,waiting:r.waiting?.state||null,
   controller:navigator.serviceWorker.controller?.state};
 });
 assert.equal(activated.buildId,originalBuild.buildId);
 assert.equal(activated.version,originalBuild.version);
 assert(activated.active==='activated'&&activated.waiting===null&&
  activated.controller==='activated','replacement SW failed to activate offline');
 assert.deepEqual(await readSlot(offline),before,'same-build SW update changed native READY bytes');
 await offline.evaluate(()=>{
  window.__sameBuildResumes=[];
  window.__bbGame.events.on('bb:runStart',ev=>{
   if(ev?.resumed){const r=window.__bbGame.scene.getScene('RunScene');
    window.__sameBuildResumes.push({id:r.runId,tick:r.simClock.tick});}
  });
 });
 const rp=await getPoint(offline,'resume');
 await offline.mouse.click(rp.x,rp.y);
 await offline.waitForFunction(()=>window.__bbGame.scene.isActive('RunScene')&&
  window.__sameBuildResumes?.length===1,null,{timeout:30000});
 const proof=await offline.evaluate(()=>window.__sameBuildResumes[0]);
 assert.deepEqual(proof,{id:before.runId,tick:before.tick},
  'same-build after-update native Resume changed source identity/tick');
 assert.equal(await readSlot(offline),null,'successful Resume did not consume slot exactly once');
 await offline.waitForFunction(tick=>{
  const r=window.__bbGame?.scene?.getScene('RunScene');
  return r?.crashed||r?.simClock?.tick>=tick+120;
 },before.tick,{timeout:30000});
 const continued=await offline.evaluate(()=>{
  const r=window.__bbGame.scene.getScene('RunScene');
  return {tick:r.simClock.tick,crashed:r.crashed,runId:r.runId,
   recorderTick:r.ghostRecorder?.lastTick,recorderErrors:r.ghostRecorder?.fingerprintErrorCount};
 });
 assert(!continued.crashed&&continued.tick>=before.tick+120&&
  continued.runId===before.runId&&continued.recorderTick===continued.tick&&
  continued.recorderErrors===0,'post-update original native continuation failed '+JSON.stringify(continued));
 const third=await ctx.newPage();watch(third);
 await third.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await third.waitForFunction(()=>window.__bbGame?.scene.isActive('TitleScene')&&
  window.__bbGame.scene.getScene('TitleScene')._suspendStatus==='empty',null,{timeout:30000,polling:250});
 assert.equal(await readSlot(third),null,'third tab saw spent save');
 assert.deepEqual(errors,[]);
 assert(!outbound.some(v=>!v.startsWith('GET:')&&!v.startsWith('HEAD:')),
  'unexpected modifying request');
 console.log('PASS_P0_424_SAME_BUILD_SW_UPDATE_ONCE',JSON.stringify({
  sameBuild:originalBuild.buildId,oldWorkerSha:oldSha,newWorkerSha:sha(newSw),
  updateWaiting:waiting,original:before,
  preservedTwoLiveTabs:true,coldOfflineActivated:activated,
  physicallyResumed:proof,postResume:continued,slotConsumedOnce:true,
  errors,outbound,
 }));
 await ctx.close();
}finally{
 await browser?.close();
 if(server)await new Promise(ok=>server.close(ok));
}

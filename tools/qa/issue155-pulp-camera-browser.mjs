/** Real browser: settings persistence, Reduce Motion lock, tick-indexed Phaser drone. */
import assert from 'node:assert/strict';
import {access} from 'node:fs/promises';
import path from 'node:path';
import {preview} from 'vite';
import {chromium} from 'playwright';

// #494 / #635 polish: SETTINGS moved from the Title menu to the MORE menu. Walk it the way a player does: select MORE,
// then SETTINGS in the MORE list (setSelected + activate = ArrowDown + Enter on the real MenuList).
const OPEN_SETTINGS=`async()=>{
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const t=window.__bbGame.scene.getScene('TitleScene');
  const press=(menu,label)=>{const i=(menu?.items||[]).findIndex(x=>x.label===label);
    if(i<0)throw Error('No '+label+' action');menu.setSelected(i);menu.activate(i);};
  press(t.menu,'MORE');await wait(500);
  if(!t.view?.menu)throw Error('MORE opened no menu view');
  press(t.view.menu,'SETTINGS');await wait(500);
}`;
// v2.31.0 polish: Settings is TABBED (one tab's rows at a time; PULP is on GAME, REDUCE MOTION on ACCESSIBILITY) and the
// explanation is the description strip under the list (SettingsView.descText), not the old per-row pulpHint footer.
const TAB=`(id)=>{const v=window.__bbGame.scene.getScene('TitleScene').view;
  const i=v.tabs.findIndex(t=>t.id===id);if(i<0)throw Error('No '+id+' tab');v._gotoTab(i);return v;}`;
const DESC=`()=>window.__bbGame.scene.getScene('TitleScene').view.descText.main.text.replace(/\\s+/g,' ').trim()`;
const PULP_LOCKED_DESC='REDUCE MOTION IS ON, SO PULP STAYS AT 99% LESS.';
const PULP_FREE_DESC='HOW WILD THE CAMERA FEELS. CAMERA ONLY - GAMEPLAY UNCHANGED.';
const gotoTab=(page,id)=>page.evaluate(`(${TAB})(${JSON.stringify(id)})&&0`);
const selectRow=(page,label)=>page.evaluate(l=>{const v=window.__bbGame.scene.getScene('TitleScene').view;
  const i=v.menu.items.findIndex(x=>x.label===l);if(i<0)throw Error('No '+l+' row');v.menu.setSelected(i);},label);
const root=process.cwd();
const dist=path.resolve(root,process.env.BSB_PULP_DIST||'dist');
await access(path.join(dist,'index.html'));
const server=await preview({root,base:'/',build:{outDir:dist},preview:{host:'127.0.0.1',port:0,strictPort:true,open:false}});
let browser;
try{
  const port=server.httpServer.address().port;
  browser=await chromium.launch({headless:true,args:[
    '--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-webgl',
  ]});
  const page=await browser.newPage({viewport:{width:1100,height:720}});
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${port}/`,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__bbGame?.scene?.isActive('TitleScene'),null,{timeout:25000});
  // Open the REAL native SettingsView and select Pulp; keyboard sends the
  // ordinary MenuInput event, which owns both persist and refresh.
  await page.evaluate(`(${OPEN_SETTINGS})()`);
  const opened=await page.evaluate(()=>{
    const t=window.__bbGame.scene.getScene('TitleScene');
    const v=t.view;
    const j=v.menu.items.findIndex(x=>x.label==='PULP');
    if(j<0)throw Error('Pulp setting not shown');
    v.menu.setSelected(j);
    return {rowCount:v.menu.items.length,choice:v.menu.items[j].get(),
      panelHeight:v.h,hasNativeControl:v.menu.items[j].kind==='choice'};
  });
  assert.ok(opened.rowCount>=1&&opened.rowCount<=8,'GAME tab must stay within the 8-row Settings capacity: '+opened.rowCount);
  assert.equal(opened.choice,'original');
  assert.equal(opened.panelHeight<=254,true);
  assert.equal(opened.hasNativeControl,true);
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(()=>window.__bbGame.registry.get('settings')?.pulp==='drone',null,{timeout:6000});
  const setting=await page.evaluate(()=>{
    const g=window.__bbGame,v=g.scene.getScene('TitleScene').view;
    return {stored:g.registry.get('settings')?.pulp,
      label:v.menu.items.find(x=>x.label==='PULP').get()};
  });
  assert.equal(setting.stored,'drone');
  assert.equal(setting.label,'drone');
  console.log('PULP_REAL_SETTINGS_SELECT_PASS',setting);
  const footerLayout=await page.evaluate(()=>{
    const v=window.__bbGame.scene.getScene('TitleScene').view,d=v.L.desc;
    // Panel-local geometry: the explanation must stay inside the layout module's description strip.
    return {descTop:v.descText.y,descBottom:v.descText.y+v.descText.main.height,stripTop:d.y,stripBottom:d.y+d.h,
      text:v.descText.main.text.replace(/\s+/g,' ').trim(),panelHeight:v.h};
  });
  assert.ok(footerLayout.descTop>=footerLayout.stripTop&&footerLayout.descBottom<=footerLayout.stripBottom,
    `Pulp explanation leaves the Settings description strip: ${JSON.stringify(footerLayout)}`);
  assert.equal(footerLayout.text,PULP_FREE_DESC);
  console.log('PULP_EXPLANATION_FOOTER_LAYOUT_PASS',footerLayout);
  // Non-reduced mode has only three selectable options; pressing Right
  // from 100% Pulp must WRAP to 99% Less, not stall on a ghost LOCKED item.
  await page.evaluate(()=>{
    const v=window.__bbGame.scene.getScene('TitleScene').view;
    const i=v.menu.items.findIndex(x=>x.label==='PULP');
    v.menu._adjust(i,1);
  });
  const wrapped=await page.evaluate(()=>window.__bbGame.registry.get('settings')?.pulp);
  assert.equal(wrapped,'less');
  await page.evaluate(()=>{
    const v=window.__bbGame.scene.getScene('TitleScene').view;
    v.menu._adjust(v.menu.items.findIndex(x=>x.label==='PULP'),-1);
  });
  assert.equal(await page.evaluate(()=>window.__bbGame.registry.get('settings')?.pulp),'drone');
  console.log('PULP_THREE_OPTION_WRAP_PASS');

  // Reduce Motion must override the player preference, explain its lock,
  // and reject even a physical attempt to change Pulp while locked.
  await gotoTab(page,'access');
  await selectRow(page,'REDUCE MOTION');
  await page.evaluate(()=>{const v=window.__bbGame.scene.getScene('TitleScene').view;v.menu._adjust(v.menu.selected,1);}); // AUTO -> ON using real MenuList
  await gotoTab(page,'game');
  await selectRow(page,'PULP');
  await page.waitForFunction(()=>{
    const v=window.__bbGame.scene.getScene('TitleScene').view;
    return v.menu.items.find(x=>x.label==='PULP')?.get()==='locked';
  },null,{timeout:5000});
  // The state getter and painted description are separate UI observations; wait for the
  // explanatory copy itself so the accessibility contract cannot pass on a label alone.
  await page.waitForFunction(`(${DESC})()===${JSON.stringify(PULP_LOCKED_DESC)}`,null,{timeout:5000});
  await page.keyboard.press('ArrowRight');
  const lock=await page.evaluate(`(()=>{
    const g=window.__bbGame,v=g.scene.getScene('TitleScene').view;
    return {display:v.menu.items.find(x=>x.label==='PULP').get(),
      saved:g.registry.get('settings')?.pulp,
      reduce:g.registry.get('settings')?.reduceMotion,
      explanation:(${DESC})()};
  })()`);
  assert.deepEqual(lock,{display:'locked',saved:'drone',reduce:'on',
    explanation:PULP_LOCKED_DESC});
  console.log('REDUCE_MOTION_PULP_LOCK_PASS',lock);
  await gotoTab(page,'access');
  await selectRow(page,'REDUCE MOTION');
  await page.evaluate(()=>{const v=window.__bbGame.scene.getScene('TitleScene').view;v.menu._adjust(v.menu.selected,1);}); // ON -> OFF
  await page.waitForFunction(()=>window.__bbGame.registry.get('settings')?.reduceMotion==='off');
  await gotoTab(page,'game');
  await selectRow(page,'PULP');
  await page.waitForFunction(`(${DESC})()===${JSON.stringify(PULP_FREE_DESC)}`,null,{timeout:5000});
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__bbGame?.scene?.isActive('TitleScene'),null,{timeout:25000});
  const persisted=await page.evaluate(()=>window.__bbGame.registry.get('settings'));
  assert.equal(persisted.pulp,'drone');assert.equal(persisted.reduceMotion,'off');
  console.log('PULP_PERSISTENCE_RELOAD_PASS');

  // OS accessibility preferences can change while Settings is ALREADY
  // visible. The painted label must update without a keypress or reopening.
  await page.evaluate(`(${OPEN_SETTINGS})()`);
  await gotoTab(page,'access');
  await selectRow(page,'REDUCE MOTION');
  await page.evaluate(()=>{const v=window.__bbGame.scene.getScene('TitleScene').view;v.menu._adjust(v.menu.selected,1);}); // OFF -> AUTO
  assert.equal(await page.evaluate(()=>window.__bbGame.registry.get('settings')?.reduceMotion),'auto');
  await gotoTab(page,'game'); // the live repaint is for the tab on screen: PULP must be visible while the OS preference flips
  await selectRow(page,'PULP');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(`(()=>{
    const v=window.__bbGame.scene.getScene('TitleScene').view;
    const i=v.menu.items.findIndex(x=>x.label==='PULP');
    return v.menu.rows[i].value?.main?.text?.includes('LOCKED') &&
      (${DESC})()===${JSON.stringify(PULP_LOCKED_DESC)};
  })()`,null,{timeout:5000});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(`(()=>{
    const v=window.__bbGame.scene.getScene('TitleScene').view;
    const i=v.menu.items.findIndex(x=>x.label==='PULP');
    return v.menu.rows[i].value?.main?.text?.includes('100% PULP') &&
      (${DESC})()===${JSON.stringify(PULP_FREE_DESC)};
  })()`,null,{timeout:5000});
  console.log('PULP_OS_MOTION_LIVE_LABEL_PASS');

  await page.evaluate(()=>window.__bbGame.scene.getScene('TitleScene').startRun('pulp-browser-smoke'));
  await page.waitForFunction(()=>window.__bbGame?.scene?.isActive('RunScene') &&
    window.__bbGame.scene.getScene('RunScene')?._cameraIntent?.mode==='drone',null,{timeout:25000});
  await page.waitForFunction(()=>window.__bbGame.scene.getScene('RunScene').simClock.tick>=160,null,{timeout:25000});
  const real=await page.evaluate(()=>{
    const r=window.__bbGame.scene.getScene('RunScene');
    const camera=r.cameras.main,i=r._cameraIntent;
    return {tick:r.simClock.tick,mode:i.mode,zoom:camera.zoom,roll:camera.rotation,
      worldLookAhead:i.lookAhead,cameraX:camera.scrollX,playerX:r.sled.x};
  });
  assert.equal(real.mode,'drone');
  assert.ok(real.tick>=160);
  assert.ok(Math.abs(real.roll)>1e-5,'real Phaser camera must receive Pulp roll');
  assert.ok(real.worldLookAhead>=250);
  assert.ok(real.zoom>=.45&&real.zoom<=1.04);
  console.log('PULP_REAL_RUNSCENE_CAMERA_PASS',real);

  // Use Phaser's own inverse camera transform to measure the rider's actual
  // screen point across a live Drone -> Original handoff. This independently
  // verifies the zoom/roll/clamp projection instead of reusing camera intent.
  await page.waitForFunction(()=>Math.abs(window.__bbGame.scene.getScene('RunScene').cameras.main.rotation)>.01,null,{timeout:10000});
  const handoff=await page.evaluate(()=>{
    const run=window.__bbGame.scene.getScene('RunScene'),camera=run.cameras.main;
    const project=(x,y)=>{
      const p0=camera.getWorldPoint(0,0),px=camera.getWorldPoint(1,0),py=camera.getWorldPoint(0,1);
      const a=px.x-p0.x,b=py.x-p0.x,c=px.y-p0.y,d=py.y-p0.y;
      const dx=x-p0.x,dy=y-p0.y,det=a*d-b*c;
      if(!Number.isFinite(det)||Math.abs(det)<1e-9)throw Error('camera transform is singular');
      return {x:(dx*d-b*dy)/det,y:(a*dy-dx*c)/det};
    };
    const before=project(run.sled.x,run.sled.y);
    const settings=window.__bbGame.registry.get('settings'),old=settings.pulp;
    settings.pulp='original';run.settings=settings;run.updateCamera(run.simClock.tickMs);
    const after=project(run.sled.x,run.sled.y);
    settings.pulp=old;run.settings=settings;run.updateCamera(run.simClock.tickMs);
    return {before,after,deltaPx:Math.hypot(after.x-before.x,after.y-before.y),restoredMode:run._cameraIntent?.mode};
  });
  assert.ok(handoff.deltaPx<=8,`Drone→Original camera handoff jumped ${handoff.deltaPx.toFixed(2)} screen pixels`);
  assert.equal(handoff.restoredMode,'drone');
  console.log('PULP_REAL_PHASER_CAMERA_HANDOFF_PASS',handoff);

  // Low-end Chromium proxy: throttle JS 4x, then measure the camera-only per-frame work
  // at one fixed simulation state. This does NOT replace a physical Chromebook run.
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  const perf=await page.evaluate(()=>{
    const g=window.__bbGame,run=g.scene.getScene('RunScene'),settings=g.registry.get('settings');
    const old={pulp:settings.pulp,reduceMotion:settings.reduceMotion};
    settings.reduceMotion='off';run.settings=settings;
    const Recorder=run.ghostRecorder?.constructor;
    if(!Recorder?.prototype?._fingerprint)throw Error('No native causal fingerprint recorder');
    const fingerprint=()=>{const r={fingerprints:[],fingerprintErrorCount:0,fingerprintErrors:[]};
      Recorder.prototype._fingerprint.call(r,run.simClock.tick,run);
      if(r.fingerprintErrorCount||r.fingerprints.length!==1)throw Error('camera benchmark fingerprint failed');
      return r.fingerprints[0];};
    const before=fingerprint(),tick=run.simClock.tick;
    const summarize=values=>{const a=values.slice().sort((x,y)=>x-y),at=p=>a[Math.min(a.length-1,Math.floor((a.length-1)*p))];
      return {count:a.length,mean:a.reduce((x,y)=>x+y,0)/a.length,p50:at(.5),p95:at(.95),p99:at(.99),max:a[a.length-1]};};
    const samples={};
    for(const mode of ['original','drone']){
      settings.pulp=mode;run.settings=settings;
      for(let i=0;i<500;i++)run.updateCamera(run.simClock.tickMs);
      const batches=[];
      for(let b=0;b<40;b++){
        const start=performance.now();
        for(let i=0;i<100;i++)run.updateCamera(run.simClock.tickMs);
        batches.push((performance.now()-start)/100);
      }
      samples[mode]=summarize(batches);
      const after=fingerprint();
      if(JSON.stringify(after)!==JSON.stringify(before))throw Error('Pulp camera mutated causal fingerprint in '+mode);
    }
    const afterTick=run.simClock.tick;
    settings.pulp=old.pulp;settings.reduceMotion=old.reduceMotion;run.settings=settings;
    run.updateCamera(run.simClock.tickMs);
    const delta=samples.drone.p95-samples.original.p95;
    return {cpuThrottleRate:4,iterationsPerMode:4500,tickBefore:tick,tickAfter:afterTick,
      original:samples.original,drone:samples.drone,p95DeltaMs:delta};
  });
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
  await cdp.detach();
  assert.equal(perf.tickBefore,perf.tickAfter,'camera benchmark must not advance simulation');
  assert.ok(perf.drone.p95<=1.0,`Pulp camera p95 ${perf.drone.p95.toFixed(3)}ms exceeds 1ms under 4x CPU throttle`);
  assert.ok(perf.p95DeltaMs<=0.25,`Pulp camera adds ${perf.p95DeltaMs.toFixed(3)}ms p95 under 4x CPU throttle`);
  console.log('PULP_CAMERA_CPU_THROTTLE_PROXY_PASS',perf);
  assert.deepEqual(errors,[],'no browser errors');
}finally{
  await browser?.close();
  if(server?.httpServer)await new Promise(resolve=>server.httpServer.close(resolve));
}

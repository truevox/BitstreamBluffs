/** Real browser: settings persistence, Reduce Motion lock, tick-indexed Phaser drone. */
import assert from 'node:assert/strict';
import {access} from 'node:fs/promises';
import path from 'node:path';
import {preview} from 'vite';
import {chromium} from 'playwright';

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
  const opened=await page.evaluate(()=>{
    const t=window.__bbGame.scene.getScene('TitleScene');
    const i=t.menu.items.findIndex(x=>x.label==='SETTINGS');
    if(i<0)throw Error('No Settings action');
    t.menu.activate(i);
    const v=t.view;
    const j=v.menu.items.findIndex(x=>x.label==='PULP');
    if(j<0)throw Error('Pulp setting not shown');
    v.menu.setSelected(j);
    return {rowCount:v.menu.items.length,choice:v.menu.items[j].get(),
      panelHeight:v.h,hasNativeControl:v.menu.items[j].kind==='choice'};
  });
  assert.equal(opened.rowCount,18);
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
    const v=window.__bbGame.scene.getScene('TitleScene').view;
    // Compare panel-local geometry: getBounds() is world-space and includes the panel's scene offset.
    return {hintBottom:v.pulpHint.y+v.pulpHint.main.height,dividerY:v.h-21,
      swatchesY:v.h-20,panelHeight:v.h};
  });
  assert.ok(footerLayout.hintBottom<=footerLayout.dividerY,
    `Pulp explanation overlaps palette divider: ${JSON.stringify(footerLayout)}`);
  assert.equal(footerLayout.swatchesY,footerLayout.dividerY+1);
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
  await page.evaluate(()=>{
    const v=window.__bbGame.scene.getScene('TitleScene').view;
    v.menu.setSelected(v.menu.items.findIndex(x=>x.label==='REDUCE MOTION'));
  });
  await page.evaluate(()=>{const v=window.__bbGame.scene.getScene('TitleScene').view;v.menu._adjust(v.menu.selected,1);}); // AUTO -> ON using real MenuList
  await page.waitForFunction(()=>{
    const v=window.__bbGame.scene.getScene('TitleScene').view;
    return v.menu.items.find(x=>x.label==='PULP')?.get()==='locked';
  },null,{timeout:5000});
  // The state getter and painted footer are separate UI observations; wait for the
  // explanatory copy itself so the accessibility contract cannot pass on a label alone.
  await page.waitForFunction(()=>window.__bbGame.scene.getScene('TitleScene').view.pulpHint?.main?.text===
    'REDUCE MOTION OVERRIDES PULP',null,{timeout:5000});
  await page.evaluate(()=>{
    const v=window.__bbGame.scene.getScene('TitleScene').view;
    v.menu.setSelected(v.menu.items.findIndex(x=>x.label==='PULP'));
  });
  await page.keyboard.press('ArrowRight');
  const lock=await page.evaluate(()=>{
    const g=window.__bbGame,v=g.scene.getScene('TitleScene').view;
    return {display:v.menu.items.find(x=>x.label==='PULP').get(),
      saved:g.registry.get('settings')?.pulp,
      reduce:g.registry.get('settings')?.reduceMotion,
      explanation:v.pulpHint?.main?.text||null};
  });
  assert.deepEqual(lock,{display:'locked',saved:'drone',reduce:'on',
    explanation:'REDUCE MOTION OVERRIDES PULP'});
  console.log('REDUCE_MOTION_PULP_LOCK_PASS',lock);
  await page.evaluate(()=>{
    const v=window.__bbGame.scene.getScene('TitleScene').view;
    v.menu.setSelected(v.menu.items.findIndex(x=>x.label==='REDUCE MOTION'));
  });
  await page.evaluate(()=>{const v=window.__bbGame.scene.getScene('TitleScene').view;v.menu._adjust(v.menu.selected,1);}); // ON -> OFF
  await page.waitForFunction(()=>window.__bbGame.registry.get('settings')?.reduceMotion==='off');
  await page.waitForFunction(()=>window.__bbGame.scene.getScene('TitleScene').view.pulpHint.main.text===
    'CAMERA ONLY - SIMULATION UNCHANGED');
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__bbGame?.scene?.isActive('TitleScene'),null,{timeout:25000});
  const persisted=await page.evaluate(()=>window.__bbGame.registry.get('settings'));
  assert.equal(persisted.pulp,'drone');assert.equal(persisted.reduceMotion,'off');
  console.log('PULP_PERSISTENCE_RELOAD_PASS');

  // OS accessibility preferences can change while Settings is ALREADY
  // visible. The painted label must update without a keypress or reopening.
  await page.evaluate(()=>{
    const t=window.__bbGame.scene.getScene('TitleScene');
    t.menu.activate(t.menu.items.findIndex(x=>x.label==='SETTINGS'));
    const v=t.view,i=v.menu.items.findIndex(x=>x.label==='REDUCE MOTION');
    v.menu._adjust(i,1); // OFF -> AUTO
  });
  assert.equal(await page.evaluate(()=>window.__bbGame.registry.get('settings')?.reduceMotion),'auto');
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.waitForFunction(()=>{
    const v=window.__bbGame.scene.getScene('TitleScene').view;
    const i=v.menu.items.findIndex(x=>x.label==='PULP');
    return v.menu.rows[i].value?.main?.text?.includes('LOCKED') &&
      v.pulpHint?.main?.text==='REDUCE MOTION OVERRIDES PULP';
  },null,{timeout:5000});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForFunction(()=>{
    const v=window.__bbGame.scene.getScene('TitleScene').view;
    const i=v.menu.items.findIndex(x=>x.label==='PULP');
    return v.menu.rows[i].value?.main?.text?.includes('100% PULP') &&
      v.pulpHint?.main?.text==='CAMERA ONLY - SIMULATION UNCHANGED';
  },null,{timeout:5000});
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

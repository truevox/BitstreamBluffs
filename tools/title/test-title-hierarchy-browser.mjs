#!/usr/bin/env node
/** #494: compiled Title, actual Phaser input and hit-zone geometry.
 * No saves, records, score, physics source or Ranked actions are modified.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const root=resolve(import.meta.dirname,'../..');
const port=await new Promise((done,fail)=>{
 const s=createServer();s.on('error',fail);s.listen(0,'127.0.0.1',()=>{
  const p=s.address().port;s.close(()=>done(p));
 });
});
const preview=spawn(join(root,'node_modules/.bin/vite'),
 ['preview','--host','127.0.0.1','--port',String(port),'--strictPort'],
 {cwd:root,stdio:['ignore','pipe','pipe']});
let browser;
try{
 let serving=false;
 for(let i=0;i<250;i++){
  try{if((await fetch(`http://127.0.0.1:${port}/`)).ok){serving=true;break;}}catch{}
  if(preview.exitCode!==null)break;
  await new Promise(r=>setTimeout(r,100));
 }
 assert.ok(serving,'compiled production preview did not boot');
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:960,height:540},serviceWorkers:'block'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`http://127.0.0.1:${port}/`,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__bbGame?.scene?.isActive?.('TitleScene'),null,{timeout:30000});
 const first=await page.evaluate(()=>{
  const g=window.__bbGame,s=g.scene.getScene('TitleScene');
  const rows=s.menu.items;
  const boxes=rows.map((r,i)=>{
   const cell=s.menu.rows[i],label=cell.label;
   return {name:r.label,sub:r.sub||null,primary:r.primary===true,
    color:label.colorKey,visible:label.visible};
  });
  const resume=s.suspendButton,backup=s.suspendBackupButton;
  const compact=b=>({x:b.x,y:b.y,w:b.w,h:b.h});
  return {rows:boxes,resume:compact(resume),backup:compact(backup),
   startIndex:s.menu.selected,started:g.scene.isActive('RunScene')};
 });
 // #494 final: one primary action and four calm rows; everything else lives under MORE.
 assert.deepEqual(first.rows.map(x=>x.name),['START RUN','DAILY RUN','SHOP','MORE']);
 assert.equal(first.rows[0].primary,true);
 assert.equal(first.rows[0].color,'lime');
 assert.deepEqual(first.resume,{x:8,y:152,w:208,h:16});
 assert.deepEqual(first.backup,{x:8,y:152,w:102,h:16});
 assert.equal(first.startIndex,0);assert.equal(first.started,false);
 // Both actual keyboard action routing and real modal focus must survive.
 await page.keyboard.press('ArrowDown');
 const selected=await page.evaluate(()=>{
  const s=window.__bbGame.scene.getScene('TitleScene');
  return {selected:s.menu.selected,heroColor:s.menu.rows[0].label.colorKey};
 });
 assert.equal(selected.selected,1);
 assert.equal(selected.heroColor,'lime','primary START should remain legible when not selected');
 // Use the existing H help shortcut to prove modal navigation without
 // launching a recorded/ranked session.
 await page.keyboard.press('h');
 const modal=await page.evaluate(()=>{
  const g=window.__bbGame,s=g.scene.getScene('TitleScene');
  return {view:s.view?.constructor?.name,runActive:g.scene.isActive('RunScene')};
 });
 assert.ok(modal.view?.includes('HowToPlay'),'H shortcut lost');
 assert.equal(modal.runActive,false);
 // Do not race the 260ms CRT modal transition (the host runner can be
 // slower than local). Observe completed animation, not a wall-clock sleep.
 await page.waitForFunction(()=>{
  const p=window.__bbGame.scene.getScene('TitleScene').view?.panel;
  return !!p&&p.alpha>=0.999&&Math.abs(p.scaleY-1)<0.001;
 },null,{timeout:15000});
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!window.__bbGame.scene.getScene('TitleScene').view,null,{timeout:5000});
 // MORE: reachable by keyboard, lists every supporting feature, Escape backs out.
 await page.keyboard.press('Escape');
 await page.evaluate(()=>{const t=window.__bbGame.scene.getScene('TitleScene');t.menu.setSelected(t.menu.items.findIndex(i=>i.label==='MORE'),true);});
 await page.keyboard.press('Enter');
 const more=await page.evaluate(()=>{const v=window.__bbGame.scene.getScene('TitleScene').view;return {name:v?.constructor?.name,rows:v?.menu.items.map(i=>i.label)};});
 assert.equal(more.name,'TitleMoreView');
 assert.deepEqual(more.rows,['ENTER SEED','LEADERBOARD','PROFILE','POSTCARD','HOW TO PLAY','SETTINGS','BAD PHYSICS']);
 // Same rule as the HOW TO PLAY modal above: observe the finished open animation, not a wall-clock sleep.
 await page.waitForFunction(()=>{
  const p=window.__bbGame.scene.getScene('TitleScene').view?.panel;
  return !!p&&p.alpha>=0.999&&Math.abs(p.scaleY-1)<0.001;
 },null,{timeout:15000});
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!window.__bbGame.scene.getScene('TitleScene').view,null,{timeout:15000});
 assert.deepEqual(errors,[],'compiled Title emitted a runtime error');
 console.log('PASS_COMPILED_TITLE_HIERARCHY',JSON.stringify({first,selected,modal}));
}finally{await browser?.close();preview.kill('SIGTERM');}

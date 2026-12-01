#!/usr/bin/env node
/** #211: actual compiled Chromium game input wiring; no physics/replay modifications. */
import assert from 'node:assert/strict';
import {preview} from 'vite';
import {chromium} from 'playwright';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'../..');
const server=await preview({root,base:'/',build:{outDir:resolve(root,'dist')},preview:{host:'127.0.0.1',port:0,strictPort:true}});
let browser;
const errors=[];
try {
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader']});
  const page=await browser.newPage({viewport:{width:960,height:540},hasTouch:true,serviceWorkers:'block'});
  page.on('pageerror',e=>errors.push(e.stack||e.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__bbGame?.scene?.isActive('TitleScene'),null,{timeout:30000});
  await page.evaluate(()=>{
    const g=window.__bbGame,router=g.registry.get('inputRouter');
    if(router.settings.controlLayout!=='tricksRight')throw Error('wrong default control scheme: '+router.settings.controlLayout);
    const pad={connected:true,mapping:'standard',index:0,id:'QA Trick Deck',axes:[0,0,0,0],
      buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
    Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]});
    window.__qaPad=pad;
    g.scene.getScene('TitleScene').startRun('ISSUE-211-TRICK-DECK-QA',0);
  });
  await page.waitForFunction(()=>window.__bbGame?.scene?.isActive('RunScene'),null,{timeout:30000});
  await page.evaluate(()=>window.__bbGame.scene.getScene('RunScene').scene.pause()); // freeze physics, not input router
  const cases=[
    ['right up','tilt',1,3,-1],['right down','tilt',-1,3,1],
    ['right left','corkscrew',true,2,-1],['right right','heli',1,2,1],
    ['left up','parachute',true,1,-1],['left left','airBrake',true,0,-1],
    ['left down','divebomb',true,1,1],['left right','tuck',true,0,1]
  ];
  for(const [name,field,value,index,amount] of cases){
    const got=await page.evaluate(({index,amount,field})=>{
      const p=window.__qaPad,i=window.__bbGame.registry.get('inputRouter');
      p.axes[index]=amount;i.poll();const actual=i.pad.state[field];
      p.axes[index]=0;i.poll();return actual;
    },{index,amount,field});
    assert.equal(got,value,name);
  }
  for(const [button,field,value] of [[6,'tilt',-1],[7,'tilt',1],[2,'corkscrew',true],
    [3,'heli',1],[0,'hop',true],[5,'hop',true],[11,'hop',true],[1,'airBrake',true],[4,'parachute',true]]){
    const got=await page.evaluate(({button,field})=>{
      const p=window.__qaPad,i=window.__bbGame.registry.get('inputRouter');
      p.buttons[button]={pressed:true,value:1};i.poll();const actual=i.pad.state[field];
      p.buttons[button]={pressed:false,value:0};i.poll();return actual;
    },{button,field});
    assert.equal(got,value,`alias button ${button}`);
  }
  const details=await page.evaluate(()=>{
    const g=window.__bbGame,i=g.registry.get('inputRouter'),p=window.__qaPad;
    p.buttons[0]={pressed:true,value:1};const first=i.poll().pressed.hop;
    p.buttons[5]={pressed:true,value:1};const second=i.poll().pressed.hop;
    p.buttons[11]={pressed:true,value:1};const third=i.poll().pressed.hop;
    p.buttons[0]={pressed:false,value:0};p.buttons[5]={pressed:false,value:0};
    const held=i.poll().hop;
    p.buttons[11]={pressed:false,value:0};const ended=i.poll().hop;
    const root=document.querySelector('.bb-touch-overlay');
    if(root?.style.display!=='block')throw Error('real overlay is not active');
    const zones=[...root.querySelectorAll('[data-zone]')].map(x=>x.dataset.zone);
    const [left,right]=[root.querySelector('[data-zone="left"]'),root.querySelector('[data-zone="right"]')];
    const point=el=>{const r=el.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];};
    const [lx,ly]=point(left),[rx,ry]=point(right);
    const send=(el,type,id,x,y)=>el.dispatchEvent(new PointerEvent(type,{
      bubbles:true,cancelable:true,pointerType:'touch',pointerId:id,clientX:x,clientY:y
    }));
    send(left,'pointerdown',101,lx,ly);
    const leftIdle=i.poll().hop;
    send(left,'pointermove',101,lx,ly-55);
    send(right,'pointerdown',102,rx,ry);
    const hopOnRight=i.poll();
    send(right,'pointermove',102,rx,ry-55);
    const both=i.poll();
    send(right,'pointermove',102,rx,ry);
    const neutral=i.poll();
    send(right,'pointerup',102,rx,ry);
    const released=i.poll();
    send(left,'pointerup',101,lx,ly-55);
    const leftReleased=i.poll();
    const top=[...root.querySelectorAll('[data-btn]')].map(x=>x.dataset.btn);
    return {first,second,third,held,ended,zones,top,leftIdle,
      hopRight:hopOnRight.pressed.hop,airRight:hopOnRight.parachute,
      hopWithTrick:both.hop,frontWithTrick:both.tilt,
      airWithTrick:both.parachute,neutralHop:neutral.hop,neutralTilt:neutral.tilt,
      releasedHop:released.hop,leftReleased:leftReleased.parachute,
      layout:i.settings.controlLayout};
  });
  assert.equal(details.first,true);
  assert.equal(details.second,false);
  assert.equal(details.third,false);
  assert.equal(details.held,true);
  assert.equal(details.ended,false);
  assert.deepEqual(details.zones,['left','right']);
  assert.deepEqual(details.top,['reset','pause']);
  assert.equal(details.leftIdle,false);
  assert.equal(details.hopRight,true);
  assert.equal(details.airRight,true);
  assert.equal(details.hopWithTrick,true);
  assert.equal(details.frontWithTrick,1);
  assert.equal(details.airWithTrick,true);
  assert.equal(details.neutralHop,true);
  assert.equal(details.neutralTilt,0);
  assert.equal(details.releasedHop,false);
  assert.equal(details.leftReleased,false);
  assert.deepEqual(errors,[],'compiled game must have no page errors');
  console.log(JSON.stringify({ok:true,compiled:true,layout:details.layout,gamepadCases:17,touchZones:details.zones,touchSystemButtons:details.top,errors},null,2));
} finally {
  if(browser)await browser.close();
  await new Promise(resolve=>server.httpServer.close(resolve));
}

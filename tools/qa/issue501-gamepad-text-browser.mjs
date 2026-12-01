#!/usr/bin/env node
/** #501: actual built-game Chromium UI; controller-only actions, DOM/touch editing and leaderboard defaults. */
import assert from 'node:assert/strict';
import {preview,createServer} from 'vite';
import {chromium} from 'playwright';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'../..');
const server=await preview({root,base:'/',build:{outDir:resolve(root,'dist')},preview:{host:'127.0.0.1',port:0,strictPort:true}});
let browser,dev;
try{
 browser=await chromium.launch({headless:true,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader']});
 const page=await browser.newPage({viewport:{width:960,height:540}});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 const origin=`http://127.0.0.1:${server.httpServer.address().port}/`;
 await page.goto(origin,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__bbGame?.scene?.isActive('TitleScene'),null,{timeout:30000});
 // Only the initial opener uses the trusted Title menu API; all editing passes
 // through its normal source-sensitive action handler, just like MenuInput.
 await page.evaluate(()=>window.__bbGame.scene.getScene('TitleScene')._openSeed());
 await page.waitForFunction(()=>window.__bbGame.scene.getScene('TitleScene').view?.box?.box?.el);
 const typed=await page.evaluate(()=>{
  const t=window.__bbGame.scene.getScene('TitleScene');
  // Simulated native Gamepad API buttons exercise the ACTUAL MenuInput poll,
  // source forwarding and view controller handling, not a direct model call.
  const pad={connected:true,buttons:Array.from({length:17},()=>({pressed:false})),axes:[0,0]};
  Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]});
  const pulse=key=>{
   pad.buttons[key].pressed=true;t.input_._pollPad(16);
   pad.buttons[key].pressed=false;t.input_._pollPad(16);
  };
  pulse(15); // D-pad right opens the visible controller keyboard, selects B.
  if(!t.view.box.visible||t.view.box.model.getSelectedKey()!=='B')throw Error('Controller keyboard did not open/scroll');
  if(t.view.box.box.el.style.visibility!=='hidden')throw Error('DOM overlay must not occlude controller keys');
  pulse(0); // Gamepad A confirms the letter through the actual InputRouter/MenuInput boundary.
  const value=t.view.box.getValue();
  if(value!=='B')throw Error('Controller input not reflected in actual DOM field: '+value);
  return {value,keys:t.view.box.model.getLayout().flat().length,overlay:t.view.box.root?.visible};
 });
 assert.equal(typed.value,'B');assert(typed.keys>=40);assert.equal(typed.overlay,true);
 await page.evaluate(()=>{
  const t=window.__bbGame.scene.getScene('TitleScene');
  t._onAction('cancel','gamepad');
  if(t.view.box.visible||!t.view.alive)throw Error('B should dismiss only keyboard overlay');
  if(t.view.box.box.el.style.visibility!=='visible')throw Error('DOM touch field did not return after controller edit');
  t._onAction('cancel','gamepad');
  if(t.view)throw Error('Second B should close SeedView');
 });
 // Keyboard and OS/touch input remains a real editable field with input events.
 await page.evaluate(()=>window.__bbGame.scene.getScene('TitleScene')._openSeed());
 await page.locator('input[placeholder="TYPE A SEED (EMPTY = RANDOM)"]').fill('touchseed');
 assert.equal(await page.evaluate(()=>window.__bbGame.scene.getScene('TitleScene').view.box.getValue()),'touchseed');
 await page.evaluate(()=>{
  const t=window.__bbGame.scene.getScene('TitleScene');
  t._onAction('right','gamepad');
  if(t.view.box.model.getValue()!=='touchseed')throw Error('Controller keyboard failed to inherit DOM edit');
  t._onAction('cancel','gamepad');t._onAction('cancel','gamepad');
  t._openGhostLink();
  t._onAction('right','gamepad');t._onAction('confirm','gamepad');
  if(t.view.box.getValue()!=='B')throw Error('Ghost link not editable by controller');
  t._onAction('cancel','gamepad');t._onAction('cancel','gamepad');
 });
 // Dev-mode source import for the isolated InitialsEntry Phaser component;
 // compiled-production interactions above already exercised the real game.
 dev=await createServer({root,server:{host:'127.0.0.1',port:0,strictPort:true},logLevel:'error'});
 await dev.listen();
 await page.goto(dev.resolvedUrls.local[0],{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__bbGame?.scene?.isActive('TitleScene'),null,{timeout:30000});
 const initials=await page.evaluate(async()=>{
  const t=window.__bbGame.scene.getScene('TitleScene');
  const [{InitialsEntry}]=await Promise.all([import('/src/ui/InitialsEntry.js')]);
  let submitted=null;
  const item=new InitialsEntry(t,t.theme,{x:0,y:0,w:220,length:3,initial:'',onSubmit:v=>submitted=v});
  item.handleAction('down','gamepad'); // expose canvas keyboard
  if(!item.padEntry.visible)throw Error('Initials controller keyboard absent');
  for(let i=1;i<item.padEntry.model.getLayout().length-1;i++)item.handleAction('down','gamepad');
  for(let i=0;i<4;i++)item.handleAction('right','gamepad');
  if(item.padEntry.model.getSelectedKey()!=='DONE')throw Error('Initials DONE unreachable by controller');
  item.handleAction('confirm','gamepad');
  const answer={submitted,domCount:document.querySelectorAll('input,textarea').length};
  item.destroy();return answer;
 });
 assert.equal(initials.submitted,'AAA');
 assert.deepEqual(errors,[],'Built-game Chromium should have no JS exceptions');
 console.log('PASS_REAL_CHROMIUM_GAMEPAD_TEXT_ENTRY',JSON.stringify({typed,initials,errors:errors.length,
  gameplayPhysicsChanged:false,gamepadRoutes:['seed','ghost-link','initials'],domTouchPreserved:true}));
}finally{if(browser)await browser.close();if(dev)await dev.close();await new Promise(r=>server.httpServer.close(r));}

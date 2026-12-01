#!/usr/bin/env node
/** Native Phaser+DOM check of the actual overlooked #501 input views.
 * A disposable origin; no user profile or ranked/Verified outcomes touched.
 */
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'../..');
const dev=await createServer({root,server:{host:'127.0.0.1',port:0,strictPort:true},logLevel:'error'});
let browser;
try{
 await dev.listen();
 browser=await chromium.launch({headless:true,
  executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:960,height:540}}),errors=[];
 page.on('pageerror',e=>errors.push(e.stack||e.message));
 await page.goto(dev.resolvedUrls.local[0],{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__bbGame?.scene?.isActive?.('TitleScene'),null,{timeout:20000});
 const results=await page.evaluate(async()=>{
  const t=window.__bbGame.scene.getScene('TitleScene');
  const {SharecodeView,ShopView}=await import('/src/ui/Views.js');
  const {PostcardOpenView}=await import('/src/ui/PostcardOpenView.js');
  const {PauseScene}=await import('/src/scenes/PauseScene.js');
  const {GameOverScene}=await import('/src/scenes/GameOverScene.js');
  let closes=0;
  const share=new SharecodeView(t,t.theme,{mode:'import',onClose:()=>closes++});
  share.handleAction('right','gamepad');
  if(!share.box.visible||share.box.box.el.style.visibility!=='hidden')throw Error('Sharecode pad editor invisible');
  share.handleAction('confirm','gamepad');
  if(share.box.getValue()!=='B')throw Error('Sharecode controller text missing');
  const veryLongSharecode='BB1:'+('R'.repeat(1048576));
  share.box.setValue(veryLongSharecode);
  share.handleAction('right','gamepad');share.handleAction('confirm','gamepad');
  if(share.box.getValue()!==veryLongSharecode||share.box.model.getValue()!==veryLongSharecode)
   throw Error('Oversized native Sharecode import was silently truncated');
  if(share.box.box.el.maxLength!==-1)
   throw Error('Sharecode text paste gained a new native input ceiling');
  share.handleAction('cancel','gamepad');
  if(share.box.visible||share.box.box.el.style.visibility!=='visible')throw Error('Sharecode B must restore DOM');
  share.handleAction('cancel','gamepad');
  if(closes!==1)throw Error('Second Sharecode B should close view');
  share.destroy();

  const exportView=new SharecodeView(t,t.theme,{mode:'export',onClose:()=>closes++});
  const fullCode='BB1:'+('Z'.repeat(9000));
  exportView.box.setValue(fullCode);
  exportView.handleAction('right','gamepad');
  if(exportView.box.getValue()!==fullCode||exportView.box.el.readOnly!==true)
   throw Error('Readonly export code modified by controller');
  exportView.destroy();

  const post=new PostcardOpenView(t,t.theme,{onClose:()=>closes++,onOpen:()=>{throw Error('Not authorized');}});
  const longPostcard='BBCARD:'+('Z'.repeat(9000));
  post.box.setValue(longPostcard);
  post.handleAction('right','gamepad');
  if(post.box.getValue()!==longPostcard)throw Error('Long postcard was truncated on keypad open');
  post.handleAction('confirm','gamepad');
  if(!post.box.visible||post.box.getValue()!==longPostcard+'B')
   throw Error('Postcard controller edit corrupted long code');
  post.handleAction('cancel','gamepad');
  if(post.box.visible||post.box.box.el.style.visibility!=='visible')throw Error('Postcard B must restore real DOM');
  post.handleAction('cancel','gamepad');
  if(closes!==2)throw Error('Postcard second B should close view');
  post.destroy();

  const shop=new ShopView(t,t.theme,{onClose:()=>closes++});
  shop.archivePage=true;
  shop._openArchiveSearch();
  if(!shop.archiveSearchBox)throw Error('Archive search did not open');
  shop.handleAction('right','gamepad');shop.handleAction('confirm','gamepad');
  if(!shop.archiveSearchBox.visible||shop.archiveSearchBox.getValue()!=='B')
   throw Error('Archive search gamepad text missing');
  shop.handleAction('cancel','gamepad');
  if(shop.archiveSearchBox.visible)throw Error('Archive B must first hide overlay');
  shop.handleAction('cancel','gamepad');
  if(shop.archiveSearchBox)throw Error('Archive second B must close search, not shop');
  shop.destroy();

  let pauseRoute=null;
  PauseScene.prototype._onAction.call({leaving:false,_menuOpening:false,
    view:{handleAction:(action,source)=>pauseRoute=[action,source]}},'right','gamepad');
  if(JSON.stringify(pauseRoute)!==JSON.stringify(['right','gamepad']))throw Error('PauseScene lost gamepad source');
  let gameOverRoute=null;
  GameOverScene.prototype._onAction.call({leaving:false,shopOpen:true,
    shopView:{archiveSearchBox:{},handleAction:(action,source)=>gameOverRoute=[action,source]}},
   'cancel','gamepad');
  if(JSON.stringify(gameOverRoute)!==JSON.stringify(['cancel','gamepad']))
   throw Error('GameOverScene stole archive keyboard cancel');
  return {sharecode:true,readOnlyExport:true,postcard:true,archive:true,
   pauseRoute,gameOverRoute,closes};
 });
 assert.deepEqual(errors,[], 'real browser Phaser scenes must have no JS exceptions');
 console.log('PASS_501_ALL_EXISTING_TEXT_VIEWS',JSON.stringify(results));
}finally{await browser?.close();await dev.close();}

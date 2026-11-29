/** #74: compiled browser proof: actual postcard -> shared URL -> inert preview -> real click -> unranked takeover. */
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {boot,closeHarness,freshPage,recordRun,launchTakeoverInPage,seekToReady} from './test-takeover-browser.mjs';
import {buildTakeoverDescriptor} from '../src/systems/replay/Takeover.js';
import {makePostcardLink,POSTCARD_LINK_HASH} from '../src/systems/replay/PostcardLink.js';

const key=async(page,code,letter)=>page.evaluate(({code,letter})=>{
  for(const type of ['keydown','keyup'])window.dispatchEvent(new KeyboardEvent(type,{
    code,key:letter,keyCode:letter.toUpperCase().charCodeAt(0),
    which:letter.toUpperCase().charCodeAt(0),bubbles:true,cancelable:true,
  }));
},{code,letter});
const pass=(message,condition)=>{assert.ok(condition,message);console.log('PASS '+message);};
if (process.env.CI && process.env.BSB_LINK_QA_REUSE==='1')
  throw new Error('CI must always record an actual RunScene postcard');
let browser=null;
await boot();
try {
  let code;
  if(process.env.BSB_LINK_QA_REUSE==='1'&&existsSync('/tmp/bsb74-captured-postcard.txt')){
    code=readFileSync('/tmp/bsb74-captured-postcard.txt','utf8').trim();
  }else{
    // The sender is the existing audited real-RunScene browser harness.
    const {P:sender,info}=await recordRun();
    const tick=info.tape.endTick-1100;
    await launchTakeoverInPage(sender.page,buildTakeoverDescriptor({tape:info.tape,tick,source:'last-run'}));
    assert.equal(await seekToReady(sender.page),'ready');
    await key(sender.page,'KeyP','p');
    await sender.page.waitForFunction(()=>!!window.__tk.g.scene.getScene('UIScene').postcardReady?.view?.share?.code,
      null,{timeout:15000});
    code=await sender.page.evaluate(()=>window.__tk.g.scene.getScene('UIScene').postcardReady.view.share.code);
    writeFileSync('/tmp/bsb74-captured-postcard.txt',code);
    await sender.close();
  }
  const link=makePostcardLink(code,{href:'https://simulate.sledhead.ing/?utm_source=qa'});
  pass('actual recorded postcard fits client-only HTTPS link',link.ok&&link.url.length<8192&&
    !link.url.includes('utm_source'));
  console.log('SENDER_CODE_LENGTH',code.length);
  // The standard takeover harness freezes the visible UI's CRT animation;
  // recipients MUST be created in untouched Chromium pages with live RAF.
  const locator=await freshPage();
  const root=locator.page.url().split('?')[0].split('#')[0];
  await locator.close();
  browser=await chromium.launch({
    executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),headless:true,
    args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--enable-webgl'],
  });
  const newRecipient=async(fragment='')=>{
    const ctx=await browser.newContext({viewport:{width:960,height:540},serviceWorkers:'block'});
    const page=await ctx.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(String(e.message||e)));
    await page.goto(root+fragment,{waitUntil:'domcontentloaded'});
    return {page,ctx,errors,close:()=>ctx.close()};
  };
  const R=await newRecipient(POSTCARD_LINK_HASH+code);
  const requests=[];
  R.page.on('request',r=>{if(['POST','PUT','PATCH','DELETE'].includes(r.method()))requests.push(r.method()+' '+r.url());});
  await R.page.waitForFunction(code=>{
    const g=window.__bbGame,v=g?.scene?.getScene('TitleScene')?.view;
    return !!v?.box&&v.box.getValue()===code;
  },code,{timeout:20000});
  await R.page.waitForFunction(()=>{
    const v=window.__bbGame?.scene?.getScene('TitleScene')?.view;
    return v?.panel?.alpha>=0.995&&v.panel.scaleX>=0.995&&v.panel.scaleY>=0.995;
  },null,{timeout:10000});
  const preview=await R.page.evaluate(()=>{
    const g=window.__bbGame,t=g.scene.getScene('TitleScene');
    return {url:location.href,hash:location.hash,code:t.view.box.getValue().slice(0,6),
      notice:t.view.status.main.text,starting:t.starting,run:g.scene.isActive('RunScene'),
      panelAlpha:t.view.panel.alpha};
  });
  pass('cold received link is scrubbed, visible and NOT started',preview.hash===''&&
    preview.code==='BBPC1.'&&preview.notice.includes('PRESS OPEN')&&
    preview.starting===false&&preview.run===false&&preview.panelAlpha>=0.995&&
    !preview.url.includes(code));
  const coord=await R.page.evaluate(()=>{
    const g=window.__bbGame,v=g.scene.getScene('TitleScene').view,z=v.openBtn.zone;
    const pt=z.getWorldTransformMatrix().transformPoint(z.width/2,z.height/2);
    const rect=g.canvas.getBoundingClientRect();
    return {x:rect.left+pt.x/g.scale.gameSize.width*rect.width,
      y:rect.top+pt.y/g.scale.gameSize.height*rect.height};
  });
  await R.page.mouse.click(coord.x,coord.y);
  await R.page.waitForFunction(()=>window.__bbGame?.scene?.isActive('RunScene'),null,{timeout:25000});
  const run=await R.page.evaluate(()=>{
    const g=window.__bbGame,r=g.scene.getScene('RunScene');
    return {active:g.scene.isActive('RunScene'),practice:r?.unrankedPractice,
      source:r?.takeover?.descriptor?.source,windowTicks:r?.takeover?.descriptor?.postcard?.windowTicks};
  });
  pass('physical OPEN launches only an unranked postcard takeover',run.active&&
    run.practice===true&&run.source==='postcard'&&run.windowTicks>=600);
  assert.deepEqual(requests,[]);assert.deepEqual(R.errors,[]);
  await R.close();
  console.log('COLD_LINK_PASS',JSON.stringify({preview,run,coord}));

  const S=await newRecipient();
  await S.page.goto(root+POSTCARD_LINK_HASH+code,{waitUntil:'domcontentloaded'});
  await S.page.waitForFunction(code=>{
    const g=window.__bbGame,v=g?.scene?.getScene('TitleScene')?.view;
    return !!v?.box&&v.box.getValue()===code&&location.hash==='';
  },code,{timeout:12000});
  pass('same-tab hashchange also opens inert preview',!(await S.page.evaluate(()=>window.__bbGame.scene.isActive('RunScene'))));
  assert.deepEqual(S.errors,[]);await S.close();

  const B=await newRecipient(POSTCARD_LINK_HASH+'BBPC1.%3Cscript%3E');
  await B.page.waitForFunction(()=>window.__bbGame?.scene?.getScene('TitleScene')?.view?.status?.main?.text?.includes('LINK REFUSED'),
    null,{timeout:12000});
  const bad=await B.page.evaluate(()=>{
    const g=window.__bbGame,v=g.scene.getScene('TitleScene').view;
    return {hash:location.hash,code:v.box.getValue(),run:g.scene.isActive('RunScene')};
  });
  pass('tampered link never starts or retains malicious fragment',bad.hash===''&&bad.code===''&&!bad.run);
  await B.close();
  console.log('POSTCARD_LINK_REAL_BROWSER_PASS',JSON.stringify({codeLength:code.length,unranked:true}));
}finally{await browser?.close();await closeHarness();}

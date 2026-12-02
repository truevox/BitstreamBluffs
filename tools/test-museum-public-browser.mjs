/** Real compiled-game Museum entry and local-only GhostTape browser acceptance. */
import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {preview} from 'vite';
import {SIM_REVISION} from '../src/systems/replay/ruleset.js';
let server,browser;
const errors=[];
const pass=(name,data={})=>console.log('PASS_MUSEUM_PUBLIC',JSON.stringify({name,...data}));
const tape=JSON.stringify({format:'bb-ghost-tape',version:1,simTickHz:120,
 trace:Buffer.from(new Float32Array([0,1,0,2,3,0]).buffer).toString('base64'),
 simRevision:9,physicsVersion:1,rulesetId:'sha256:'+'a'.repeat(64)});
const fixture=(name,content=tape)=>({name,mimeType:'application/json',buffer:Buffer.from(content)});
try {
 server=await preview({base:process.env.MUSEUM_PREVIEW_BASE||'/',preview:{host:'127.0.0.1',port:0,strictPort:true}});
 const origin='http://127.0.0.1:'+server.httpServer.address().port;
 const base=process.env.MUSEUM_PREVIEW_BASE||'/';
 if(!/^\/(?:[a-zA-Z0-9_-]+\/)*$/.test(base))throw Error('Invalid test preview base');
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:960,height:540}});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 const museumRequests=[];
 page.on('request',r=>museumRequests.push({method:r.method(),url:r.url()}));
 // The Title enters attract mode after 20 s idle (TitleScene ATTRACT_MS) and then swallows the first key or
 // chip click as a wake-up (WAKE_SWALLOW_MS 220). Slow CI runners can cross that threshold before the test acts,
 // which made the offline steps flaky. Wake it the way a player would before pressing M or clicking the chip.
 const titleReady=()=>{const g=window.__bbGame,s=g?.scene?.getScene('TitleScene');
  return !!(g?.scene?.isActive('TitleScene')&&s?.museumButton?.scene);};
 const wakeTitle=async()=>{
  await page.waitForFunction(titleReady,null,{timeout:60000});
  if(await page.evaluate(()=>window.__bbGame.scene.getScene('TitleScene').attract)){
   await page.keyboard.press('Shift');
   await page.waitForFunction(()=>!window.__bbGame.scene.getScene('TitleScene').attract,null,{timeout:5000});
  }
  await page.waitForFunction(()=>{const s=window.__bbGame.scene.getScene('TitleScene');
   return !s.attract&&!s.view&&!s.starting&&s.time.now-s.attractExitAt>220;},null,{timeout:5000});
 };
 const boot=async()=>{
  await page.goto(origin+base+'index.html',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__bbGame?.scene?.isActive('TitleScene')&&
    window.__bbGame.scene.getScene('TitleScene').museumButton?.scene,null,{timeout:60000});
 };
 await boot();
 const offline=process.env.MUSEUM_REQUIRE_OFFLINE==='1';
 if(offline){
  const scope=await page.evaluate(async()=>{const reg=await navigator.serviceWorker.ready;return reg.scope;});
  assert.equal(new URL(scope).pathname,base,'service worker scope matches game base');
  const reloadStart=Date.now();
  // Diagnostics for the post-reload wait, printed only if it times out.
  const pending=new Map(),consoleTail=[];
  const onReq=r=>pending.set(r,{t:Date.now(),url:r.url()}),onDone=r=>pending.delete(r);
  const onConsole=m=>{consoleTail.push(m.type()+': '+m.text().slice(0,160));if(consoleTail.length>12)consoleTail.shift();};
  page.on('request',onReq);page.on('requestfinished',onDone);page.on('requestfailed',onDone);page.on('console',onConsole);
  await page.reload({waitUntil:'domcontentloaded'});
  // Same 60 s budget as the first boot: CI runners have taken over 30 s here.
  try{
   await page.waitForFunction(()=>{const g=window.__bbGame,s=g?.scene?.getScene('TitleScene');
     return !!(g?.scene?.isActive('TitleScene')&&s?.museumButton?.scene&&navigator.serviceWorker.controller);},
     null,{timeout:60000});
  }catch(err){
   const state=await page.evaluate(async()=>{const g=window.__bbGame,reg=await navigator.serviceWorker.getRegistration();
     const pre=g?.scene?.getScene('PreloadScene')?.load;
     return {readyState:document.readyState,url:location.href,game:!!g,
      activeScenes:g?g.scene.getScenes(true).map(x=>x.sys.settings.key):[],
      museumButton:!!g?.scene?.getScene('TitleScene')?.museumButton?.scene,
      controller:navigator.serviceWorker.controller?.scriptURL||null,
      sw:{active:reg?.active?.state||null,waiting:reg?.waiting?.state||null,installing:reg?.installing?.state||null},
      preload:pre?{progress:pre.progress,inflight:pre.inflight?.size,queued:pre.list?.size}:null};}).catch(e=>({evaluateError:e.message}));
   console.log('MUSEUM_OFFLINE_RELOAD_DIAG',JSON.stringify({ms:Date.now()-reloadStart,state,
    pending:[...pending.values()].map(p=>p.url.replace(origin,'')+' '+(Date.now()-p.t)+'ms').slice(0,15),
    console:consoleTail,pageErrors:errors.slice(-5)}));
   throw err;
  }finally{page.off('request',onReq);page.off('requestfinished',onDone);page.off('requestfailed',onDone);page.off('console',onConsole);}
  await context.setOffline(true);
  pass('offline service worker controls game before entering Museum',{base,reloadMs:Date.now()-reloadStart});
 }
 const layout=await page.evaluate(()=>{
  const s=window.__bbGame.scene.getScene('TitleScene');
  const rects=[s.museumButton,s.postcardButton,s.helpButton].map(b=>({x:b.x,y:b.y,w:b.w,h:b.h}));
  return {rects,nonoverlap:rects.every((a,i)=>rects.every((b,j)=>i===j||
     a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y))};
 });
 assert.equal(layout.nonoverlap,true,'title chips must not overlap');pass('title chip layout',layout);
 await wakeTitle();
 await page.keyboard.press('m');
 await page.waitForURL('**/tools/museum-of-bad-physics.html',{timeout:12000});
 assert.match(await page.title(),/Museum of Bad Physics/);
 await page.waitForFunction(()=>document.querySelectorAll('#historical-gallery .historical-card').length===9||
  document.getElementById('historical-status').dataset.tone==='error',null,{timeout:15000});
 const archiveStatus=await page.locator('#historical-status').innerText();
 assert.equal(await page.locator('#historical-status').getAttribute('data-tone'),'ok',archiveStatus);
 assert.ok(archiveStatus.includes(`Current simulator SIM${SIM_REVISION}.`),archiveStatus);
 const historical=await page.locator('#historical-gallery .historical-card').evaluateAll(cards=>cards.map(card=>({
  id:card.dataset.fixtureId,revision:card.dataset.simRevision,provenance:card.dataset.provenance,
  scoreVisible:card.dataset.scoreVisible,title:card.querySelector('h2')?.textContent,
  text:card.textContent,scoreLabels:[...card.querySelectorAll('.metric strong')].map(x=>x.textContent).filter(x=>/^Score:/i.test(x)),
  image:card.querySelector('img')?.getAttribute('src'),
 })));
 assert.equal(historical.length,9);
 assert.ok(historical.every(card=>card.revision==='6'&&card.provenance==='source-pinned'&&
  card.scoreVisible==='false'&&card.scoreLabels.length===0&&card.image?.startsWith('blob:')));
 assert.ok(historical.some(card=>card.id==='bsod-pursuit-catch'&&card.text.includes('v2.19.21')&&
  card.text.includes('35ad8ac36d4f05a5866a81bf305aee2d600544cc')));
 assert.ok(historical.every(card=>card.text.includes('Synthetic conformance diagnostic')&&
  card.text.includes('Not displayed or converted')));
 for(let index=0;index<9;index++){
  await page.locator('#historical-gallery .historical-card img').nth(index).scrollIntoViewIfNeeded();
  await page.waitForFunction(i=>{
   const image=document.querySelectorAll('#historical-gallery .historical-card img')[i];
   return !!image&&image.complete&&image.naturalWidth>0&&image.naturalHeight>0;
  },index,{timeout:5000});
 }
 pass('all nine historical pose traces decode as visible images');
 assert.equal(museumRequests.some(r=>/cross-engine-sim6|\.tape\.json|provenance-v1|ruleset\/archive/.test(r.url)),false,
  'historical source bytes must be bundled and verified, not fetched at runtime');
 pass('nine source-pinned SIM6 diagnostics remain distinct from current SIM9; no score rendering/conversion',
  {count:historical.length,fixtureIds:historical.map(x=>x.id),networkTapeFetches:0});
 const back=page.getByRole('link',{name:'Return to Bitstream Bluffs game'});
 assert.equal(await back.count(),1);pass('keyboard M opens compiled public Museum route');
 await page.evaluate(()=>{const revoke=URL.revokeObjectURL.bind(URL);window.__museumRevoked=[];
  URL.revokeObjectURL=(url)=>{window.__museumRevoked.push(url);return revoke(url);};});
 const requests=[];page.on('request',r=>{if(!r.url().startsWith('blob:'))requests.push({method:r.method(),url:r.url()});});
 const input=page.locator('#file-input');
 await input.setInputFiles(fixture('Recorded Glitch.json'));
 await page.waitForFunction(()=>document.querySelectorAll('#gallery .gallery-card').length===1,null,{timeout:8000});
 // The visitor fixture self-declares SIM 9: current only while SIM_REVISION is 9, historical after (SIM 10, v2.28.0).
 assert.match(await page.locator('#gallery .gallery-card').innerText(),SIM_REVISION===9?/current revision claim/i:/historical revision claim/i);
 assert.match(await page.locator('#gallery .gallery-card img').getAttribute('src'),/^blob:/);
 assert.equal(await page.locator('#gallery .gallery-card svg').count(),0);
 pass('local GhostTape renders static image-backed SVG');
 const oldSim6=await readFile(new URL('./conformance/fixtures/cross-engine-sim6/bsod-pursuit-catch.tape.json',import.meta.url));
 await input.setInputFiles(fixture('Old SIM6 claim.json',oldSim6));
 await page.waitForFunction(()=>document.querySelectorAll('#gallery .gallery-card').length===2,null,{timeout:8000});
 const oldLocal=page.locator('#gallery .gallery-card').nth(1);
 assert.match(await oldLocal.locator('.badge').innerText(),/LOCAL \/ UNVERIFIED.*historical revision claim/i);
 assert.equal(await oldLocal.getAttribute('data-provenance'),null);
 assert.equal(await page.locator('#historical-gallery .historical-card').count(),9,
  'an imported old-revision tape must never be promoted into the pinned archive');
 pass('old self-declared SIM6 import remains LOCAL / UNVERIFIED, not source-pinned');
 await input.setInputFiles(fixture('<script>alert(1)</script>.json'));
 await page.waitForFunction(()=>document.querySelectorAll('#gallery .gallery-card').length===3,null,{timeout:8000});
 assert.equal(await page.locator('#gallery .gallery-card script').count(),0);
 assert.equal(await page.locator('#gallery .gallery-card').nth(2).locator('h2').innerText(),'Untitled');
 pass('malicious filename inert');
 await page.locator('#clear-all').click();
 await page.waitForFunction(()=>document.querySelectorAll('#gallery .gallery-card').length===0,null,{timeout:8000});
 assert.equal(await page.locator('#historical-gallery .historical-card').count(),9,
  'clearing local imports must not clear the built-in historical archive');
 assert.equal(await page.evaluate(()=>window.__museumRevoked.length),3);
 await input.setInputFiles(fixture('invalid.json','{not-json'));
 await page.waitForFunction(()=>document.getElementById('status').textContent.includes('not valid JSON'),null,{timeout:8000});
 assert.equal(await page.locator('#gallery .gallery-card').count(),0);
 assert.deepEqual(requests,[],'selected files must generate zero HTTP requests');
 pass('clear revokes URLs, bad JSON rejected and zero file-upload requests');
 await back.click();
 await page.waitForURL('**/index.html',{timeout:12000});
 await page.waitForFunction(titleReady,null,{timeout:60000});
 pass('back to game returns to Title');
 await wakeTitle();
 const target=await page.evaluate(()=>{
  const m=window.__bbGame.scene.getScene('TitleScene').museumButton;
  const b=document.querySelector('canvas').getBoundingClientRect();
  return {x:b.x+(m.x+m.w/2)*b.width/480,y:b.y+(m.y+m.h/2)*b.height/270};
 });
 await page.mouse.click(target.x,target.y);
 await page.waitForURL('**/tools/museum-of-bad-physics.html',{timeout:12000});
 await page.waitForFunction(()=>document.querySelectorAll('#historical-gallery .historical-card').length===9,null,{timeout:15000});
 pass('pointer click on Museum chip opens public route and historical archive');
 assert.deepEqual(errors,[],'browser runtime errors');pass('compiled game acceptance',{pageErrors:0,offline,base});
 await context.close();
}finally{await browser?.close();await server?.httpServer?.close();}

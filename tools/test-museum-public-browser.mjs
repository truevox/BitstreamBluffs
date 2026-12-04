/** Real compiled-game Museum entry and local-only GhostTape browser acceptance. */
import assert from 'node:assert/strict';
import {Buffer} from 'node:buffer';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {preview} from 'vite';
import {enableDevMode} from './lib/dev-mode.mjs';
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
 enableDevMode(browser); // the Title MUSEUM chip is dev-mode gated
 const context=await browser.newContext({viewport:{width:960,height:540}});
 // Every tab: the Museum opens in a NEW tab (window.open), so errors and requests are watched context-wide.
 context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
 const museumRequests=[];
 context.on('request',r=>museumRequests.push({method:r.method(),url:r.url()}));
 let page=await context.newPage();
 // The Museum must open in its own tab and leave the game tab (and any run in it) on the Title.
 const openMuseumTab=async trigger=>{
  const game=page,gameUrl=game.url();
  const [tab]=await Promise.all([context.waitForEvent('page',{timeout:12000}),trigger()]);
  await tab.waitForURL('**/tools/museum-of-bad-physics.html',{timeout:12000});
  assert.equal(game.url(),gameUrl,'opening the Museum must not navigate the game tab');
  assert.equal(await game.evaluate(()=>window.__bbGame?.scene?.isActive('TitleScene')),true,'game tab stays on the Title');
  page=tab;
 };
 const boot=async()=>{
  await page.goto(origin+base+'index.html',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__bbGame?.scene?.isActive('TitleScene')&&
    window.__bbGame.scene.getScene('TitleScene').menu?.rows?.length>0,null,{timeout:60000});
 };
 await boot();
 const offline=process.env.MUSEUM_REQUIRE_OFFLINE==='1';
 if(offline){
  const scope=await page.evaluate(async()=>{const reg=await navigator.serviceWorker.ready;return reg.scope;});
  assert.equal(new URL(scope).pathname,base,'service worker scope matches game base');
  await page.reload({waitUntil:'domcontentloaded'});
  try{
   await page.waitForFunction(()=>window.__bbGame?.scene?.isActive('TitleScene')&&
     !!navigator.serviceWorker.controller,null,{timeout:30000});
  }catch(e){
   // Say which half never arrived (the game, the Title or the service worker) before failing.
   const state=await page.evaluate(()=>{try{const g=window.__bbGame,pre=g?.scene?.getScene?.('PreloadScene'),L=pre?.load;
     return {hook:!!g,active:g?.scene?.getScenes?.(true)?.map(s=>s.sys.settings.key)||null,
     controller:!!navigator.serviceWorker.controller,url:location.href,body:document.body?.innerText?.slice(0,300)||'',
     loader:L?{loading:L.isLoading?.(),state:L.state,toLoad:L.totalToLoad,done:L.totalComplete,failed:L.totalFailed,
       inflight:(L.inflight?.entries||[]).map(f=>f.src||f.url||f.key).slice(0,12),queued:L.list?.size}:null,
     services:!!g?.registry?.get?.('saveStore'),regKeys:Object.keys(g?.registry?.list||{}).slice(0,40),
     resources:performance.getEntriesByType('resource').filter(r=>!r.responseEnd).map(r=>r.name).slice(0,12)};}catch(err){return {inPageError:String(err)};}}).catch(x=>({evalError:String(x)}));
   console.error('MUSEUM_OFFLINE_RELOAD_STATE',JSON.stringify({state,errors}));
   throw e;
  }
  await context.setOffline(true);
  pass('offline service worker controls game before entering Museum',{base});
 }
 // #494: the Title chips are gone. BAD PHYSICS (the Museum) is a row of the MORE menu; M still opens it from the Title.
 // Walk MORE as a player does, check its rows do not overlap, then back out with Escape.
 const moreRows=await page.evaluate(async()=>{
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const t=window.__bbGame.scene.getScene('TitleScene');
  t.menu.setSelected(t.menu.items.findIndex(i=>i.label==='MORE'));t.menu.activate(t.menu.selected);
  await wait(500);
  const m=t.view?.menu;if(!m)return {error:'MORE opened no menu'};
  const rects=m.rows.map((r,i)=>{const z=r.zone,pt=z.getWorldTransformMatrix().transformPoint(0,0);
   return {label:m.items[i].label,sub:m.items[i].sub,x:pt.x,y:pt.y,w:z.width,h:z.height};});
  return {rects,nonoverlap:rects.every((a,i)=>rects.every((b,j)=>i===j||
     a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y))};
 });
 assert.equal(moreRows.error,undefined,moreRows.error);
 assert.ok(moreRows.rects.some(r=>r.label==='BAD PHYSICS'&&/MUSEUM/.test(r.sub)),'MORE lists BAD PHYSICS / MUSEUM');
 assert.equal(moreRows.nonoverlap,true,'MORE rows must not overlap');pass('MORE menu layout (BAD PHYSICS row)',moreRows);
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!window.__bbGame.scene.getScene('TitleScene').view,null,{timeout:8000});
 await openMuseumTab(()=>page.keyboard.press('m'));
 assert.match(await page.title(),/Museum of Bad Physics/);
 await page.waitForFunction(()=>document.querySelectorAll('#historical-gallery .historical-card').length===9||
  document.getElementById('historical-status').dataset.tone==='error',null,{timeout:15000});
 const archiveStatus=await page.locator('#historical-status').innerText();
 assert.equal(await page.locator('#historical-status').getAttribute('data-tone'),'ok',archiveStatus);
 assert.match(archiveStatus,/Current simulator SIM9/);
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
 assert.equal(await back.count(),1);pass('keyboard M opens compiled public Museum route in a new tab; the game tab stays put');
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
 await page.waitForFunction(()=>window.__bbGame?.scene?.isActive('TitleScene'),null,{timeout:60000});
 pass('back to game returns to Title');
 // Real pointer: open MORE, wait for its panel to settle, then click the BAD PHYSICS row's actual hit zone.
 await page.evaluate(async()=>{
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const t=window.__bbGame.scene.getScene('TitleScene');
  t.menu.setSelected(t.menu.items.findIndex(i=>i.label==='MORE'));t.menu.activate(t.menu.selected);
  await wait(500);
 });
 await page.waitForFunction(()=>{const p=window.__bbGame.scene.getScene('TitleScene').view?.panel;
  return !!p&&p.alpha>=0.999&&Math.abs(p.scaleX-1)<0.001&&Math.abs(p.scaleY-1)<0.001;},null,{timeout:15000});
 const target=await page.evaluate(()=>{
  const m=window.__bbGame.scene.getScene('TitleScene').view.menu;
  const z=m.rows[m.items.findIndex(i=>i.label==='BAD PHYSICS')].zone;
  const pt=z.getWorldTransformMatrix().transformPoint(z.width/2,z.height/2);
  const b=document.querySelector('canvas').getBoundingClientRect();
  return {x:b.x+pt.x*b.width/480,y:b.y+pt.y*b.height/270};
 });
 await openMuseumTab(()=>page.mouse.click(target.x,target.y));
 await page.waitForFunction(()=>document.querySelectorAll('#historical-gallery .historical-card').length===9,null,{timeout:15000});
 pass('pointer click on the MORE > BAD PHYSICS row opens public route and historical archive');
 assert.deepEqual(errors,[],'browser runtime errors');pass('compiled game acceptance',{pageErrors:0,offline,base});
 await context.close();
}finally{await browser?.close();await server?.httpServer?.close();}

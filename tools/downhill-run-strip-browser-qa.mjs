#!/usr/bin/env node
/** #79: test the ACTUAL deployed Vite dist, same-origin IDB, navigation and SVG. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
import { chromium } from 'playwright';
import { encodePad } from '../src/systems/ghost/GhostTape.js';
import { renderRunTraceArt } from '../src/systems/run-trace-art.js';
const root=resolve(import.meta.dirname,'../dist');
for(const path of ['index.html','tools/museum-of-bad-physics.html','tools/downhill-run-strip.html']){
 const file=resolve(root,path);
 assert((await stat(file)).isFile(),'Production Vite bundle missing '+path);
}
const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.svg':'image/svg+xml','.json':'application/json'};
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 const file=resolve(root,decodeURIComponent(path).slice(1));
 if(!file.startsWith(root+sep)){res.writeHead(403).end();return;}
 try{
  if(!(await stat(file)).isFile())throw new Error('not file');
  res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream',
   'Cache-Control':'no-store'}).end(await readFile(file));
 }catch{res.writeHead(404).end();}
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const origin=`http://127.0.0.1:${server.address().port}`;
let browser=null;
try{
 browser=await chromium.launch({headless:true,
  executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const context=await browser.newContext({acceptDownloads:true});
 const page=await context.newPage();
 const errors=[],outgoing=[];
 page.on('pageerror',err=>errors.push(err.stack||String(err)));
 page.on('request',req=>{
  if(!req.url().startsWith(origin)&&!req.url().startsWith('blob:'))outgoing.push(req.url());
 });
 await page.goto(`${origin}/tools/museum-of-bad-physics.html`,{waitUntil:'domcontentloaded'});
 await page.getByRole('link',{name:'Inspect local saved runs as a downhill run strip'}).click();
 assert(page.url().endsWith('/tools/downhill-run-strip.html'));
 assert.equal(await page.locator('#art-download').isDisabled(),true);
 const trace=Buffer.from(new Float32Array([
  100,320,0,200,340,0,300,400,0,400,390,0]).buffer).toString('base64');
 const tape={format:'bb-ghost-tape',version:1,simTickHz:120,
  trace,seed:'PRIVATE-COURSE-SEED-79',biomeMask:0,runId:'PRIVATE-RUN-ID-79',
  distanceM:13.2,score:999999,endedAt:1764504000000,endTick:17,
  inputs:[[4,encodePad({pressed:{hop:true}})[0],0],
   [5,encodePad({pressed:{airBrake:true}})[0],0],
   [4,encodePad({pressed:{parachute:true}})[0],0]],
 };
 await page.evaluate(async tape=>{
  const db=await new Promise((ok,no)=>{
   const req=indexedDB.open('bitstream-ghosts',1);
   req.onupgradeneeded=()=>{
    if(!req.result.objectStoreNames.contains('courses'))req.result.createObjectStore('courses',{keyPath:'key'});
    if(!req.result.objectStoreNames.contains('tapes'))req.result.createObjectStore('tapes',{keyPath:'runId'});
   };
   req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);
  });
  await new Promise((ok,no)=>{
   const tx=db.transaction(['courses','tapes'],'readwrite');
   tx.objectStore('courses').put({key:`${tape.seed}|00000000`,seed:tape.seed,biomeMask:0,
    latest:tape.runId,best:tape.runId,bestDistanceM:tape.distanceM,
    favorites:[null,null,null],lastPlayedAt:tape.endedAt});
   tx.objectStore('tapes').put(tape);
   tx.oncomplete=()=>ok();tx.onabort=()=>no(tx.error);tx.onerror=()=>no(tx.error);
  });
  db.close();
 },tape);
 await page.locator('#find-saved').click();
 await page.waitForFunction(()=>document.querySelector('#saved-run')?.options.length===1&&
  !document.querySelector('#saved-run').disabled,{timeout:15000});
 assert.equal(await page.locator('#saved-run option').textContent(),'Saved course 1 · BEST + LATEST');
 assert(!(await page.locator('body').innerText()).includes('PRIVATE-COURSE-SEED-79'));
 await page.locator('#open-saved').click();
 await page.waitForFunction(()=>document.querySelector('#inspector')?.hidden===false&&
  !!document.querySelector('#strip')?.getAttribute('src'),{timeout:15000});
 assert((await page.locator('#load-status').textContent()).includes('Saved browser run 4 recorded poses'));
 assert.equal(await page.locator('#art-download').isEnabled(),true);
 assert.equal(await page.locator('#run-art-frame').isVisible(),true);
 const expectedArt=renderRunTraceArt(new Float32Array([
  100,320,0,200,340,0,300,400,0,400,390,0]));
 const artEvent=page.waitForEvent('download');
 await page.locator('#art-download').click();
 const artFile=await artEvent;
 assert.equal(artFile.suggestedFilename(),'bitstream-bluffs-run-dna-v1.svg');
 const runDnaSvg=(await readFile(await artFile.path())).toString();
 assert.equal(runDnaSvg,expectedArt,'Export must be byte-for-byte the pure V1 recorded-pose renderer');
 assert(runDnaSvg.includes('RUN DNA')&&runDnaSvg.includes('LOCAL / UNVERIFIED'));
 assert(!/PRIVATE-|999999|<script|<a |href=|foreignObject|onload=/.test(runDnaSvg),
  'Private tape metadata or active markup leaked into Run DNA SVG');
 const cues=await page.locator('#cues button').allTextContents();
 assert.deepEqual(cues,[
  'HOP INPUT · tick 4','AIRBRAKE INPUT · tick 9',
  'PARACHUTE INPUT · tick 13','TAPE END (REPORTED) · tick 17']);
 await page.locator('#cues button').nth(1).click();
 assert((await page.locator('#pose').textContent()).includes('Sample 2'));
 const downloaded=page.waitForEvent('download');
 await page.locator('#download').click();
 const download=await downloaded;
 assert.equal(download.suggestedFilename(),'downhill-run-strip.svg');
 const svg=(await readFile(await download.path())).toString();
 assert(svg.includes('<svg ')&&svg.includes('HOP INPUT at tick 4')&&
  svg.includes('AIRBRAKE INPUT at tick 9')&&svg.includes('LOCAL / UNVERIFIED'));
 assert(!/PRIVATE-|999999|<script|<a |href=|foreignObject|onload=/.test(svg),
  'Private tape metadata or unsafe arbitrary markup leaked into static SVG');
 const manual={...tape,runId:'private-upload',inputs:[],trace};
 await page.locator('#tape').setInputFiles({name:'local-tape.json',
  mimeType:'application/json',buffer:Buffer.from(JSON.stringify(manual))});
 await page.waitForFunction(()=>document.querySelector('#load-status')?.textContent.startsWith('Opened 4 recorded poses'),
  {timeout:15000});
 assert.equal(await page.locator('#inspector').isVisible(),true);
 assert.equal(await page.locator('#art-download').isEnabled(),true);
 // A different locally supplied source with the same decoded poses must
 // export IDENTICAL artwork, never the source run ID or other file metadata.
 const localArtEvent=page.waitForEvent('download');
 await page.locator('#art-download').click();
 const localArt=await localArtEvent;
 assert.equal((await readFile(await localArt.path())).toString(),runDnaSvg);
 // Malformed replacement must clear the displayed artwork and disable export.
 await page.locator('#tape').setInputFiles({name:'invalid-tape.json',
  mimeType:'application/json',buffer:Buffer.from('{broken-json')});
 await page.waitForFunction(()=>document.querySelector('#inspector')?.hidden===true &&
  document.querySelector('#art-download')?.disabled===true,{timeout:15000});
 assert.equal(await page.locator('#art-download').isDisabled(),true);
 const unchanged=await page.evaluate(async runId=>{
  const db=await new Promise((ok,no)=>{
   const req=indexedDB.open('bitstream-ghosts',1);
   req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error);
  });
  const stored=await new Promise((ok,no)=>{
   const tx=db.transaction(['courses','tapes'],'readonly');
   const tapes=tx.objectStore('tapes').get(runId);
   const courses=tx.objectStore('courses').getAll();
   const output={};
   tapes.onsuccess=()=>{output.tape=tapes.result;};
   courses.onsuccess=()=>{output.courses=courses.result;};
   tx.oncomplete=()=>ok(output);tx.onerror=()=>no(tx.error);
  });
  db.close();
  return stored;
 },tape.runId);
 assert.deepEqual(unchanged.tape,tape,'Inspecting a saved tape must not mutate it');
 assert.equal(unchanged.courses.length,1);
 assert.equal(unchanged.courses[0].latest,tape.runId);
 assert.equal(unchanged.courses[0].best,tape.runId);
 assert.deepEqual(unchanged.courses[0].favorites,[null,null,null]);
 assert.deepEqual(errors,[]);
 assert.deepEqual(outgoing,[],'Standalone strip must not upload or phone home');
 console.log('RUN_STRIP_BUILT_BROWSER_SAVED_RUN_ZOOM_STATIC_SVG_AND_FILE_FALLBACK_PASS',
  JSON.stringify({savedCues:cues.length,exportBytes:Buffer.byteLength(svg),
   runDnaExportBytes:Buffer.byteLength(runDnaSvg),sameArtAcrossSavedAndLocal:true,
   staleArtworkDisabled:true,pageErrors:0,outgoingRequests:0,originalLibraryUntouched:true}));
}finally{
 await browser?.close().catch(()=>{});
 await new Promise(ok=>server.close(ok));
}

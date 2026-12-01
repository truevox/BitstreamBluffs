#!/usr/bin/env node
/** #134 actual production SimWorld facade driving real Matter inside module Worker;
 * never a productized AI trainer or source-pinned Phase-0 replacement.
 */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {build} from 'vite';
import {chromium} from 'playwright';
import {PHYSICS_QA_CASES} from './qa-real-physics-policy.mjs';
const root=resolve(import.meta.dirname,'../..'),dist=await mkdtemp(join(tmpdir(),'bsb134-simworld-'));
let server,browser;
try{
 await build({configFile:false,root,publicDir:false,
  resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
  build:{outDir:dist,emptyOutDir:true,rollupOptions:{input:{qa:resolve(root,'tools/lab/qa-simworld.html')}}}});
 server=createServer(async(req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,'http://local.invalid').pathname),rel=pathname.slice(1);
  const file=resolve(dist,rel);
  if(!rel||!file.startsWith(dist+sep)){res.writeHead(403).end();return;}
  try{if(!(await stat(file)).isFile())throw Error('missing');
   res.writeHead(200,{'Content-Type':extname(file)==='.js'?'text/javascript':'text/html',
    'Cache-Control':'no-store'}).end(await readFile(file));}
  catch{res.writeHead(404).end();}
 });
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||'/usr/bin/chromium',headless:true,
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.stack||e.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/tools/lab/qa-simworld.html`);
 await page.waitForFunction(()=>!!window.__simWorldQa,{timeout:15000});
 const cases=[...PHYSICS_QA_CASES,{seed:'SIMWORLD-ALL-BIOME',biomeMask:2047,policy:'neutral',ticks:600}];
 const reports=await page.evaluate(async cases=>{
  const qa=window.__simWorldQa;
  const out=[];
  for(const [i,spec] of cases.entries()){
   const main=qa.run(spec),legacy=qa.legacy(spec),worker=qa.spawn();
   const response=await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('Worker timeout')),20000);
    worker.onmessage=e=>{clearTimeout(timeout);resolve(e.data)};
    worker.onerror=e=>{clearTimeout(timeout);reject(Error('Worker error '+e.message))};
    worker.postMessage({kind:'simworld-qa',id:i,spec});
   }).finally(()=>worker.terminate());
   out.push({spec,main,legacy,response});
  }
  const worker=qa.spawn();
  const negative=await new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>reject(Error('negative timeout')),20000);
   worker.onmessage=e=>{clearTimeout(timeout);resolve(e.data)};
   worker.onerror=e=>{clearTimeout(timeout);reject(Error('negative worker error'))};
   worker.postMessage({kind:'simworld-qa',id:77,spec:{seed:'bad',ticks:1201}});
  }).finally(()=>worker.terminate());
  const settings={campaignSeed:'P0-134-REAL-SIMWORLD-BATCH',count:4,
   requestedSlots:2,authorizedSlots:2,activeWorkers:0,rideActive:false,
   visibility:'visible',hardwareConcurrency:8,deviceMemoryGiB:8,timeoutMs:20000};
  const single=await qa.batch({...settings,requestedSlots:1,authorizedSlots:1});
  const parallel=await qa.batch(settings);
  const denied=await qa.batch({...settings,rideActive:true});
  return {out,negative,single,parallel,denied};
 },cases);
 for(const row of reports.out){
  assert.equal(row.response.kind,'simworld-qa-result',row.response.error);
  assert.deepEqual(row.response.result,row.main,'main/real Worker SimWorld parity');
  for(const key of ['seed','biomeMask','policy','tick','crashed','score','distance','recorderFingerprints','recorderFailures'])
   assert.deepEqual(row.main[key],row.legacy[key],`SimWorld vs historical authoritative QA ${key}: ${row.spec.seed}`);
  assert.deepEqual(row.main.checkpoints.map(x=>[x.tick,x.combined]),
   row.legacy.checkpoints.map(x=>[x.tick,x.combined]),'canonical 120Hz fingerprint checkpoints');
  assert(row.main.tick>0&&row.main.tick<=row.spec.ticks,'real physics progress bounded');
  console.log('REAL_SIMWORLD_WORKER',row.spec.seed,row.main.tick,row.main.crashed,
   row.main.checkpoints.length);
 }
 assert.equal(reports.negative.kind,'simworld-qa-error');
 assert.equal(reports.negative.id,77);
 assert.match(reports.negative.error,/Invalid SimWorld real QA spec/);
 assert.equal(reports.single.ok,true,'SimWorld native scheduler one lane');
 assert.equal(reports.parallel.ok,true,'SimWorld native scheduler two diagnostic lanes');
 assert.deepEqual(reports.single.results,reports.parallel.results,'indexed deterministic SimWorld results');
 for(const result of reports.parallel.results)assert(result.tick>0&&result.checkpoints.length>0);
 assert.equal(reports.denied.ok,false,'foreground Ride must prevent Worker starts');
 assert.equal(reports.denied.code,'admission-held');
 assert.deepEqual(errors,[],'no JS page errors');
 console.log('PASS: native real RunScene/Matter SimWorld main/Worker 4 cases + fail-closed oversized request');
}finally{await browser?.close();await new Promise(ok=>server?.close(ok)||ok());await rm(dist,{force:true,recursive:true});}

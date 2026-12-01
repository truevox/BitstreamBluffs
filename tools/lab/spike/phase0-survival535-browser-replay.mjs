#!/usr/bin/env node
/** Genuine second Chromium physical run verification for archived #535 paths.
 * Static report hashes are not proof that a plausible xhash happened in the
 * actual Matter engine; only independent simulation can witness that claim.
 */
import assert from 'node:assert/strict';
import {readFile,mkdtemp,stat,rm} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createServer} from 'node:http';
import {resolve,sep,extname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {build} from 'vite';
import {chromium} from 'playwright';
const root=resolve(import.meta.dirname,'../../..');
const report=JSON.parse(gunzipSync(readFileSync(resolve(root,'docs/lab/evidence/phase0-survival535-20261129.json.gz'))).toString('utf8'));
assert.equal(report.kind,'PHASE0_535_UNAPPROVED_CRASH_AWARE_REAL_MATTER_AB');
const p=(start,arm,gen,c,i)=>{
 const g=report.starts[start].arms[arm].generations[gen];
 return {seed:g.seeds[i],weights:g.candidates[c].weights,
  record:g.candidates[c].runs[i],group:`train-${start}-${arm}-${gen}-${c}-${i}`};
};
const h=(start,arm,policy,i)=>{
 const s=report.starts[start];
 if(arm==='reference')return {seed:s.reference[i].seed,weights:null,
  record:s.reference[i],group:`blind-reference-${start}-${i}`};
 const branch=s.arms[arm],isFirst=policy==='first';
 return {seed:s.reference[i].seed,
  weights:isFirst?branch.frozenGen1:branch.frozenFinal,
  record:isFirst?branch.blindGen1[i]:branch.blindFinal[i],
  group:`blind-${start}-${arm}-${policy}-${i}`};
};
const samples=[p(0,'stock',0,0,0),p(0,'survival',0,0,0),
 p(12,'stock',1,2,3),p(29,'survival',1,5,2),
 h(0,'reference',null,0),h(0,'stock','final',0),
 h(0,'survival','final',0),h(29,'survival','first',3)];
let server=null,browser=null;
const temp=await mkdtemp(join(tmpdir(),'bsb535-causal-replay-'));
try{
 await build({configFile:false,root,publicDir:false,
  resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
  build:{outDir:temp,emptyOutDir:true,rollupOptions:{input:{qa:resolve(root,'tools/lab/spike/linear27.html')}}}});
 server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/favicon.ico'){res.writeHead(204).end();return;}
  const file=resolve(temp,decodeURIComponent(path).slice(1));
  if(!file.startsWith(temp+sep)){res.writeHead(403).end();return;}
  try{if(!(await stat(file)).isFile())throw Error('Not file');
   res.writeHead(200,{'Content-Type':extname(file)==='.js'?'text/javascript':'text/html',
    'Cache-Control':'no-store'}).end(await readFile(file));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 browser=await chromium.launch({headless:true,
  executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({serviceWorkers:'block'}),errors=[];
 page.on('pageerror',err=>errors.push(err.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/tools/lab/spike/linear27.html`);
 await page.waitForFunction(()=>typeof window.__labPhase0==='function'&&
  typeof window.__labBaseline==='function',null,{timeout:45000});
 for(const s of samples){
  const got=await page.evaluate(({seed,weights})=>weights===null?
   window.__labBaseline(seed,1200):window.__labPhase0(seed,weights,1200),
   {seed:s.seed,weights:s.weights});
  for(const [k,actual] of [['seed',got.seed],['tick',got.tick],
   ['distance',got.distance],['score',got.score],['crashed',got.crashed],
   ['witness',got.checkpoints.at(-1)?.combined??null]])
   assert.equal(s.record[k],actual,`Actual independently rerun Matter ${k} diverged from ${s.group}`);
  assert.equal(got.recorderFailures,0,'No new recorded player run');
 }
 assert.deepEqual(errors,[]);
 console.log('SURVIVAL535_INDEPENDENT_REAL_CHROMIUM_CAUSAL_REPLAY_PASS',JSON.stringify({
  sampledEpisodes:samples.length,groups:samples.map(s=>s.group),
  source:report.source,noPlayerRewards:true,browserErrors:errors}));
}finally{
 await browser?.close().catch(()=>{});
 if(server)await new Promise(ok=>server.close(ok));
 await rm(temp,{recursive:true,force:true});
}

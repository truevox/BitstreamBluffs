#!/usr/bin/env node
/** Independent second real Chromium RunScene/Matter reproduction of candidate pilots. */
import assert from 'node:assert/strict';
import {readFile,mkdtemp,stat,rm} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createServer} from 'node:http';
import {resolve,sep,extname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {build} from 'vite';
import {chromium} from 'playwright';
import {auditReach565} from './phase0-reach565-v2-audit.mjs';
import {weightsAt} from './phase0-horizon554-core.mjs';
const root=resolve(import.meta.dirname,'../../..');
const report=JSON.parse(gunzipSync(await readFile(join(root,
 'docs/lab/evidence/phase0-reach565-v2-20261130.json.gz'))));
const meta=JSON.parse(await readFile(join(root,
 'docs/lab/evidence/phase0-reach565-v2-20261130.provenance.json'),'utf8'));
// Archive was captured by its original source commit. Verify that provenance
// first, THEN independently execute all 36 trajectories on current real Matter.
const source=auditReach565(report,meta,{sourceMode:'pinned-commit'});
assert.equal(source.ok,true,source.failures?.join(';'));
assert.equal(source.episodes,36);
const archive=JSON.parse(gunzipSync(await readFile(join(root,
 'docs/lab/evidence/phase0-risk543-20261129.json.gz'))));
const cases=Array.from({length:report.results.length},(_,i)=>i);
let server=null,browser=null;
const temp=await mkdtemp(join(tmpdir(),'bsb565-v2-causal-replay-'));
try{
 await build({configFile:false,root,publicDir:false,
  resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,
   'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
  build:{outDir:temp,emptyOutDir:true,rollupOptions:{input:{qa:resolve(root,
   'tools/lab/spike/phase0-reach565-v2.html')}}}});
 server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/favicon.ico'){res.writeHead(204).end();return;}
  const file=resolve(temp,decodeURIComponent(path).slice(1));
  if(!file.startsWith(temp+sep)){res.writeHead(403).end();return;}
  try{if(!(await stat(file)).isFile())throw Error('not file');
   res.writeHead(200,{'Content-Type':extname(file)==='.js'?'text/javascript':'text/html',
    'Cache-Control':'no-store'}).end(await readFile(file));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 browser=await chromium.launch({headless:true,
  executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({serviceWorkers:'block'}),errors=[];
 page.on('pageerror',e=>errors.push(e.stack||e.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/tools/lab/spike/phase0-reach565-v2.html`,
  {waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof window.__reach565V2==='function',null,{timeout:45000});
 for(const idx of cases){
  const r=report.results[idx];
  const weights=weightsAt(archive,r.start,'risk');
  const actual=await page.evaluate(args=>window.__reach565V2(args),
   {seed:r.seed,weights,pair:report.plan.trainPairs.find(p=>p.start===r.start&&p.course===r.course),armId:r.arm,ticks:7200});
  const expected={...r};delete expected.start;delete expected.course;delete expected.arm;
  assert.deepEqual(actual,expected,'Real physical #565 action candidate replay differs '+idx);
 }
 assert.deepEqual(errors,[]);
 console.log('REACH565_V2_INDEPENDENT_ALL_36_REAL_CHROMIUM_AND_CAUSAL_REPLAYS_PASS',
  JSON.stringify({source:source.source,episodes:cases.length,errors,firstTouchdowns:report.results.filter(r=>r.clearTick!==null).length}));
}finally{
 await browser?.close().catch(()=>{});
 if(server)await new Promise(ok=>server.close(ok));
 await rm(temp,{recursive:true,force:true});
}

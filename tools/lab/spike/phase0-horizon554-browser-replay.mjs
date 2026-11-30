#!/usr/bin/env node
/** Independent real Chromium/RunScene/Matter replay of #554 archived physical episodes. */
import assert from 'node:assert/strict';
import {readFile,mkdtemp,stat,rm} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createServer} from 'node:http';
import {resolve,sep,extname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {build} from 'vite';
import {chromium} from 'playwright';
import {auditHorizon554} from './phase0-horizon554-audit.mjs';
const root=resolve(import.meta.dirname,'../../..');
const file=resolve(root,'docs/lab/evidence/phase0-horizon554-20261129.json.gz');
const archive=JSON.parse(gunzipSync(await readFile(file)).toString());
const audited=auditHorizon554(archive);
const pick=(start,horizon,arm,course)=>{
 const s=archive.starts[start];
 return {seed:s.horizons[String(horizon)][arm].runs[course].seed,
  weights:arm==='reference'?null:archive.frozen[start][arm],
  ticks:horizon,expected:s.horizons[String(horizon)][arm].runs[course],
  label:`start-${start}-ticks-${horizon}-arm-${arm}-course-${course}`};
};
const samples=[pick(0,2400,'reference',0),pick(0,7200,'reference',0),
 pick(0,2400,'stock',0),pick(0,7200,'stock',0),pick(0,7200,'risk',0),
 pick(12,7200,'stock',3),pick(12,2400,'risk',3),
 pick(29,2400,'reference',3),pick(29,7200,'risk',3)];
let server=null,browser=null;
const temp=await mkdtemp(join(tmpdir(),'bsb554-physical-causal-replay-'));
try{
 await build({configFile:false,root,publicDir:false,
  resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
  build:{outDir:temp,emptyOutDir:true,rollupOptions:{
   input:{qa:resolve(root,'tools/lab/spike/linear27.html')}}}});
 server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/favicon.ico'){res.writeHead(204).end();return;}
  const target=resolve(temp,decodeURIComponent(path).slice(1));
  if(!target.startsWith(temp+sep)){res.writeHead(403).end();return;}
  try{if(!(await stat(target)).isFile())throw Error('not file');
   res.writeHead(200,{'Content-Type':extname(target)==='.js'?'text/javascript':'text/html',
    'Cache-Control':'no-store'}).end(await readFile(target));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 browser=await chromium.launch({headless:true,
  executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({serviceWorkers:'block'}),errors=[];
 page.on('pageerror',err=>errors.push(err.stack||err.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/tools/lab/spike/linear27.html`,
  {waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof window.__labPhase0==='function'&&
  typeof window.__labBaseline==='function',null,{timeout:45000});
 for(const s of samples){
  const got=await page.evaluate(({seed,weights,ticks})=>weights===null?
   window.__labBaseline(seed,ticks):window.__labPhase0(seed,weights,ticks),
   {seed:s.seed,weights:s.weights,ticks:s.ticks});
  const projected={seed:got.seed,tick:got.tick,crashed:got.crashed,
   distance:got.distance,score:got.score,
   witness:got.checkpoints.at(-1)?.combined??null,
   witness2400:got.checkpoints.find(x=>x.tick===2400)?.combined??null};
  assert.deepEqual(projected,s.expected,'Real physical replay diverged: '+s.label);
  assert.equal(got.recorderFailures,0,'No player reward or saved ghost credit');
 }
 assert.deepEqual(errors,[]);
 console.log('HORIZON554_INDEPENDENT_REAL_CHROMIUM_CAUSAL_REPLAY_PASS',
  JSON.stringify({source:audited.source,sampledEpisodes:samples.length,
   labels:samples.map(s=>s.label),errors}));
}finally{
 await browser?.close().catch(()=>{});
 if(server)await new Promise(ok=>server.close(ok));
 await rm(temp,{recursive:true,force:true});
}

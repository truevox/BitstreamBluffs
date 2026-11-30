#!/usr/bin/env node
/** Independent real-Chromium observational replay of original #556 source receipt. */
import assert from 'node:assert/strict';
import {readFile,mkdtemp,stat,rm} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createServer} from 'node:http';
import {resolve,sep,extname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {build} from 'vite';
import {chromium} from 'playwright';
import {auditCrash556} from './phase0-crash556-audit.mjs';
import {weightsAt} from './phase0-horizon554-core.mjs';
const root=resolve(import.meta.dirname,'../../..');
const archive=JSON.parse(gunzipSync(await readFile(join(root,
 'docs/lab/evidence/phase0-crash556-20261130.json.gz'))));
const check=auditCrash556(archive),rows=archive.results;
const trained=JSON.parse(gunzipSync(await readFile(join(root,
 'docs/lab/evidence/phase0-risk543-20261129.json.gz'))));
const cases=[[0,0,'reference'],[0,1,'stock'],[0,2,'risk'],
 [5,0,'risk'],[7,2,'reference'],[12,3,'stock'],
 [18,1,'risk'],[24,0,'stock'],[29,3,'risk']];
let server=null,browser=null;
const temp=await mkdtemp(join(tmpdir(),'bsb556-causal-replay-'));
try{
 await build({configFile:false,root,publicDir:false,
  resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,
   'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
  build:{outDir:temp,emptyOutDir:true,rollupOptions:{input:{qa:resolve(root,
   'tools/lab/spike/phase0-crash556.html')}}}});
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
 page.on('pageerror',err=>errors.push(err.stack||err.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/tools/lab/spike/phase0-crash556.html`,
  {waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof window.__labHazard556==='function',null,{timeout:45000});
 for(const [start,course,arm] of cases){
  const original=rows[start*12+course*3+['reference','stock','risk'].indexOf(arm)];
  const weights=arm==='reference'?null:weightsAt(trained,start,arm);
  const fresh=await page.evaluate(({seed,weights})=>window.__labHazard556(seed,weights,7200),
   {seed:original.physics.seed,weights});
  assert.deepEqual(fresh,{physics:original.physics,crash:original.crash,
   diagnostic:original.diagnostic},
   'Independent REAL Matter cause/action/sensor replay diverged '+start+'/'+course+'/'+arm);
 }
 assert.deepEqual(errors,[]);
 console.log('CRASH556_INDEPENDENT_REAL_CHROMIUM_CAUSAL_DIAGNOSTIC_PASS',
  JSON.stringify({source:check.source,episodes:cases.length,errors}));
}finally{
 await browser?.close().catch(()=>{});
 if(server)await new Promise(ok=>server.close(ok));
 await rm(temp,{recursive:true,force:true});
}

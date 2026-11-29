#!/usr/bin/env node
/** CI/QA-only independent real Chromium spot-replay of preregistered fresh-
 * course results. Tests actual Matter runs against archived numeric/causal
 * evidence; does not retrain, select or alter frozen weights.
 */
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import prior from '../../../docs/lab/evidence/phase0-linear27-sim9-20261129.json' with {type:'json'};
import evidence from './evidence/phase0-fresh-generalization-result-20261129.json' with {type:'json'};
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const freePort=()=>new Promise((res,rej)=>{const s=createServer();s.once('error',rej);
 s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>res(p));});});
let server=null,browser=null;
try{
 const port=await freePort();
 server=spawn(join(root,'node_modules/.bin/vite'),['--port',String(port),'--strictPort','--host','127.0.0.1'],
  {cwd:root,stdio:['ignore','pipe','pipe'],env:{...process.env,BROWSER:'none'}});
 const url=`http://127.0.0.1:${port}/tools/lab/spike/linear27.html`;
 let up=false;
 for(let n=0;n<300;n++){
  try{if((await fetch(url)).ok){up=true;break;}}catch{}
  if(server.exitCode!==null)break;
  await new Promise(ok=>setTimeout(ok,100));
 }
 assert.equal(up,true,'Real Vite page did not start');
 browser=await chromium.launch({headless:true,
  executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({serviceWorkers:'block'}),errors=[];
 page.on('pageerror',e=>errors.push(e.stack||e.message));
 await page.goto(url,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof window.__labPhase0==='function'&&typeof window.__labBaseline==='function',
  null,{timeout:45000});
 let episodes=0;
 for(const horizon of evidence.horizons){
  for(const pair of horizon.pairs.slice(0,2)){
   for(const role of ['base','champion']){
    const got=await page.evaluate(({seed,ticks,role,weights})=>role==='base'?
     window.__labBaseline(seed,ticks):window.__labPhase0(seed,weights,ticks),
     {seed:pair.seed,ticks:horizon.ticks,role,weights:prior.frozenChampion});
    const old=pair[role];
    assert.equal(got.seed,pair.seed);
    assert.equal(got.tick,old.tick);
    assert.equal(got.crashed,old.crashed);
    assert.equal(got.distance,old.distance,'Actual Matter distance changed');
    assert.equal(got.score,old.score);
    assert.equal(got.checkpoints.at(-1)?.combined??null,old.witness,
     'Actual authoritative simulation witness changed');
    assert.equal(got.recorderFailures,0);
    episodes++;
   }
  }
 }
 assert.equal(episodes,8);
 assert.deepEqual(errors,[]);
 console.log('FRESH_HOLDOUT_REAL_CHROMIUM_CAUSAL_SPOT_REPLAY_PASS',JSON.stringify({
  frozenOriginalSourceCommit:prior.sourceCommit,prereg:evidence.preregSha256,
  episodes,firstTwoSeeds:evidence.heldoutSeedLabels.slice(0,2),
  durations:evidence.horizons.map(x=>x.ticks),noRewardChannel:true}));
}finally{await browser?.close().catch(()=>{});server?.kill('SIGTERM');}

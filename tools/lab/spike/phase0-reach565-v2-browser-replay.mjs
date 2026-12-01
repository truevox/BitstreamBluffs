#!/usr/bin/env node
/** Independent real Chromium RunScene/Matter validation of the frozen SIM9 candidate
 * study. After an intentional prelaunch SIM change, the 36 historical receipts
 * remain immutable and source-verified; evaluate current rules independently
 * twice instead of comparing current behavior to old-physics fingerprints.
 * No training, reward, game write or historical receipt mutation.
 */
import assert from 'node:assert/strict';
import {readFile,mkdtemp,stat,rm} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createServer} from 'node:http';
import {resolve,sep,extname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {build} from 'vite';
import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
import {SIM_REVISION} from '../../../src/systems/replay/ruleset.js';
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
assert.ok(Number.isSafeInteger(SIM_REVISION)&&SIM_REVISION>=meta.simRevision,
 'Current game revision must never predate historical source-pinned study');
const currentRulesDiffer=SIM_REVISION!==meta.simRevision;
let historicDifferences=0;
const currentDigest=createHash('sha256');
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
  if(!currentRulesDiffer) {
   assert.deepEqual(actual,expected,'Original SIM9 physical #565 replay differs '+idx);
  }else {
   // An old pilot isn't a current-build physics golden; replay each exact
   // input twice from fresh native RunScene/Matter initialization. Nothing
   // from the frozen source receipt is rewritten or claimed as new training.
   const duplicate=await page.evaluate(args=>window.__reach565V2(args),
    {seed:r.seed,weights,pair:report.plan.trainPairs.find(p=>p.start===r.start&&p.course===r.course),armId:r.arm,ticks:7200});
   assert.deepEqual(actual,duplicate,'SIM'+SIM_REVISION+' replay not deterministic at original course '+idx);
   assert.ok(Number.isSafeInteger(actual.tick)&&actual.tick>0&&actual.tick<=7200,
    'Current native physics must make bounded progress');
   assert.ok(Array.isArray(actual.checkpoints)&&actual.checkpoints.length>0,
    'Current episode must have actual causal checkpoints');
   assert.ok(Array.isArray(actual.events)&&Array.isArray(actual.observations)&&
    actual.seen&&Number.isSafeInteger(actual.seen.forcedHops)&&
    actual.seen.forcedHops>=0&&actual.seen.forcedHops<=1,
    'Current training-only legal pad limits remain enforced');
   if(JSON.stringify(actual)!==JSON.stringify(expected))historicDifferences++;
  }
  currentDigest.update(JSON.stringify(actual)+'\n');
 }
 assert.deepEqual(errors,[]);
 if(currentRulesDiffer)assert.ok(historicDifferences>0,
  'New SIM revision unexpectedly recaptured every old exact source witness');
 console.log('REACH565_V2_HISTORICAL_SOURCE_AND_CURRENT_INDEPENDENT_MATTER_REPLAYS_PASS',
  JSON.stringify({historicalSource:source.source,historicalSimRevision:meta.simRevision,
   currentSimRevision:SIM_REVISION,episodes:cases.length,errors,
   historicDifferences,deterministicCurrentDigest:currentDigest.digest('hex'),
   historicalFirstTouchdowns:report.results.filter(r=>r.clearTick!==null).length,
   caveat:'SIM9 historical evidence is immutable; SIM11 current-source replays are diagnostic, not model training or new safe-touchdown proof'}));
}finally{
 await browser?.close().catch(()=>{});
 if(server)await new Promise(ok=>server.close(ok));
 await rm(temp,{recursive:true,force:true});
}

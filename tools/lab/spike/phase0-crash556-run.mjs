#!/usr/bin/env node
/** Replays EXACT previously exposed #554 60-second runs, adding READ-ONLY
 * RunScene crash-cause/observation telemetry. No reoptimization, no fresh blind.
 */
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdtemp,stat,rm} from 'node:fs/promises';
import {gunzipSync,gzipSync} from 'node:zlib';
import {join,resolve,sep,extname} from 'node:path';
import {tmpdir} from 'node:os';
import {build} from 'vite';
import {chromium} from 'playwright';
import {SIM_REVISION} from '../../../src/systems/replay/ruleset.js';
import {weightsAt} from './phase0-horizon554-core.mjs';
import {PLAN,summarize} from './phase0-crash556-core.mjs';
const root=resolve(import.meta.dirname,'../../..');
export const sourceFiles=['tools/lab/spike/phase0-crash556-plan.json',
 'tools/lab/spike/phase0-crash556-client.mjs',
 'tools/lab/spike/phase0-crash556-core.mjs',
 'tools/lab/spike/phase0-crash556-run.mjs',
 'tools/lab/spike/linear27-controller.mjs',
 'tools/lab/spike/phase0-horizon554-core.mjs',
 'tools/lab/qa-real-physics-runner.mjs',
 'tools/lab/qa-real-physics-policy.mjs',
 'tools/lab/qa-real-physics-clock.mjs',
 'src/scenes/RunScene.js','src/entities/Hazard.js',
 'src/systems/replay/ruleset.js'];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const args=process.argv.slice(2),smoke=args.length===1&&args[0]==='--smoke';
if(!smoke&&(args.length!==2||args[0]!=='--out'||
 !/^\/tmp\/[a-zA-Z0-9._-]+\.json(?:\.gz)?$/.test(args[1])))
 throw Error('CRASH556_ARG_UNRECOGNIZED');
const outfile=smoke?null:args[1];
const source=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
if(execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim())
 throw Error('CRASH556_SOURCE_MUST_BE_COMMITTED_AND_CLEAN');
if(SIM_REVISION!==PLAN.simRevision)throw Error('CRASH556_SIM_REVISION_CHANGED');
async function archived(file,expected){
 const bytes=await readFile(join(root,file));
 const sha=createHash('sha256').update(bytes).digest('hex');
 if(sha!==expected)throw Error('CRASH556_ARCHIVE_SHA_CHANGED: '+file);
 return JSON.parse(gunzipSync(bytes).toString());
}
const parent=await archived(PLAN.original554Receipt,PLAN.original554ReceiptSha256),
 train=await archived(PLAN.original543Receipt,PLAN.original543ReceiptSha256);
if(parent.source!==PLAN.original554FrozenSource||parent.episodes!==720||
 !parent.sourceClean||parent.frozen.length!==30||train.source!==PLAN.original543TrainSource)
 throw Error('CRASH556_PARENT_SOURCE_OR_EVIDENCE_WRONG');
const digest=createHash('sha256');
for(const file of sourceFiles){digest.update(file+'\n');digest.update(await readFile(join(root,file)));}
const sourceSha256=digest.digest('hex');
const temp=await mkdtemp(join(tmpdir(),'bsb556-crash-cause-'));
const errors=[];let browser=null,server=null,episodes=0,actualTicks=0;
const begun=performance.now();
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
  try{if(!(await stat(file)).isFile())throw Error('missing file');
   res.writeHead(200,{'Content-Type':extname(file)==='.js'?'text/javascript':'text/html',
    'Cache-Control':'no-store'}).end(await readFile(file));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 browser=await chromium.launch({headless:true,
  executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const page=await browser.newPage({serviceWorkers:'block'});
 page.on('pageerror',err=>errors.push(err.stack||err.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/tools/lab/spike/phase0-crash556.html`,
  {waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof window.__labHazard556==='function',null,{timeout:45000});
 const starts=smoke?1:PLAN.populations,results=[];
 for(let i=0;i<starts;i++){
  const count=smoke?1:PLAN.coursesPerPopulation;
  for(let j=0;j<count;j++)for(const arm of PLAN.arms){
   const expected=parent.starts[i].horizons['7200'][arm].runs[j],
    weights=arm==='reference'?null:weightsAt(train,i,arm);
   if(!same(weights,arm==='reference'?null:parent.frozen[i][arm]))
    throw Error('CRASH556_FROZEN_WEIGHTS_CHANGED');
   const trace=await page.evaluate(({seed,weights})=>window.__labHazard556(seed,weights,7200),
    {seed:expected.seed,weights});
   const e=expected,g=trace.physics;
   if(e.seed!==g.seed||e.tick!==g.tick||e.crashed!==g.crashed||
    e.distance!==g.distance||e.score!==g.score||e.witness!==g.witness||
    g.recorderFailures!==0)throw Error('CRASH556_LOGGING_INTERFERED_WITH_REAL_PHYSICS '+JSON.stringify({i,j,arm,expected:e,actual:g}));
   episodes++;actualTicks+=trace.physics.tick;
   results.push({start:i,course:j,arm,...trace});
  }
  if(!smoke)console.error('CRASH556_REPLAY_START',JSON.stringify({start:i+1,
   of:PLAN.populations,episodes,actualTicks}));
 }
 if(errors.length)throw Error('CRASH556_CHROMIUM_ERRORS '+errors.join('|'));
 if(smoke){
  console.log('CRASH556_OLD_COURSE_REAL_MATTER_SMOKE',JSON.stringify({source,
   sourceSha256,episodes,actualTicks,causes:results.map(x=>({arm:x.arm,...x.crash})),
   noNewBlind:true,parityValidated:true}));
 }else{
  if(episodes!==360)throw Error('CRASH556_WRONG_COUNT');
  const report={kind:PLAN.kind,source,sourceClean:true,sourceFiles,sourceSha256,
   plan:PLAN,simRevision:SIM_REVISION,original554Sha256:PLAN.original554ReceiptSha256,
   original543Sha256:PLAN.original543ReceiptSha256,
   noTraining:true,alreadyExposedCourses:true,noGameChanges:true,
   episodes,actualTicks,results,summary:summarize(results),browserErrors:errors,
   elapsedMs:performance.now()-begun};
  await writeFile(outfile,outfile.endsWith('.gz')?gzipSync(JSON.stringify(report)):
   JSON.stringify(report,null,2)+'\n');
  console.log('CRASH556_ALL_360_REAL_MATTER_CAUSES',JSON.stringify({source,
   sourceSha256,episodes,actualTicks,summary:report.summary,
   outfile,elapsedMs:report.elapsedMs}));
 }
}finally{
 await browser?.close().catch(()=>{});
 if(server)await new Promise(ok=>server.close(ok));
 await rm(temp,{recursive:true,force:true});
}

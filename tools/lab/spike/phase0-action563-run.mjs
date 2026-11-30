#!/usr/bin/env node
/** #563 immutable precommitted 56 REAL RunScene/Matter physical TRAIN-ONLY episodes.
 * Never access the original blind courses or any newly held-out prospective seed.
 */
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdtemp,rm,stat} from 'node:fs/promises';
import {gunzipSync,gzipSync} from 'node:zlib';
import {resolve,join,sep,extname} from 'node:path';
import {tmpdir} from 'node:os';
import {build} from 'vite';
import {chromium} from 'playwright';
import {PLAN} from './phase0-action563-controller.mjs';
import {weightsAt} from './phase0-horizon554-core.mjs';
import {SIM_REVISION} from '../../../src/systems/replay/ruleset.js';
const root=resolve(import.meta.dirname,'../../..');
export const SOURCE_FILES=['tools/lab/spike/phase0-action563-plan.json',
 'tools/lab/spike/phase0-action563-controller.mjs',
 'tools/lab/spike/phase0-action563-client.mjs',
 'tools/lab/spike/phase0-action563-run.mjs',
 'tools/lab/spike/linear27-controller.mjs',
 'tools/lab/qa-real-physics-runner.mjs',
 'tools/lab/qa-real-physics-clock.mjs',
 'src/scenes/RunScene.js','src/entities/Sled.js',
 'src/systems/replay/ruleset.js'];
const args=process.argv.slice(2);
if(args.length!==2||args[0]!=='--out'||
 !/^\/tmp\/[a-zA-Z0-9._-]+\.json(?:\.gz)?$/.test(args[1]))
 throw Error('ACTION563_PILOT_SAFE_OUT_ONLY');
const outfile=args[1];
const source=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
if(execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim())
 throw Error('ACTION563_REQUIRES_COMMITTED_CLEAN_SOURCE');
if(SIM_REVISION!==PLAN.rulesetRevision)throw Error('ACTION563_RULESET_MISMATCH');
const archiveBytes=await readFile(join(root,PLAN.original543Receipt));
const archivedSha=createHash('sha256').update(archiveBytes).digest('hex');
if(archivedSha!==PLAN.original543Sha256)throw Error('ACTION563_ARCHIVED_CONTROLLER_CHANGED');
const archive=JSON.parse(gunzipSync(archiveBytes));
if(archive.source!==PLAN.originalSource||archive.starts.length!==30||
 !archive.allSixtyChampionsFrozenBeforeBlind||archive.sourceClean!==true)
 throw Error('ACTION563_UNVERIFIED_ARCHIVE');
const sourceDigest=createHash('sha256');
for(const file of SOURCE_FILES){sourceDigest.update(file+'\n');
 sourceDigest.update(await readFile(join(root,file)));}
const sourceSha256=sourceDigest.digest('hex');
const originalTrainSeeds=PLAN.pilotStarts.map(i=>{
 const a=archive.starts[i].arms.stock.generations[0].seeds;
 if(a.length!==PLAN.pilotCoursesPerStart||
 !a.every(seed=>typeof seed==='string'&&seed.startsWith('phase0-543-train-')))
 throw Error('ACTION563_BAD_PILOT_TRAIN_SEEDS');
 return [...a];
});
let browser=null,server=null;
const temp=await mkdtemp(join(tmpdir(),'bsb563-pilot-'));
const errors=[],started=performance.now();
const results=[];let executedTicks=0;
try{
 await build({configFile:false,root,publicDir:false,
  resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,
   'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
  build:{outDir:temp,emptyOutDir:true,
   rollupOptions:{input:{qa:join(root,'tools/lab/spike/phase0-action563.html')}}}});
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
 const page=await browser.newPage({serviceWorkers:'block'});
 page.on('pageerror',e=>errors.push(e.stack||e.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/tools/lab/spike/phase0-action563.html`,
  {waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>typeof window.__labAction563==='function',null,{timeout:45000});
 for(let si=0;si<PLAN.pilotStarts.length;si++){
  const start=PLAN.pilotStarts[si];
  for(let course=0;course<PLAN.pilotCoursesPerStart;course++){
   const seed=originalTrainSeeds[si][course];
   for(const arm of PLAN.arms){
    const group=arm.startsWith('stock')?'stock':'risk';
    const weights=arm==='heuristic'?null:weightsAt(archive,start,group);
    const r=await page.evaluate(args=>window.__labAction563(args),
     {seed,weights,arm,ticks:PLAN.pilotTicks});
    if(r.seed!==seed||!Number.isSafeInteger(r.tick)||r.tick<1||r.tick>7200||
     !Number.isFinite(r.distance)||r.distance<0||!Number.isFinite(r.score)||
     typeof r.crashed!=='boolean'||r.recorderFailures!==0||
     (r.crashed&&r.cause==='survived')||(!r.crashed&&r.cause!=='survived'))
      throw Error('ACTION563_INVALID_REAL_PHYSICAL_EPISODE');
    results.push({start,course,arm,...r});executedTicks+=r.tick;
   }
  }
  console.error('ACTION563_TRAIN_ONLY_START',JSON.stringify({start,
   episodes:results.length,executedTicks}));
 }
 if(results.length!==PLAN.pilotEpisodeBudget||errors.length)
  throw Error('ACTION563_BROKEN_EPISODE_BUDGET_OR_CHROMIUM');
 const report={kind:PLAN.kind,source,sourceClean:true,sourceFiles:SOURCE_FILES,
  sourceSha256,archivedSha,plan:PLAN,trainingOnly:true,noFreshBlind:true,
  episodeCount:results.length,executedTicks,results,
  browserErrors:errors,elapsedMs:performance.now()-started};
 await writeFile(outfile,outfile.endsWith('.gz')?gzipSync(JSON.stringify(report)):
  JSON.stringify(report,null,2)+'\n');
 const summary=Object.fromEntries(PLAN.arms.map(arm=>{
  const rows=results.filter(r=>r.arm===arm);
  return [arm,{count:rows.length,crashes:rows.filter(r=>r.crashed).length,
   survival:rows.filter(r=>!r.crashed).length,
   causes:rows.reduce((out,r)=>(out[r.cause]=(out[r.cause]||0)+1,out),{}),
   meanDistance:rows.reduce((s,r)=>s+r.distance,0)/rows.length,
   forcedHops:rows.reduce((s,r)=>s+r.counts.forcedHop,0),
   landingCorrections:rows.reduce((s,r)=>s+r.counts.stabilizerTilt,0),
   executedTicks:rows.reduce((s,r)=>s+r.tick,0)}];
 }));
 console.log('ACTION563_TRAIN_ONLY_REAL_MATTER_PILOT',JSON.stringify({source,
  sourceSha256,episodeCount:results.length,executedTicks,summary,
  outfile,elapsedMs:report.elapsedMs}));
}finally{
 await browser?.close().catch(()=>{});
 if(server)await new Promise(ok=>server.close(ok));
 await rm(temp,{recursive:true,force:true});
}

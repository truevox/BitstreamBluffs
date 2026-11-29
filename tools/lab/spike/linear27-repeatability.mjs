#!/usr/bin/env node
/** #454 Phase-0: independent population seeds; each uses real Chromium
 * RunScene/Matter, no synthetic simulator, no learner ABI or real-player UI.
 *
 * node tools/lab/spike/linear27-repeatability.mjs --runs 2 --generations 1 \
 *   --population 3 --train 2 --holdout 3 --ticks 600 \
 *   --seed real-matter-repeatability-v1 --out /tmp/bsb454-repeatability
 *
 * Report artifacts MUST be outside the checkout to preserve sourceDirty=false.
 */
import {spawn,execFileSync} from 'node:child_process';
import {randomUUID,createHash} from 'node:crypto';
import {readFile,writeFile,rename,mkdir,readdir} from 'node:fs/promises';
import {resolve,dirname,join,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {auditRepeatability,auditPopulation,populationSeed} from './repeatability-audit.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const MAX_EPISODES=6000;
const usage='Required --out /outside/repo/dir; optional --runs 2..30 --generations 1..12 --population 3..24 --train 2..30 --holdout 2..30 --ticks 120..12000 --seed safe-token';
function parseArgs(argv){
 const opts={runs:2,generations:1,population:3,train:2,holdout:3,ticks:600,
  seed:'phase0-independent-populations-v1',out:null};
 const keys=new Set(Object.keys(opts));
 if(argv.length%2)throw Error(usage);
 for(let i=0;i<argv.length;i+=2){
  const flag=argv[i],value=argv[i+1],k=flag?.slice(2);
  if(!flag?.startsWith('--')||!keys.has(k)||!value||value.startsWith('--'))throw Error(usage);
  opts[k]=value;
 }
 for(const [k,min,max] of [['runs',2,30],['generations',1,12],['population',3,24],
  ['train',2,30],['holdout',2,30],['ticks',120,12000]]){
  const n=Number(opts[k]);
  if(!Number.isSafeInteger(n)||n<min||n>max)throw Error('Unbounded '+k);
  opts[k]=n;
 }
 if(!/^[A-Za-z0-9][A-Za-z0-9_-]{2,65}$/.test(opts.seed))throw Error('Invalid population seed');
 if(!opts.out||!isAbsolute(opts.out))throw Error('Required absolute --out directory outside git checkout');
 opts.out=resolve(opts.out);
 const relativeOut=relative(root,opts.out);
 if(relativeOut===''||(!relativeOut.startsWith('..'+sep)&&relativeOut!=='..'&&!isAbsolute(relativeOut)))
  throw Error('Refusing output directory INSIDE repository (dirty-source evidence)');
 if(opts.runs*(opts.train+opts.generations*opts.population*opts.train+2*opts.holdout)>MAX_EPISODES)
  throw Error('Episode budget > '+MAX_EPISODES+'; bound Phase-0 CPU work');
 return opts;
}
function execute(argv,env){return new Promise((ok,no)=>{
 const sub=spawn(process.execPath,argv,{cwd:root,env:{...process.env,...env},stdio:['ignore','pipe','pipe']});
 let stderr='',stdout='';
 sub.stdout.on('data',x=>{stdout=(stdout+x).slice(-6000);});
 sub.stderr.on('data',x=>{stderr=(stderr+x).slice(-25000);
  for(const line of x.toString().split('\n'))if(line.startsWith('REAL_PHYSICS'))console.error(line);});
 const timeout=setTimeout(()=>sub.kill('SIGTERM'),10*60*1000);
 sub.once('error',e=>{clearTimeout(timeout);no(e);});
 sub.once('exit',(code,signal)=>{clearTimeout(timeout);
  if(code!==0)no(Error('Real-Matter learner failed '+(code??signal)+'\n'+stderr.slice(-4500)));
  else ok(stdout);});
});}
async function main(){
 const opts=parseArgs(process.argv.slice(2));
 const status=execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'});
 if(status.trim())throw Error('Non-clean source; COMMIT first to prevent self-contamination');
 const sourceCommit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 const sourceFiles=[
  'tools/lab/qa-real-physics-runner.mjs',
  'tools/lab/spike/linear27-controller.mjs',
  'tools/lab/spike/linear27-client.mjs',
  'tools/lab/spike/linear27-train.mjs',
 ];
 const sourceHash=createHash('sha256');
 for(const file of sourceFiles){
  sourceHash.update(file+'\n');sourceHash.update(await readFile(join(root,file)));
 }
 const sourceSha256=sourceHash.digest('hex');
 await mkdir(opts.out,{recursive:true});
 if((await readdir(opts.out)).length)throw Error('Output directory must be NEW/EMPTY: no stale or mixed evidence');
 const raw=[],artifacts=[];
 for(let i=0;i<opts.runs;i++){
  const seed=populationSeed(opts.seed,i);
  const name='population-'+String(i+1).padStart(3,'0')+'.json';
  const file=join(opts.out,name);
  console.error('PHASE0_POPULATION_START',i+1,'of',opts.runs,'seed',seed);
  await execute(['tools/lab/spike/linear27-train.mjs',
   '--generations',String(opts.generations),'--population',String(opts.population),
   '--train',String(opts.train),'--holdout',String(opts.holdout),'--ticks',String(opts.ticks),
   '--diversify-init','true','--seed',seed,'--out',file],{});
  const bytes=await readFile(file);
  const doc=JSON.parse(bytes);
  if(JSON.stringify(doc.sourceFiles)!==JSON.stringify(sourceFiles)||
     doc.sourceSha256!==sourceSha256)
   throw Error('Real-physics report source hash does NOT match local exact source');
  raw.push(doc);
  // Inspect after EACH execution; a failing population aborts suite, never
  // makes a favorable partial aggregate claim.
  auditPopulation(doc,{root:opts.seed,index:i,options:opts,expectedCommit:sourceCommit});
  artifacts.push({file:name,sha256:createHash('sha256').update(bytes).digest('hex'),
   populationIndex:i+1});
  console.error('PHASE0_POPULATION_RESULT',i+1,doc.evaluation.verdict,
   'gainMetres',doc.evaluation.meanDistanceGainM.toFixed(4),
   'wallSeconds',(doc.wallMs/1000).toFixed(1));
 }
 const headNow=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 const dirtyNow=execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim();
 if(headNow!==sourceCommit||dirtyNow)throw Error('Source changed DURING live populations');
 const result=auditRepeatability(raw,{root:opts.seed,options:opts,expectedCommit:sourceCommit});
 const report={...result,sourceFiles,artifacts,
  warnings:['Development-only independent real-Matter experiments, NOT a trained player model.',
   'One clean population still cannot prove 2-minute learning. Benchmarks include browser boot and hidden-course evaluation.',
   'No human-observed first-run demonstration or physical Chromebook timing here.',
   opts.runs<30?'Fewer than thirty population seeds tested: reliability target NOT evaluated.':
    'Thirty populations measured; confidence and unfamiliar-player outcomes STILL require separate review.']};
 const dest=join(opts.out,'repeatability-summary.json');
 const tmp=dest+'.tmp-'+randomUUID();
 await writeFile(tmp,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 await rename(tmp,dest);
 console.log('PHASE0_REPEATABILITY_REPORT',JSON.stringify({summary:dest,
  sourceCommit,episodes:result.episodes,observed:result.observed,
  completionTarget30PopulationSeeds:result.safety.completionTarget30PopulationSeeds}));
}
main().catch(e=>{console.error('PHASE0_REPEATABILITY_FAILED',e.stack||e);process.exitCode=1;});

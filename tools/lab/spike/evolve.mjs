#!/usr/bin/env node
/** Disposable Phase 0: actual evolutionary search, real production
 * RunScene/Matter, course-separated training and heldout. NOT a player AI.
 * No TAS/demo imitation, no game score or rewards, no model ABI promises.
 */
import {build} from 'vite';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {mkdtemp,readFile,stat,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep,extname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {SIM_REVISION} from '../../../src/systems/replay/ruleset.js';
const root=resolve(import.meta.dirname,'../../..');
const DEFAULTS={generations:3,population:8,ticks:2400,hz:30,out:null};
function options(argv){
 const conf={...DEFAULTS};
 for(let i=0;i<argv.length;i+=2){
  const key=argv[i]?.replace(/^--/,'');
  if(!argv[i]?.startsWith('--')||!Object.hasOwn(conf,key)||
   !argv[i+1]||argv[i+1].startsWith('--'))throw TypeError('Invalid spike CLI argument: '+argv[i]);
  conf[key]=key==='out'?argv[i+1]:Number(argv[i+1]);
 }
 if(!Number.isSafeInteger(conf.generations)||conf.generations<1||conf.generations>6||
  !Number.isSafeInteger(conf.population)||conf.population<4||conf.population>16||
  !Number.isSafeInteger(conf.ticks)||conf.ticks<600||conf.ticks>3600||
  ![15,30,60].includes(conf.hz))throw TypeError('Invalid bounded spike budget');
 return conf;
}
const initial=[-1.1,1,1,0,0,0];
const TRAIN=Object.freeze(['spike-train-01','spike-train-02','spike-train-03','spike-train-04']);
const HELD=Object.freeze(['spike-blind-01','spike-blind-02','spike-blind-03','spike-blind-04']);
function makeRandom(seed){
 let x=seed>>>0;
 return()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;};
}
function mutate(parent,gen,index){
 const rng=makeRandom((0x454b928a+gen*0x9e3779b9+index*0x85ebca6b)>>>0);
 const amount=gen===0?.8:.4;
 return parent.map((w,i)=>Math.max(-8,Math.min(8,Math.round((w+(rng()-.5)*2*amount*(i===0?2:1))*1000)/1000)));
}
function genPool(parent,gen,size){
 return [parent,...Array.from({length:size-1},(_,i)=>mutate(parent,gen,i+1))];
}
const fitness=rows=>Number((rows.reduce((sum,row)=>sum+row.distance,0)/rows.length).toFixed(3));
const measure=(rows,label)=>({label,meanDistanceM:fitness(rows),
  crashes:rows.filter(x=>x.crashed).length,
  perSeed:rows.map(r=>({seed:r.seed,distanceM:Number(r.distance.toFixed(3)),
   crashed:r.crashed,ticks:r.tick,hops:r.hops}))});
const config=options(process.argv.slice(2));
const outDir=await mkdtemp(join(tmpdir(),'bsb-phase0-evolution-'));
let server,browser;
try{
 await build({configFile:false,root,publicDir:false,
  resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
  build:{outDir,emptyOutDir:true,rollupOptions:{input:{qa:resolve(root,'tools/lab/spike/index.html')}}}});
 server=createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=resolve(outDir,pathname.slice(1));
  if(!file.startsWith(outDir+sep)){res.writeHead(403).end();return;}
  try{if(!(await stat(file)).isFile())throw Error('missing');
   res.writeHead(200,{'Content-Type':extname(file)==='.js'?'text/javascript':'text/html'}).end(await readFile(file));}
  catch{res.writeHead(404).end();}
 });
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  headless:true,args:['--no-sandbox']});
 const page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/tools/lab/spike/index.html`);
 await page.waitForFunction(()=>!!window.__labPhase0Spike);
 const episode=async(weights,seed)=>{
  const result=await page.evaluate(({weights,seed,ticks,hz})=>{
   const {runPhysicsEpisode,linearController,neverHop}=window.__labPhase0Spike;
   const controller=weights?linearController(weights,{hz}):neverHop();
   const out=runPhysicsEpisode({seed,ticks,experimentalPad:controller,dailyRuleUtcDate:'2026-11-29'});
   return {seed,distance:out.distance,crashed:out.crashed,tick:out.tick,
    hops:controller.stats().hops};
  },{weights,seed,ticks:config.ticks,hz:config.hz});
  if(!Number.isFinite(result.distance)||result.distance<0||
   result.tick>config.ticks||result.hops<0)throw Error('Invalid real Matter episode');
  return result;
 };
 const episodes=[];
 const evaluate=async(weights,seeds,role)=>{
  const rows=[];
  for(const seed of seeds){
   const row=await episode(weights,seed);
   rows.push(row);episodes.push({role,weights,seed,...row});
  }
  return measure(rows,role);
 };
 const start=Date.now(),generations=[];
 let champion=[...initial];
 const baseline=await evaluate(initial,TRAIN,'training-reference');
 const noHop=await evaluate(null,TRAIN,'training-never-hop');
 for(let gen=0;gen<config.generations;gen++){
  const pool=genPool(champion,gen,config.population);
  const trials=[];
  for(let i=0;i<pool.length;i++){
   const trial=await evaluate(pool[i],TRAIN,`gen-${gen}/candidate-${i}`);
   trials.push({index:i,weights:pool[i],...trial});
  }
  const ranked=trials.slice().sort((a,b)=>b.meanDistanceM-a.meanDistanceM||a.index-b.index);
  const selected=ranked[0];
  // Selection is training-only, never based on HELD outcomes.
  champion=[...selected.weights];
  generations.push({gen,selectedIndex:selected.index,
   championWeights:champion,championTrainMeanM:selected.meanDistanceM,
   candidateScores:trials.map(t=>t.meanDistanceM)});
  console.error('PHASE0_GENERATION',JSON.stringify(generations.at(-1)));
 }
 const frozen=[...champion];
 const blindReference=await evaluate(initial,HELD,'heldout-reference');
 const blindChampion=await evaluate(frozen,HELD,'heldout-champion');
 const blindNoHop=await evaluate(null,HELD,'heldout-never-hop');
 const improvement=Number((blindChampion.meanDistanceM-blindReference.meanDistanceM).toFixed(3));
 const minimum=Number(Math.max(10,blindReference.meanDistanceM*.05).toFixed(3));
 const report={kind:'DISPOSABLE-PHASE0-real-Matter-linear-evolution',
  simRevision:SIM_REVISION,ruleDateUTC:'2026-11-29',
  sourceHead:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),
  sourceDirty:execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim().length>0,
  config,trainingSeeds:TRAIN,heldoutSeeds:HELD,
  optimizer:'deterministic seeded elitist Gaussian-like bounded uniform mutation of 6 linear weights',
  admission:'developer-only; never a human demonstration or player training permission',
  generations,trainingReference:baseline,trainingNoHop:noHop,
  frozenChampionWeights:frozen,heldoutReference:blindReference,
  heldoutChampion:blindChampion,heldoutNoHop:blindNoHop,
  heldoutImprovementM:improvement,minimumExploratoryGainM:minimum,
  verdict:improvement>=minimum?'exploratory-gain-not-validated':
   improvement>0?'inconclusive-small-gain':
   improvement<0?'observed-regression':'no-heldout-gain',
  actualPhysicsEpisodes:episodes.length,wallMs:Date.now()-start,
  noRewards:true,noModelAbiLocked:true,noPlayerModel:true,
  noChromebookClaim:true,noStatisticalSignificanceClaim:true};
 if(errors.length)throw Error('Browser errors: '+errors.join(';'));
 if(config.out)await writeFile(resolve(config.out),JSON.stringify({report,episodes},null,2)+'\n','utf8');
 console.log('REAL_MATTER_PHASE0_EVOLUTION',JSON.stringify(report));
}finally{await browser?.close();if(server)await new Promise(done=>server.close(done));await rm(outDir,{recursive:true,force:true});}

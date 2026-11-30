#!/usr/bin/env node
/** #127 advisory: real compiled RunScene/Matter, source-locked static spawns,
 * exact causal fingerprints and deliberately limited scripted player controls.
 * Passing one target ≠ a fair challenge; failing it ≠ unreachable terrain.
 *
 * node tools/qa/issue127-matter-reachability-run.mjs --out /tmp/bsb127.json
 *   --cases early --policies stock-push,oracle-hop-200 --repeats 2
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {readdirSync,readFileSync} from 'node:fs';
import {readFile,writeFile,mkdtemp,stat,rm} from 'node:fs/promises';
import {join,resolve,extname,sep,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {build} from 'vite';
import {chromium} from 'playwright';
import {TerrainGenerator} from '../../src/systems/TerrainGenerator.js';
import {SIM_REVISION} from '../../src/systems/replay/ruleset.js';
import {classifyReachabilityTrial} from './issue127-matter-reachability-core.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const CASES=Object.freeze([
 Object.freeze({id:'fair1153-first-spike',seed:'fair1153',biomeMask:16,
  target:Object.freeze({id:'packetSpike',chunk:3,x:6327,clearancePx:140}),ticks:7200}),
 Object.freeze({id:'fair15-first-spike',seed:'fair15',biomeMask:0,
  target:Object.freeze({id:'packetSpike',chunk:4,x:7022,clearancePx:140}),ticks:7200}),
 Object.freeze({id:'fair4-first-chasm',seed:'fair4',biomeMask:16,
  target:Object.freeze({id:'glitchChasm',chunk:3,x:7745,clearancePx:200}),ticks:7200}),
 Object.freeze({id:'fair15-crystal-blind-successor',seed:'fair15',biomeMask:16,
  target:Object.freeze({id:'packetSpike',chunk:29,x:57548,clearancePx:140}),ticks:12000}),
 Object.freeze({id:'human127-first-glitch-chasm',seed:'human127-00258',biomeMask:0,
  target:Object.freeze({id:'glitchChasm',chunk:4,x:7406,clearancePx:200}),ticks:2400}),
]);
const POLICIES=Object.freeze(['stock-push','oracle-hop-320','oracle-hop-200','oracle-hop-120',
 'warn-response-250','warn-response-450','go-response-150','go-response-250']);
const usage='--out /tmp/filename.json [--cases early|all|human] [--policies comma-list] [--repeats 1|2]';
function parse(argv){
 if(argv.length%2)throw Error(usage);
 const seen=new Set(),a={cases:'early',policies:POLICIES.slice(0,4),repeats:2,out:null};
 for(let i=0;i<argv.length;i+=2){
  const k=argv[i],v=argv[i+1];
  if(!['--cases','--policies','--repeats','--out'].includes(k)||seen.has(k)||
   !v||v.startsWith('--'))throw Error(usage);
  seen.add(k);a[k.slice(2)]=v;
 }
 if(!['all','early','human'].includes(a.cases))throw Error('Bad cases');
 if(typeof a.policies==='string')a.policies=a.policies.split(',');
 if(!Array.isArray(a.policies)||a.policies.length<1||a.policies.length>POLICIES.length||
  a.policies.some(p=>!POLICIES.includes(p))||new Set(a.policies).size!==a.policies.length)
  throw Error('Bad policies');
 a.repeats=Number(a.repeats);
 if(![1,2].includes(a.repeats))throw Error('Only 1 or 2 bounded repeats');
 if(typeof a.out!=='string'||!a.out.startsWith('/tmp/')||a.out.length>220||
  !a.out.endsWith('.json'))throw Error('Output must be a new /tmp/*.json file');
 return a;
}
function loadStatic(){
 const groups=['biomes','chunks','hazards','powerups','terrainMods'];
 const read=g=>readdirSync(join(root,'src/data',g)).filter(n=>n.endsWith('.json')).sort()
  .map(n=>JSON.parse(readFileSync(join(root,'src/data',g,n),'utf8')));
 const [biomes,chunks,hazards,powerups,terrainMods]=groups.map(read);
 const byId=a=>Object.fromEntries(a.map(x=>[x.id,x]));
 return {biomes,chunks,hazards:byId(hazards),powerups:byId(powerups),
  terrainMods:byId(terrainMods)};
}
function pinCases(defs,selected){
 return selected.map(c=>{
  const g=new TerrainGenerator({seed:c.seed,biomeMask:c.biomeMask,
   chunkDefs:defs.chunks,hazardDefs:defs.hazards,powerupDefs:defs.powerups,
   modDefs:defs.terrainMods,biomeDefs:defs.biomes});
  const chunk=g.getChunk(c.target.chunk);
  const found=chunk?.hazards?.find(h=>h.defId===c.target.id&&
   Math.abs(h.x-c.target.x)<.01);
  assert(found&&Number.isFinite(found.y),'Pinned REAL terrain target missing/shifted: '+c.id);
  assert(g.crashHazardIds.has(c.target.id),'Expected fatal target disappeared: '+c.id);
  return {...c,originGeometry:{biome:chunk.biome??null,
   spawnX:found.x,spawnY:found.y,chunkStartX:chunk.startX,
   chunkEndX:chunk.endX}};
 });
}
const sha=x=>createHash('sha256').update(x).digest('hex');
async function main(){
 const opt=parse(process.argv.slice(2));
 const head=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 if(execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim())
  throw Error('Must COMMIT exact source before measuring original Matter courses');
 const sourceGlobs=['biomes','chunks','hazards','powerups','terrainMods'];
 const JSON_CONTENT=sourceGlobs.flatMap(group=>readdirSync(join(root,'src/data',group))
  .filter(f=>f.endsWith('.json')).sort().map(f=>`src/data/${group}/${f}`));
 const required=[...new Set([
  'tools/qa/issue127-matter-reachability-core.mjs',
  'tools/qa/issue127-matter-reachability-client.mjs',
  'tools/qa/issue127-matter-reachability-run.mjs',
  'tools/qa/issue127-matter-reachability.html',
  'tools/qa/issue127-human-playtest.html',
  'tests/qa/issue127-human-candidate.test.mjs',
  'tools/lab/qa-real-physics-runner.mjs',
  'tools/lab/qa-real-physics-clock.mjs',
  'tools/lab/qa-real-physics-fake-phaser.mjs',
  'tools/lab/qa-real-physics-policy.mjs',
  'src/scenes/RunScene.js','src/systems/TerrainGenerator.js',
  'src/systems/HazardMotion.js','src/systems/Rng.js',
  'src/systems/replay/fingerprintCapture.js','src/constants.js',
  ...JSON_CONTENT,
 ])].sort();
 const digest=createHash('sha256');
 for(const f of required){const b=await readFile(join(root,f));digest.update(f+'\n').update(b);}
 const sourceSha256=digest.digest('hex');
 const defs=loadStatic();
 const selected=opt.cases==='all'?CASES:opt.cases==='human'?CASES.filter(c=>c.id==='human127-first-glitch-chasm'):CASES.slice(0,3);
 const cases=pinCases(defs,selected);
 const folder=await mkdtemp(join(tmpdir(),'bsb127-matter-'));let server,browser;
 const browserErrors=[],entries=[],started=performance.now();
 try{
  await build({configFile:false,root,publicDir:false,
   resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,
    'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
   build:{outDir:folder,emptyOutDir:true,rollupOptions:{
    input:{qa:join(root,'tools/qa/issue127-matter-reachability.html')}}}});
  server=createServer(async(req,res)=>{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname==='/favicon.ico'){res.writeHead(204).end();return;}
   const file=resolve(folder,decodeURIComponent(url.pathname).slice(1));
   if(!file.startsWith(folder+sep)){res.writeHead(403).end();return;}
   try{if(!(await stat(file)).isFile())throw Error('not file');
    res.writeHead(200,{'Content-Type':extname(file)==='.js'?'text/javascript':'text/html',
     'Cache-Control':'no-store'}).end(await readFile(file));}
   catch{res.writeHead(404).end();}
  });
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  browser=await chromium.launch({headless:true,
   executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
   args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({serviceWorkers:'block'});
  page.on('pageerror',e=>browserErrors.push(e.stack||e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/tools/qa/issue127-matter-reachability.html`,
   {waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>typeof window.__issue127RealTrial==='function',null,{timeout:30000});
  for(const c of cases)for(const policy of opt.policies){
   const identical=[];
   for(let repeat=0;repeat<opt.repeats;repeat++){
    const r=await page.evaluate(arg=>window.__issue127RealTrial(arg),{
     seed:c.seed,biomeMask:c.biomeMask,target:c.target,ticks:c.ticks,policy});
    assert.equal(r.seed,c.seed);assert.equal(r.biomeMask,c.biomeMask);
    assert.equal(r.target.id,c.target.id);
    assert(Number.isSafeInteger(r.tick)&&r.tick>0&&r.tick<=c.ticks);
    assert.equal(r.recorderFailures,0);
    identical.push(r);
   }
   for(let i=1;i<identical.length;i++)assert.deepEqual(identical[i],identical[0],
    'NONDETERMINISTIC real Matter replay '+c.id+'/'+policy);
   const observed=identical[0],interpretation=classifyReachabilityTrial(observed);
   const row={caseId:c.id,seed:c.seed,biomeMask:c.biomeMask,policy,
    target:c.target,geometry:c.originGeometry,repeatCount:identical.length,
    repeatEqual:true,replicateRuns:identical,interpretation,run:observed};
   entries.push(row);
   console.error('ISSUE127_MEASURED',JSON.stringify({caseId:c.id,policy,
    status:interpretation.status,tick:observed.tick,distanceM:observed.distanceM,
    crash:observed.crashInfo,hops:observed.hops.length}));
  }
  assert.deepEqual(browserErrors,[]);
  // Optional native GhostTape proof is additional evidence, not a replacement
  // for the already complete negative-inclusive repeated source trials.
  const nativeReplay=process.env.ISSUE127_TAPE_REPLAY==='1'?
   await page.evaluate(arg=>window.__issue127NativeTapeTrial(arg),{
    seed:cases[0].seed,biomeMask:cases[0].biomeMask,
    target:cases[0].target,ticks:cases[0].ticks,
    policy:opt.policies.includes('go-response-150')?'go-response-150':opt.policies[0]}):null;
  if(nativeReplay){
   assert.equal(nativeReplay.kind,'issue127-native-GhostRecorder-TapePlayer-Matter-verified');
   assert(nativeReplay.checked>0&&nativeReplay.inputEdges>0);
   assert.deepEqual(nativeReplay.original,nativeReplay.reproduced);
  }
  assert.equal(execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),head);
  assert.equal(execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim(),'');
  const summary=Object.fromEntries([...new Set(entries.map(x=>x.interpretation.status))]
   .map(s=>[s,entries.filter(e=>e.interpretation.status===s).length]));
  const report={kind:'ISSUE127_DEV_ONLY_REAL_MATTER_REACHABILITY_ADVISORY',
   sourceCommit:head,sourceSha256,sourceFiles:required,sourceDirty:false,
   simRevision:SIM_REVISION,qaRuleDateUTC:'2026-11-29',cases,policies:opt.policies,
   repeats:opt.repeats,entries,summary,
   ...(nativeReplay?{nativeReplay}:{}),wallMs:performance.now()-started,
   browserErrors,safety:{noImpossibilityClaim:true,noHumanReactionProof:true,
    oracleHopIsScripted:true,noPlayerRewards:true,noRankedTapeClaim:true,
    noTerrainOrPhysicsChanges:true,noBranchReachabilityProven:true,
    notEvidenceOfAIModelLearning:true}};
  await writeFile(opt.out,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log('ISSUE127_REAL_MATTER_ADVISORY_PASS',JSON.stringify({sourceCommit:head,
   sourceSha256,cases:cases.length,trials:entries.length,
   fullPhysicsExecutions:entries.length*opt.repeats,summary,output:opt.out}));
 }finally{
  await browser?.close().catch(()=>{});
  if(server)await new Promise(done=>server.close(done));
  await rm(folder,{recursive:true,force:true});
 }
}
main().catch(e=>{console.error('ISSUE127_BOUNDED_QA_FAILED',e.stack||e);process.exitCode=1;});

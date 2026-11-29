#!/usr/bin/env node
/** #454 source-locked actual Phaser/Matter; no second engine, no game changes. */
import assert from 'node:assert/strict';
import {build} from 'vite';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {mkdtemp,readFile,stat,rm,writeFile} from 'node:fs/promises';
import {join,resolve,sep,extname} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {SIM_REVISION} from '../../../src/systems/replay/ruleset.js';
import {reliabilityPlan} from './linear27-reliability-core.mjs';
const root=resolve(fileURLToPath(new URL('../../..',import.meta.url)));
const args={populations:30,generations:2,populationSize:6,trainingCourses:3,
 heldoutCourses:6,ticks:1200,runSeed:'phase0-reliability-fresh-20261129-v1',out:null};
const names={'populations':'populations','generations':'generations',
 'population-size':'populationSize','training-courses':'trainingCourses',
 'heldout-courses':'heldoutCourses','ticks':'ticks','seed':'runSeed','out':'out'};
for(let i=2;i<process.argv.length;i+=2){
 const key=process.argv[i]?.replace(/^--/,'');
 if(!process.argv[i]?.startsWith('--')||!Object.hasOwn(names,key)||
  !process.argv[i+1]||process.argv[i+1].startsWith('--'))
  throw new TypeError('PHASE0_UNKNOWN_CLI_OPTION');
 const name=names[key];
 args[name]=name==='runSeed'||name==='out'?process.argv[i+1]:Number(process.argv[i+1]);
}
const {out,...requested}=args,plan=reliabilityPlan(requested);
if(out!==null&&(!out.trim()||out.length>512))throw Error('PHASE0_INVALID_REPORT_PATH');
const sourceFiles=['src/scenes/RunScene.js','tools/lab/qa-real-physics-runner.mjs',
 'tools/lab/spike/linear27-controller.mjs',
 'tools/lab/spike/linear27-reliability-core.mjs',
 'tools/lab/spike/linear27-reliability-client.mjs',
 'tools/lab/spike/linear27-reliability-browser.mjs'];
let server,browser;
const folder=await mkdtemp(join(tmpdir(),'bsb454-reliability-'));
try{
 await build({configFile:false,root,publicDir:false,
  resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,
   'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
  build:{outDir:folder,emptyOutDir:true,rollupOptions:{
   input:{qa:resolve(root,'tools/lab/spike/linear27-reliability.html')}}}});
 server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/favicon.ico'){res.writeHead(204).end();return;}
  const file=resolve(folder,decodeURIComponent(url.pathname).slice(1));
  if(!file.startsWith(folder+sep)){res.writeHead(403).end();return;}
  try{
   if(!(await stat(file)).isFile())throw Error('Missing');
   res.writeHead(200,{'Content-Type':extname(file)==='.js'?'text/javascript':'text/html',
    'Cache-Control':'no-store'}).end(await readFile(file));
  }catch{res.writeHead(404).end();}
 });
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 browser=await chromium.launch({headless:true,args:['--no-sandbox'],
  executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath()});
 const context=await browser.newContext({serviceWorkers:'block'});
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.stack||e.message));
 page.on('console',msg=>{
  if(msg.type()==='error')errors.push(msg.text());
  if(msg.text().startsWith('BB_POPULATION_PROGRESS'))
   console.log(msg.text());
 });
 await page.goto(`http://127.0.0.1:${server.address().port}/tools/lab/spike/linear27-reliability.html`);
 await page.waitForFunction(()=>typeof window.__bbReliabilityStudy==='function',null,{timeout:15000});
 const start=Date.now();
 const result=await page.evaluate(p=>window.__bbReliabilityStudy(p),plan);
 const wallMs=Date.now()-start;
 assert.equal(result.kind,'DEVELOPER_ONLY_INDEPENDENT_POPULATION_RELIABILITY');
 assert.equal(result.populations.length,plan.populations);
 assert.equal(result.cost.trainingEpisodes,plan.populations*plan.generations*
  plan.populationSize*plan.trainingCourses);
 assert.equal(result.cost.heldoutEpisodes,plan.populations*plan.heldoutCourses*3);
 assert.equal(result.summary.initializationsUnique,true);
 assert.deepEqual(errors,[]);
 const head=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 const dirty=execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim().length>0;
 const hash=createHash('sha256');
 for(const path of sourceFiles){hash.update(path+'\n');hash.update(await readFile(join(root,path)));}
 const report={simRevision:SIM_REVISION,sourceHead:head,sourceDirty:dirty,
  sourceFiles,sourceSha256:hash.digest('hex'),
  provenance:'Actual RunScene/Matter in compiled Chromium; pinned QA UTC Daily; no human demo training',
  wallMs,...result,errors};
 if(out)await writeFile(resolve(out),JSON.stringify(report,null,2)+'\n');
 console.log('PASS_REAL_MATTER_INDEPENDENT_POPULATION_STUDY',JSON.stringify({
  sourceHead:head,sourceDirty:dirty,simRevision:SIM_REVISION,populations:plan.populations,
  episodes:result.cost.trainingEpisodes+result.cost.heldoutEpisodes,
  actualTrainingTicks:result.cost.actualTrainingTicks,
  summary:result.summary,wallMs,
  phase0OwnerAcceptanceProven:report.guarantees.phase0OwnerAcceptanceProven,errors}));
 await context.close();
}finally{
 await browser?.close();
 if(server)await new Promise(ok=>server.close(ok));
 await rm(folder,{recursive:true,force:true});
}

/** Actual Matter/RunScene browser learning experiment; no player authority. */
import assert from 'node:assert/strict';
import {build} from 'vite';
import {chromium} from 'playwright';
import {mkdtemp,readFile,stat,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
const root=resolve(import.meta.dirname,'../../..');
const temp=await mkdtemp(join(tmpdir(),'bsb24-phase0-'));
let browser,server;
const args=process.argv.slice(2);
const outIdx=args.indexOf('--out');
const out=outIdx>=0?args[outIdx+1]:null;
if(outIdx>=0&&(!out||args.length!==2))throw Error('Bad spike output args');
try{
 await build({configFile:false,root,publicDir:false,
  resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
  build:{outDir:temp,emptyOutDir:true,rollupOptions:{input:{qa:resolve(root,'tools/lab/spike/qa.html')}}}});
 server=createServer(async(req,res)=>{
  const uri=new URL(req.url,'http://localhost');
  const file=resolve(temp,decodeURIComponent(uri.pathname).slice(1));
  if(!file.startsWith(temp+sep)){res.writeHead(403).end();return;}
  try{if(!(await stat(file)).isFile())throw Error('not file');
   res.writeHead(200,{'Content-Type':extname(file)==='.js'?'text/javascript':'text/html'}).end(await readFile(file));}
  catch{res.writeHead(404).end();}
 });
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 browser=await chromium.launch({headless:true,args:['--no-sandbox'],
  executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath()});
 const context=await browser.newContext(),page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/tools/lab/spike/qa.html`);
 const plan={runSeed:'spike-20261128-proof',
  trainingSeeds:['lab-spike-train-A','lab-spike-train-B','lab-spike-train-C','lab-spike-train-D'],
  heldoutSeeds:['lab-spike-hidden-E','lab-spike-hidden-F','lab-spike-hidden-G'],
  generations:2,population:4,courseCount:2,ticks:3600,cadenceTicks:8};
 const report=await page.evaluate(p=>window.__bsbDisposablePhaseZeroSpike.train(p),plan);
 assert.equal(report.kind,'DISPOSABLE_PHASE0_REAL_GAME_SPIKE');
 assert.equal(report.simRevision,9);
 assert.equal(report.episodes,22);
 assert.equal(report.heldout.initial.rows.length,3);
 assert.equal(report.heldout.final.rows.length,3);
 assert.equal(report.generations[0].rows.length,4);
 assert.deepEqual(report.generations[0].seeds,plan.trainingSeeds.slice(0,2));
 assert.deepEqual(report.generations[1].seeds,plan.trainingSeeds.slice(2,4));
 assert(report.completedPhysicsSteps>=0&&report.completedPhysicsSteps<=22*plan.ticks);
 assert(report.heldout.final.rows[0].trace.length>0,
  'No real-game champion trace to inspect');
 assert(report.generations.some(g=>g.rows.some(r=>r.trials.some(t=>
  t.inputs?.hopPresses>0))),'Search never issued a real hop action');
 assert(new Set(report.generations[0].rows.map(r=>r.meanFitness)).size>1,
  'The policies did not produce distinguishable real physics outcomes');
 const parity=await page.evaluate(args=>
  window.__bsbDisposablePhaseZeroSpike.compareRenderParity(args),
  {seed:plan.heldoutSeeds[0],policy:report.championPolicy,ticks:1500});
 assert.deepEqual(parity.rendered.checkpoints,parity.renderless.checkpoints,
  'Same genuine policy changed causal physics when rendering disabled');
 assert.equal(parity.rendered.distance,parity.renderless.distance);
 assert.equal(parity.rendered.crashed,parity.renderless.crashed);
 assert.deepEqual(errors,[]);
 const head=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 const dirty=execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim().length>0;
 const evidence={...report,source:{gitHead:head,dirty,
  simulation:'Actual RunScene/Phaser Matter; Vite QA fake presentation shell',
  scope:'Developer-only disposable phase-0, no stable brain ABI, no game rewards'}};
 if(out)await writeFile(resolve(out),JSON.stringify(evidence,null,2)+'\n');
 console.log('PASS_REAL_MATTER_PHASE0_EXPERIMENT',JSON.stringify({
  simRevision:report.simRevision,episodes:report.episodes,head,dirty,
  completedPhysicsSteps:report.completedPhysicsSteps,wallMs:report.wallMs,
  initialHeldoutFitness:report.heldout.initial.meanFitness,
  finalHeldoutFitness:report.heldout.final.meanFitness,
  verdict:report.heldout.verdict,change:report.heldout.change,
  learningGateMet:report.heldout.verdict==='exploratory-heldout-gain',
  observationAbiLocked:report.guarantees.modelAbiLocked,
  playerRewards:report.guarantees.playerRewards,jsErrors:errors}));
 await context.close();
}finally{await browser?.close();if(server)await new Promise(done=>server.close(done));
 await rm(temp,{recursive:true,force:true});}

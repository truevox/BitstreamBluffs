/** Real RunScene/Matter Phase-0 algorithm comparison, no synthetic scores. */
import assert from 'node:assert/strict';
import {build} from 'vite';
import {chromium} from 'playwright';
import {mkdtemp,readFile,stat,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
const root=resolve(import.meta.dirname,'../../..');
const outIdx=process.argv.indexOf('--out');
if((outIdx>=0&&(!process.argv[outIdx+1]||process.argv.length!==outIdx+2))||
 (outIdx<0&&process.argv.length>2))throw Error('Usage: node bakeoff-real-browser.mjs [--out /path/report.json]');
const outPath=outIdx>=0?resolve(process.argv[outIdx+1]):null;
const directory=await mkdtemp(join(tmpdir(),'bsb-phase0-bakeoff-'));
const plan={runSeed:'alpha-bakeoff-20261128-v1',
 trainingSeeds:['bake-train-a01','bake-train-b02','bake-train-c03','bake-train-d04'],
 heldoutSeeds:['bake-blind-e05','bake-blind-f06','bake-blind-g07','bake-blind-h08'],
 generations:2,population:5,coursesPerGeneration:2,ticks:2400,hz:30};
let server,browser;
try{
 await build({configFile:false,root,publicDir:false,
  resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
  build:{outDir:directory,emptyOutDir:true,rollupOptions:{
   input:{qa:resolve(root,'tools/lab/spike/bakeoff.html')}}}});
 server=createServer(async(req,res)=>{
  const path=decodeURIComponent(new URL(req.url,'http://local.invalid').pathname);
  const file=resolve(directory,path.slice(1));
  if(!file.startsWith(directory+sep)){res.writeHead(403).end();return;}
  try{if(!(await stat(file)).isFile())throw Error('not found');
   res.writeHead(200,{'Content-Type':extname(file)==='.js'?'text/javascript':'text/html',
    'Cache-Control':'no-store'}).end(await readFile(file));}
  catch{res.writeHead(404).end();}
 });
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  headless:true,args:['--no-sandbox']});
 const page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.stack||e.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/tools/lab/spike/bakeoff.html`,
  {waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>!!window.__bsbPhase0Bakeoff,{timeout:15000});
 const started=Date.now();
 const result=await page.evaluate(p=>window.__bsbPhase0Bakeoff.run(p),plan);
 const wallMs=Date.now()-started;
 assert.equal(result.kind,'DISPOSABLE_PHASE0_ALGORITHM_BAKEOFF');
 assert.equal(result.phase0GateMet,false);
 assert.equal(result.training.length,8);
 assert.equal(result.heldout.length,4);
 assert.equal(result.noHop.rows.length,4);
 assert.equal(result.reference.rows.length,4);
 for(const row of result.trainingCost){
  assert.equal(row.episodes,20);
  assert.equal(row.plannedEpisodeCap,20);
  assert(row.actualTicks>0&&row.actualTicks<=row.maxScheduledTicks);
 }
 for(const row of result.heldout){
  assert.equal(row.measured.rows.length,4);
  assert(Number.isFinite(row.changeM));
 }
 assert.deepEqual(errors,[]);
 const gitHead=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 const dirty=execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim().length>0;
 const report={sourceHead:gitHead,sourceDirty:dirty,ruleUtcDate:'2026-11-29',
  physics:'Real RunScene, Phaser/Matter, QA-only visual shell',wallMs,
  caveat:'Equal scheduled caps and episode count, NOT equal executed ticks on early crashes; heldout four seeds is exploratory only.',
  ...result};
 if(outPath)await writeFile(outPath,JSON.stringify(report,null,2)+'\n','utf8');
 console.log('PASS_REAL_MATTER_PHASE0_ALGORITHM_BAKEOFF',JSON.stringify({
  sourceHead:gitHead,dirty,wallMs,
  costs:result.trainingCost,
  referenceM:result.reference.meanDistanceM,
  comparisons:result.heldout.map(r=>({name:r.name,heldoutM:r.measured.meanDistanceM,
   changeM:r.changeM,verdict:r.verdict})),
  phase0GateMet:result.phase0GateMet,errors}));
}finally{await browser?.close();if(server)await new Promise(done=>server.close(done));
 await rm(directory,{recursive:true,force:true});}

#!/usr/bin/env node
/** Recreate the stored title motion cue reel from REAL production RunScene,
 * Phaser's Matter fork and GhostRecorder. `--write` only in review workflow;
 * no runtime physics, local player information, or reward authority.
 */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,writeFile,stat,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,extname,sep} from 'node:path';
import {build} from 'vite';
import {chromium} from 'playwright';
import {SIM_REVISION} from '../../src/systems/replay/ruleset.js';
const root=resolve(import.meta.dirname,'../..');
const out=await mkdtemp(join(tmpdir(),'bsb75-reel-'));
const destination=resolve(root,'src/data/attractPhysicsReel.json');
const WRITE=process.argv.length===3&&process.argv[2]==='--write';
if(process.argv.length!==2&&!WRITE)throw TypeError('Run without args to verify or --write to regenerate intentionally');
let server,browser;
try{
 await build({configFile:false,root,publicDir:false,
  resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
  build:{outDir:out,emptyOutDir:true,rollupOptions:{input:{qa:resolve(root,'tools/lab/qa-real-physics.html')}}}});
 server=createServer(async(req,res)=>{
  const uri=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  if(uri==='/favicon.ico'){res.writeHead(204).end();return;}
  const file=resolve(out,uri.slice(1));
  if(!file.startsWith(out+sep)){res.writeHead(403).end();return;}
  try{if(!(await stat(file)).isFile())throw Error('not found');
   res.writeHead(200,{'Content-Type':extname(file)==='.js'?'text/javascript':'text/html',
    'Cache-Control':'no-store'}).end(await readFile(file));}
  catch{res.writeHead(404).end();}
 });
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 browser=await chromium.launch({headless:true,
  executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  args:['--no-sandbox']});
 const page=await browser.newPage({serviceWorkers:'block'}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/tools/lab/qa-real-physics.html`);
 await page.waitForFunction(()=>!!window.__realPhysicsQa);
 const source=await page.evaluate(()=>window.__realPhysicsQa.runPhysicsEpisode({
  seed:'PHYSICS-WORKER-TRICKS',biomeMask:3,policy:'tricks',ticks:400,
  dailyRuleUtcDate:'2026-11-28',collectAttractFrames:true}));
 assert.equal(source.tick,400);assert.equal(source.crashed,false);
 assert.equal(source.recorderFailures,0);
 assert.ok(source.attract.frames.length===100);
 assert.ok(source.attract.inputs.length>5);
 assert.ok(source.attract.frames.some(x=>x[1]>10));
 // Cross-check the INDEPENDENT Node/Chromium/Worker #491 golden, not only
 // the new title reel, so regenerating a reel cannot bless physics drift.
 const original=JSON.parse(await readFile(resolve(root,'tools/lab/qa-real-physics-golden.json'),'utf8'));
 assert.deepEqual(source.checkpoints.map(x=>[x.tick,x.combined]),
  original.find(x=>x.seed===source.seed).checkpoints);
 const reel={format:'bb-title-visual-reel',version:1,simRevision:SIM_REVISION,
  source:'real-RunScene-Matter-GhostRecorder',seed:source.seed,biomeMask:3,
  qaRuleDateUTC:'2026-11-28',tickHz:120,frameEvery:4,endTick:source.tick,
  // These are source-authoritative physics witness hashes used in the #491
  // Node/Chromium/Worker golden. NOT trustworthy proof of a player's run.
  checkpoints:source.checkpoints.map(x=>[x.tick,x.combined]),
  inputs:source.attract.inputs,frames:source.attract.frames};
 assert.deepEqual(errors,[]);
 const json=JSON.stringify(reel,null,1)+'\n';
 if(WRITE)await writeFile(destination,json,'utf8');
 else assert.deepEqual(JSON.parse(await readFile(destination,'utf8')),reel,
  'Title reel drifted from actual current RunScene/Matter. Never overwrite proof blindly.');
 console.log('PASS_TITLE_REEL_REAL_MATTER_PROVENANCE',JSON.stringify({
  mode:WRITE?'generated':'verified',simRevision:SIM_REVISION,
  ticks:source.tick,frames:reel.frames.length,actualInputRows:reel.inputs.length,
  fingerprints:reel.checkpoints.length,bytes:new TextEncoder().encode(json).length}));
}finally{await browser?.close();if(server)await new Promise(done=>server.close(done));
 await rm(out,{recursive:true,force:true});}

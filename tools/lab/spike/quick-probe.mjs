#!/usr/bin/env node
/** Disposable real Phaser/Matter Phase-0 controller gate, no learner yet. */
import {build} from 'vite';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {mkdtemp,readFile,stat,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep,extname} from 'node:path';
const root=resolve(import.meta.dirname,'../../..');
const out=await mkdtemp(join(tmpdir(),'bsb-phase0-spike-'));
let browser,server;
try{
 await build({configFile:false,root,publicDir:false,
  resolve:{alias:[{find:/^phaser$/,replacement:resolve(root,'tools/lab/qa-real-physics-fake-phaser.mjs')}]},
  build:{outDir:out,emptyOutDir:true,rollupOptions:{input:{qa:resolve(root,'tools/lab/spike/index.html')}}}});
 server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  const file=resolve(out,path.slice(1));
  if(!file.startsWith(out+sep)){res.writeHead(403).end();return;}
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
 const seeds=['spike-train-01','spike-train-02','spike-train-03','spike-held-01'];
 for(const seed of seeds){
  for(const [name,weights] of [['no-hop',null],['soon',[-0.2,1,1,0,0,0]],
   ['late',[-1.1,1,1,0,0,0]],['early',[0.8,1,1,0,0,0]]]){
   const result=await page.evaluate(({seed,weights})=>{
    const {runPhysicsEpisode,linearController,neverHop}=window.__labPhase0Spike;
    const controller=weights?linearController(weights):neverHop();
    const report=runPhysicsEpisode({seed,experimentalPad:controller,ticks:2400,dailyRuleUtcDate:'2026-11-29'});
    return {distance:report.distance,tick:report.tick,score:report.score,
     crashed:report.crashed,stats:controller.stats()};
   },{seed,weights});
   console.log('REAL_MATTER_SPIKE',JSON.stringify({seed,name,...result}));
  }
 }
 // Unlike a scripted victory, the policy can mutate the real world ONLY via
 // ordinary player controls. Presentational frame stubbing must not affect it.
 const parity=await page.evaluate(()=>{
  const {runPhysicsEpisode,linearController}=window.__labPhase0Spike;
  const weights=[-1.1,1,1,0,0,0];
  const shown=runPhysicsEpisode({seed:'spike-parity-01',ticks:1600,
   stubRender:false,experimentalPad:linearController(weights),dailyRuleUtcDate:'2026-11-29'});
  const hidden=runPhysicsEpisode({seed:'spike-parity-01',ticks:1600,
   stubRender:true,experimentalPad:linearController(weights),dailyRuleUtcDate:'2026-11-29'});
  if(JSON.stringify(shown)!==JSON.stringify(hidden))
   throw Error('Phase-0 custom policy causes render-on/off parity divergence');
  return {tick:shown.tick,distance:shown.distance,
   fingerprints:shown.checkpoints.map(c=>c.combined)};
 });
 console.log('PASS_SPIKE_RENDER_PARITY',JSON.stringify(parity));
 if(errors.length)throw Error('Page errors: '+errors.join(';'));
}finally{await browser?.close();if(server)await new Promise(done=>server.close(done));await rm(out,{recursive:true,force:true});}

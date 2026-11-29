#!/usr/bin/env node
/** Phase-0 HUMAN inspection only. Serves one local Vite process, opens an
 * EPHEMERAL Chromium context so no real browser account, save or storage is
 * touched. Close the window or Ctrl-C to shut down the server and browser.
 * This is not a remotely hosted public player route or certified training.
 */
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright';
const root=resolve(import.meta.dirname,'../../..');
const port=await new Promise((ok,fail)=>{
 const s=createServer();s.on('error',fail);s.listen(0,'127.0.0.1',()=>{
  const p=s.address().port;s.close(()=>ok(p));});
});
const flags=new Set(process.argv.slice(2));
if([...flags].some(f=>!['--headless'].includes(f)))throw Error('Use only --headless for CI/debug; default opens a visible Chromium window');
let server,browser;
let cleaning=false;
async function cleanup(){
 if(cleaning)return;cleaning=true;
 await browser?.close().catch(()=>{});server?.kill('SIGTERM');
}
process.once('SIGINT',()=>{cleanup().then(()=>process.exit(130));});
process.once('SIGTERM',()=>{cleanup().then(()=>process.exit(143));});
try{
 server=spawn(join(root,'node_modules/.bin/vite'),['--host','127.0.0.1','--port',String(port),'--strictPort'],
  {cwd:root,stdio:['ignore','pipe','pipe'],env:{...process.env,BROWSER:'none'}});
 const url=`http://127.0.0.1:${port}/tools/lab/spike/champion-viewer.html`;
 let running=false;
 for(let i=0;i<250;i++){
  try{if((await fetch(url)).ok){running=true;break;}}catch{}
  if(server.exitCode!==null)break;
  await new Promise(r=>setTimeout(r,100));
 }
 if(!running)throw Error('Vite startup failed');
 browser=await chromium.launch({headless:flags.has('--headless'),
  executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const context=await browser.newContext({viewport:{width:1310,height:815},
  serviceWorkers:'block'});
 const page=await context.newPage();
 page.on('pageerror',e=>console.error('Viewer browser error:',e.message));
 await page.goto(url,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__devChampionViewer?.state()?.ready,null,{timeout:45000});
 console.log('PHASE0_CHAMPION_VIEWER_READY',url,'[private disposable Chromium context]');
 console.log('Use Play / Pause / Step 4 ticks / Restart in this window. No player save data is used.');
 // Unlike a background agent: the foreground launcher owns lifecycle, exits
 // when user closes the temporary browser page.
 await new Promise(done=>page.on('close',done));
}finally{await cleanup();}

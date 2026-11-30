#!/usr/bin/env node
/** #540: actual compiled Vite/Phaser Title, opt-in telemetry and network.
 * No production host spoofing: ?playtest=1 exercises the same upload path.
 */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {join,resolve} from 'node:path';
import {chromium} from 'playwright';

const root=resolve(import.meta.dirname,'../..');
const port=await new Promise((done,reject)=>{
  const s=createServer();s.on('error',reject);
  s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>done(p));});
});
const server=spawn(join(root,'node_modules/.bin/vite'),
  ['preview','--host','127.0.0.1','--port',String(port),'--strictPort'],
  {cwd:root,stdio:['ignore','pipe','pipe']});
let browser;
try{
  let ready=false;
  for(let i=0;i<200;i++){
    try{if((await fetch(`http://127.0.0.1:${port}/`)).ok){ready=true;break;}}catch{}
    if(server.exitCode!==null)break;
    await new Promise(r=>setTimeout(r,80));
  }
  assert.equal(ready,true,'Compiled preview failed to boot');
  browser=await chromium.launch({headless:true,
    executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
    args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});

  const inspect=async(query,expectedUploads)=>{
    const context=await browser.newContext({viewport:{width:960,height:540},serviceWorkers:'block'});
    try{
      const page=await context.newPage(),requests=[],posted=[],errors=[];
      page.on('request',req=>{requests.push(req.url());
        if(req.url().startsWith('https://script.google.com/'))posted.push(JSON.parse(req.postData()||'{}'));
      });
      page.on('pageerror',e=>errors.push(e.message));
      await page.route('https://script.google.com/**',route=>route.fulfill({
        status:200,contentType:'application/json',body:JSON.stringify({ok:true}),
      }));
      await page.goto(`http://127.0.0.1:${port}/${query}`,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.__bbGame?.scene?.isActive?.('TitleScene'),null,{timeout:30000});
      const active=await page.evaluate(()=>!!window.__bbPlaytest);
      if(expectedUploads){
        assert.equal(active,true,'Telemetry should start only with explicit playtest request');
        await page.evaluate(()=>window.__bbPlaytest.flush());
      }else{
        assert.equal(active,false,'Persistent no-telemetry mode unexpectedly active');
      }
      assert.equal(requests.some(x=>x.includes('ipapi.co')) ,false,'Browser leaked IP to ipapi.co');
      assert.equal(posted.length,expectedUploads,'Unexpected collector request count');
      for(const envelope of posted){
        assert.equal(Object.hasOwn(envelope,'geo'),false,'Collector body contains old geo field');
        assert.ok(envelope.events?.some(x=>x.type==='recording_start'));
      }
      assert.deepEqual(errors,[],'Production game emitted a page error');
      return {title:true,collectorRequests:posted.length,geoRequests:0};
    }finally{await context.close();}
  };

  const optedIn=await inspect('?playtest=1',1);
  const optedOut=await inspect('?playtest=0',0);
  console.log('PASS_COMPILED_NO_THIRD_PARTY_IP_GEO',JSON.stringify({optedIn,optedOut}));
}finally{await browser?.close();server.kill('SIGTERM');}

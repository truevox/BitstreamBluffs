#!/usr/bin/env node
/**
 * Browser-level smoke test for the exact-source physical-device benchmark page.
 * Validates measurement wiring only; it does not certify Chromebook performance.
 */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {preview} from 'vite';
import {chromium} from 'playwright';

const root=process.cwd();
const dist=path.resolve(root,process.env.BSB_PULP_DIST||'dist');
const sourceSha=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
const html=await readFile(path.join(dist,'pulp-camera-benchmark.html'),'utf8');
const stamped=html.match(/const SOURCE_SHA = '([0-9a-f]{40})';/);
assert.ok(stamped,'production benchmark page must contain a full source SHA');
assert.equal(stamped[1],sourceSha,'benchmark must identify the exact source commit built by CI');

const server=await preview({root,base:'/',build:{outDir:dist},
  preview:{host:'127.0.0.1',port:0,strictPort:true,open:false}});
let browser;
try{
  const port=server.httpServer.address().port;
  browser=await chromium.launch({headless:true,
    executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,
    args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-webgl']});
  const page=await browser.newPage({viewport:{width:540,height:343}});
  const pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(String(error)));
  await page.goto(`http://127.0.0.1:${port}/pulp-camera-benchmark.html`,
    {waitUntil:'domcontentloaded'});
  // A real returning player's data must not be altered by measuring the
  // camera. Seed all three web-storage surfaces and a real IndexedDB row
  // BEFORE running the four normal production gameplay instances.
  const pristine=await page.evaluate(async()=>{
    localStorage.setItem('__bbPulpQaExistingSave','keep-local');
    sessionStorage.setItem('__bbPulpQaExistingSession','keep-session');
    document.cookie='bbPulpQaExistingCookie=keep-cookie; path=/';
    const db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open('__bbPulpQaExistingIndexedDb',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('data');
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
    await new Promise((resolve,reject)=>{
      const tx=db.transaction('data','readwrite');
      tx.objectStore('data').put('keep-indexeddb','proof');
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
    });
    db.close();
    const all=storage=>Array.from({length:storage.length},(_,i)=>{
      const key=storage.key(i);return [key,storage.getItem(key)];
    }).sort((a,b)=>a[0].localeCompare(b[0]));
    const databases=await indexedDB.databases();
    return {local:all(localStorage),session:all(sessionStorage),cookies:document.cookie,
      databases:databases.map(x=>[x.name,x.version]).sort((a,b)=>a[0].localeCompare(b[0]))};
  });
  await page.locator('#run').click();
  await page.waitForFunction(()=>{
    const status=document.getElementById('status')?.textContent||'';
    return status.startsWith('Complete:')||status.startsWith('Benchmark failed:');
  },null,{timeout:150000});
  const status=await page.locator('#status').textContent();
  assert.ok(status.startsWith('Complete:'),`benchmark UI failed: ${status}`);
  const report=JSON.parse(await page.locator('#json').textContent());
  assert.equal(report.sourceSha,sourceSha);
  assert.equal(report.reports.length,4);
  assert.deepEqual(report.reports.map(x=>x.mode),['original','drone','drone','original']);
  assert.deepEqual(report.reports.map(x=>x.trial),[1,2,3,4]);
  assert.equal(report.protocol.trialsPerMode,2);
  assert.equal(report.aggregates.length,2);
  assert.deepEqual(report.aggregates.map(x=>x.mode),['original','drone']);
  assert.ok(report.aggregates.every(x=>x.trials===2&&x.frames>=240));
  for(const sample of report.reports){
    assert.equal(sample.sourceSha,sourceSha);
    assert.ok(['game_over','duration_limit'].includes(sample.stopReason));
    assert.ok(sample.frames>=120,`${sample.mode}: insufficient raw RunScene intervals`);
    assert.equal(sample.frameIntervalMs.count,sample.frames);
    assert.equal(sample.updateCalls,sample.frames+1);
    assert.equal(sample.phaserSmoothedDeltaMs.count,sample.updateCalls);
    assert.equal(sample.runUpdateWorkMs.count,sample.updateCalls);
    assert.ok(sample.cameraWorkMs.count>0);
    assert.ok(sample.measuredWallDurationMs>5000&&sample.measuredWallDurationMs<15000);
    assert.ok(sample.frameIntervalMs.mean>0);
    assert.ok(sample.phaserSmoothedDeltaMs.mean>0);
    assert.ok(sample.device.userAgent);
    assert.ok('chromeOsDetected' in sample.device);
    assert.ok('model' in sample.device);
    assert.ok('chromeOsVersion' in sample.device);
  }
  for(const sample of report.reports)
    assert.equal(sample.storageIsolation,'per-trial-memory-only','unisolated game trial');
  const after=await page.evaluate(async()=>{
    const all=storage=>Array.from({length:storage.length},(_,i)=>{
      const key=storage.key(i);return [key,storage.getItem(key)];
    }).sort((a,b)=>a[0].localeCompare(b[0]));
    const databases=await indexedDB.databases();
    const db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open('__bbPulpQaExistingIndexedDb',1);
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
    const idb=await new Promise((resolve,reject)=>{
      const req=db.transaction('data','readonly').objectStore('data').get('proof');
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
    db.close();
    return {local:all(localStorage),session:all(sessionStorage),cookies:document.cookie,
      databases:databases.map(x=>[x.name,x.version]).sort((a,b)=>a[0].localeCompare(b[0])),
      indexedDbValue:idb};
  });
  assert.deepEqual({...after,indexedDbValue:undefined},
    {...pristine,indexedDbValue:undefined},"benchmark modified the viewer's existing web storage");
  assert.equal(after.indexedDbValue,'keep-indexeddb','benchmark changed existing IndexedDB content');
  assert.deepEqual(pageErrors,[],'device benchmark emitted browser errors');
  console.log('PASS_PULP_DEVICE_BENCHMARK_BROWSER',JSON.stringify({sourceSha,
    reports:report.reports.map(x=>({mode:x.mode,trial:x.trial,frames:x.frames,
      rawFrameP95Ms:x.frameIntervalMs.p95,phaserSmoothedP95Ms:x.phaserSmoothedDeltaMs.p95,
      runUpdateP95Ms:x.runUpdateWorkMs.p95,cameraP95Ms:x.cameraWorkMs.p95,
      measuredWallDurationMs:x.measuredWallDurationMs,stopReason:x.stopReason})),
    aggregates:report.aggregates.map(x=>({mode:x.mode,trials:x.trials,frames:x.frames,rawFrameP95Ms:x.frameIntervalMs.p95,rawFrameP99Ms:x.frameIntervalMs.p99})),
    note:'instrumentation smoke test only; physical Chromebook evidence waived by owner for this iteration; storage fully isolated'}));
}finally{
  if(browser)await browser.close();
  await server.close();
}

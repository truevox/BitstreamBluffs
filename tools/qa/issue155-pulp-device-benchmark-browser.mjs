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
  assert.deepEqual(pageErrors,[],'device benchmark emitted browser errors');
  console.log('PASS_PULP_DEVICE_BENCHMARK_BROWSER',JSON.stringify({sourceSha,
    reports:report.reports.map(x=>({mode:x.mode,trial:x.trial,frames:x.frames,
      rawFrameP95Ms:x.frameIntervalMs.p95,phaserSmoothedP95Ms:x.phaserSmoothedDeltaMs.p95,
      runUpdateP95Ms:x.runUpdateWorkMs.p95,cameraP95Ms:x.cameraWorkMs.p95,
      measuredWallDurationMs:x.measuredWallDurationMs,stopReason:x.stopReason})),
    aggregates:report.aggregates.map(x=>({mode:x.mode,trials:x.trials,frames:x.frames,rawFrameP95Ms:x.frameIntervalMs.p95,rawFrameP99Ms:x.frameIntervalMs.p99})),
    note:'instrumentation smoke test only; physical Chromebook acceptance remains outstanding'}));
}finally{
  if(browser)await browser.close();
  await server.close();
}

#!/usr/bin/env node
/** #71: full real Matter capture plus TWO independent exact-state/fatal
 * replays. This remains a local QA receipt, never a ranked player result.
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {PILOT,PILOT_KEYS,driveHandsOff,assertHandsOffCapture,
 pilotWithinDeadline} from './hands-off-pilot.js';
import {runCrashBrief} from './benchmark-replay.mjs';
import {evaluateCompletedChallenges} from './constraint-challenge-verdicts.mjs';

const root=new URL('../../',import.meta.url).pathname;
const expected=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
assert.match(expected,/^[a-f0-9]{40}$/);
let vite,browser;
async function gameTrial(url,tape){
 const context=await browser.newContext({viewport:{width:960,height:540},serviceWorkers:'block'});
 let closing=false,errors=[];
 try{
  await context.route('**/*',async route=>{
   try{
    const u=new URL(route.request().url());
    if(u.origin!==url.origin||!['GET','HEAD'].includes(route.request().method())){
     await route.abort();return;
    }
    const res=await route.fetch({maxRedirects:0});
    if(res.status()>=300&&res.status()<400)await route.abort();
    else await route.fulfill({response:res});
   }catch(e){if(!closing)errors.push(String(e));await route.abort().catch(()=>{});}
  });
  await context.routeWebSocket('**/*',async ws=>{await ws.close();});
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(String(e)));
  await page.clock.setFixedTime(new Date(PILOT.calendarUtc));
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction((title)=>window.__bbGame?.scene.isActive(title),PILOT_KEYS.title);
  const out=await pilotWithinDeadline(page.evaluate(driveHandsOff,
   {pilot:PILOT,keys:PILOT_KEYS,tape}),90000);
  if(errors.length)throw new Error('Browser game or network error during constraint capture');
  return out;
 }finally{closing=true;await context.close();}
}
try{
 vite=await createServer({server:{host:'127.0.0.1',port:0,strictPort:true}});
 await vite.listen();
 const url=new URL(`http://127.0.0.1:${vite.httpServer.address().port}/`);
 browser=await chromium.launch({headless:true,args:[
  '--no-sandbox','--enable-webgl','--ignore-gpu-blocklist','--use-gl=angle',
  '--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const original=await gameTrial(url,null);
 const tape=assertHandsOffCapture(original);
 console.log('NATIVE_CAPTURE_OK',JSON.stringify({fatalTick:original.crash.tick,
  actualDistanceM:original.crash.distanceM,claimedMaxDistanceM:tape.distanceM,checkpoints:tape.checkpoints.length}));
 const playback=await gameTrial(url,tape);
 assert.equal(playback.tape,null,'Replay cannot write a new tape');
 assert.equal(playback.savedDuringPlayback,false,'Replay cannot affect user runs or ghosts');
 assert.equal(playback.desynced,false,'Replay cannot desync');
 assert.equal(playback.checked,tape.checkpoints.length);
 assert.deepEqual(playback.crash,original.crash,'Natural crash and actual measured distance must match');
 console.log('INDEPENDENT_NATIVE_PLAYBACK_OK',JSON.stringify({tick:playback.crash.tick,
  replayedDistanceM:playback.crash.distanceM,checkpoints:playback.checked}));
 // Re-run the EXACT same actual 120Hz recorded scene in two OTHER entirely
 // empty Chromium contexts, verifying exact checkpoint state and fatal event.
 const {replay}=await runCrashBrief(browser,url,tape,2);
 console.log('TWO_MORE_FRESH_REPLAYS_OK',JSON.stringify(replay));
 const result=evaluateCompletedChallenges(tape,{replay,
  physicalDistanceM:playback.crash.distanceM,assertedSourceCommit:expected});
 assert.equal(result.rules.length,3);
 assert(result.rules.every(r=>r.completion===true),
  'Pilot must genuinely complete each of the three constraints');
 assert.equal(result.ranked,false);
 assert.equal(result.storageWrites,0);
 assert.equal(result.playerReward,false);
 assert.equal(result.officialDaily,false);
 console.log('PASS_GENUINE_COMPLETED_LOCAL_CONSTRAINT_CHALLENGES',JSON.stringify({
  ...result,sourceProof:'real native Matter crash, original source recorder, 3 verified independent replays',
  approval:'NOT a ranked, public, user-authenticated or rewardable challenge result'}));
}catch(e){
 console.error('FAIL_CONSTRAINT_PHYSICAL_REPLAY_GATE',e.message);
 process.exitCode=1;
}finally{
 if(browser)await browser.close();
 if(vite)await vite.close();
}

#!/usr/bin/env node
/** #83: real compiled-game Chromium Title -> modal -> Run -> Game Over.
 * Date is pinned in disposable context BEFORE page boot; no user data.
 * Never activates rewards, new physics, Steam, or public authority.
 */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright';
import {todayCardDesc} from '../src/ui/TitleLayout.js';

const root=resolve(import.meta.dirname,'..');
const port=await new Promise((yes,no)=>{
 const s=createServer();s.on('error',no);s.listen(0,'127.0.0.1',()=>{
  const p=s.address().port;s.close(()=>yes(p));});
});
const vite=spawn(join(root,'node_modules/.bin/vite'),['--host','127.0.0.1',
 '--port',String(port),'--strictPort'],{cwd:root,stdio:'ignore',env:{...process.env,BROWSER:'none'}});
const url=`http://127.0.0.1:${port}/`;
let browser;
const errors=[];
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function pinnedPage(date){
 const ctx=await browser.newContext({viewport:{width:960,height:540},serviceWorkers:'block'});
 const page=await ctx.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(iso=>{
  const D=Date,t=D.parse(iso);
  class PinnedDate extends D{
   constructor(...args){super(...(args.length?args:[t]));}
   // Phaser and browser timers still need real monotonic wall time. Only
   // no-argument Date() is pinned for deterministic UTC Daily selection.
   static now(){return D.now();}
  }
  window.Date=PinnedDate;
 },date);
 await page.goto(url,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__bbGame?.scene?.getScene('TitleScene')?.sys?.isActive(),
  null,{timeout:40000});
 return {ctx,page};
}
try{
 let online=false;
 for(let i=0;i<250;i++){
  try{if((await fetch(url)).ok){online=true;break;}}catch{}
  if(vite.exitCode!==null)break;
  await wait(100);
 }
 assert.ok(online,'Vite startup failed');
 browser=await chromium.launch({headless:true,
  executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader',
   '--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const {ctx,page}=await pinnedPage('2026-11-30T12:00:00.000Z');
 const title=await page.evaluate(()=>{
  const s=window.__bbGame.scene.getScene('TitleScene');
  return {date:s.daily.dateKey,seed:s.daily.seed,rule:s.daily.rule.id,
   headline:s.dailyHeadText.main.text,desc:s.dailyDesc,
   // #494: the DAILY RUN row has no sub-label; the event name is the big line of the TODAY card.
   eventName:s.dailyRuleText?.main?.text};
 });
 assert.deepEqual(title,{date:'2026-11-30',seed:'daily-2026-11-30',
  rule:'slickLines',headline:'DAILY EVENT',desc:'PERFORM 3 DISTINCT STUNTS',
  eventName:'TRICK TRIO'});
 console.log('REAL_TITLE_EVENT_GOAL_AND_EXISTING_RULE_PASS',title);
 await page.keyboard.press('ArrowDown');
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>window.__bbGame.scene.getScene('TitleScene')?.view?.constructor?.name==='DailyModesView',null,{timeout:10000});
 const modal=await page.evaluate(()=>{
  const s=window.__bbGame.scene.getScene('TitleScene');
  return {strings:s.view.panel.list.map(x=>x?.main?.text||'').filter(Boolean),
   lanes:s.view.menu.items.map(x=>x.label)};
 });
 assert.ok(modal.strings.some(x=>x.includes('EVENT: TRICK TRIO')));
 assert.ok(modal.strings.some(x=>x.includes('GOAL: PERFORM 3 DISTINCT STUNTS')));
 assert.deepEqual(modal.lanes,['DAILY CLASSIC','DAILY DRAFT',
  'BUILD / REBUILD DRAFT','DAILY DRAFT BOARD']);
 console.log('REAL_MODAL_BOTH_OFFICIAL_LANES_AND_NONREWARD_EVENT_PASS',modal);
 // Real MenuInput suppresses an accidental second Enter immediately after
 // opening a modal. Allow its deliberate-input guard to expire.
 await page.waitForTimeout(400);
 await page.keyboard.press('Enter',{delay:75});
 await page.waitForTimeout(500);
 console.log('POST_MODAL_CONFIRM_STATE',await page.evaluate(()=>({
  active:window.__bbGame.scene.getScenes(true).map(s=>s.scene.key),
  titleStarting:window.__bbGame.scene.getScene('TitleScene').starting,
  modal:window.__bbGame.scene.getScene('TitleScene').view?.constructor?.name,
 })));
 await page.waitForFunction(()=>window.__bbGame.scene.getScene('RunScene')?.sys?.isActive(),null,{timeout:16000});
 const playing=await page.evaluate(()=>{
  const r=window.__bbGame.scene.getScene('RunScene');
  return {seed:r.registry.get('seed'),biomeMask:r.registry.get('biomeMask'),
   ruleId:r.dailyRuleId,dailyOfficial:r.dailyOfficial,dailyMode:r.dailyMode};
 });
 assert.equal(playing.seed,'daily-2026-11-30');
 assert.equal(playing.biomeMask,8);
 assert.equal(playing.dailyOfficial,true);
 assert.equal(playing.dailyMode,'classic');
 assert.equal(playing.ruleId,'slickLines');
 console.log('REAL_OFFICIAL_GAME_RULE_SEED_MASK_UNCHANGED_PASS',playing);
 const record=await page.evaluate(()=>{
  const g=window.__bbGame,r=g.scene.getScene('RunScene');
  g.loop.stop();
  r.bsod.wallX=r.sled.body.bounds.min.x+12;
  r.bsod.wallSpeedPxS=10000;
  g.headlessStep(8000,16.67);g.headlessStep(8017,16.67);
  return g.registry.get('lastRecord');
 });
 assert.ok(record&&record.seed==='daily-2026-11-30'&&record.dailyOfficial);
 assert.ok(record.ledgerHash&&record.ledgerHash.length===8);
 // Scene wipe, game-over construction and final leaderboard all need
 // actual frame progression after GameLoop.stop() (same as Draft CI smoke).
 // The run-to-Game-Over hand-off is now a scene wipe (P3): step until GameOver is really active (bounded), not a fixed 32 frames.
 for(let i=0;i<400;i++){
  if(await page.evaluate(i=>{const g=window.__bbGame;g.headlessStep(9000+i*50,50);return !!g.scene.getScene('GameOverScene')?.sys?.isActive();},i))break;
 }
 console.log('POST_FATAL_SCENE_STATE',await page.evaluate(()=>({
  active:window.__bbGame.scene.getScenes(true).map(s=>s.scene.key),
  cause:window.__bbGame.registry.get('lastRecord')?.cause,
 })));
 await page.waitForFunction(()=>window.__bbGame.scene.getScene('GameOverScene')?.sys?.isActive(),null,{timeout:15000});
 const over=await page.evaluate(()=>{
  const s=window.__bbGame.scene.getScene('GameOverScene');
  return {seed:s.rec.seed,rule:s.rec.dailyRuleId,
   // #495: the event outcome rides the header context line (`s.rule`); the LEDGER panel keeps the rest of the report.
   ledger:[s.rule?.main?.text,...s.right.list.map(x=>x?.main?.text)].filter(Boolean),
   rawTricks:s.rec.tricks};
 });
 assert.equal(over.seed,'daily-2026-11-30');
 assert.equal(over.rule,'slickLines');
 assert.ok(over.ledger.some(x=>x.includes('TRICK TRIO RETRY')),
  'Actual Game Over must display honest event outcome without credits');
 console.log('REAL_GAMEOVER_EVENT_LOCAL_RETRY_NO_RANK_CHANGE_PASS',over);
 await ctx.close();
 // No curated event on earlier dates; original Daily presentation stays intact.
 const normal=await pinnedPage('2026-11-29T12:00:00.000Z');
 const fallback=await normal.page.evaluate(()=>{
  const s=window.__bbGame.scene.getScene('TitleScene');
  return {date:s.daily.dateKey,headline:s.dailyHeadText.main.text,
   desc:s.dailyDesc,rule:{id:s.daily.rule.id,description:s.daily.rule.description}};
 });
 assert.equal(fallback.headline,'TODAY'); // #494: the non-event card header is TODAY (was DAILY PATCH)
 // The card shows the rule's own text, or its short card form when the full one would not fit (TitleLayout TODAY_SHORT_DESC).
 assert.equal(fallback.desc,todayCardDesc(fallback.rule));
 console.log('REAL_OLD_DATE_FALLS_BACK_TO_UNCHANGED_DAILY_PASS',fallback);
 await normal.ctx.close();
 assert.deepEqual(errors,[]);
 console.log('REAL_BROWSER_THEMED_DAILY_SMOKE_PASS');
}finally{
 await browser?.close().catch(()=>{});
 vite.kill('SIGTERM');
}

#!/usr/bin/env node
/** The ACTUAL Vite production bundle/Phaser TitleScene and RunScene.
 * Proves the source-locked attract demo, one-gesture unranked handoff,
 * live input on keyboard/touch/gamepad, and zero player progression writes.
 */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright';
import {SIM_REVISION} from '../../src/systems/replay/ruleset.js';

const root=resolve(import.meta.dirname,'../..');
const port=await new Promise((resolvePort,reject)=>{
	const s=createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{
		const p=s.address().port;s.close(()=>resolvePort(p));
	});
});
const server=spawn(join(root,'node_modules/.bin/vite'),[
	'preview','--host','127.0.0.1','--port',String(port),'--strictPort'
],{cwd:root,stdio:['ignore','pipe','pipe']});
let browser;

async function waitForTitle(page){
	await page.goto(`http://127.0.0.1:${port}/`,{waitUntil:'domcontentloaded'});
	await page.waitForFunction(()=>window.__bbGame?.scene?.isActive?.('TitleScene'),null,{timeout:30000});
	// The source-locked demo is withheld until the asynchronous one-use save
	// inspection completes. Do not simulate 20s idle before that gate resolves.
	await page.waitForFunction(()=>typeof window.__bbGame?.scene?.getScene?.('TitleScene')?._suspendStatus==='string',null,{timeout:15000});
}
async function enterAttract(page){
	const state=await page.evaluate(()=>{
		const g=window.__bbGame,s=g.scene.getScene('TitleScene');
		if(!s.attract)s._enterAttract();
		return {attract:s.attract,suspendStatus:s._suspendStatus,button:!!s.attractDemoButton,
			buttonVisible:!!s.attractDemoButton?.visible,
			buttonDisabled:!!s.attractDemoButton?.disabled,
			runActive:g.scene.isActive('RunScene')};
	});
	assert.deepEqual(state,{attract:true,suspendStatus:'empty',button:true,buttonVisible:true,buttonDisabled:false,runActive:false});
}
async function installNoSaveWatch(page){
	await page.evaluate(()=>{
		const g=window.__bbGame,store=g.registry.get('saveStore');
		if(!store||typeof store.saveRun!=='function')throw Error('SaveStore.saveRun unavailable');
		window.__bbDemoWrites=[];
		const original=store.saveRun;
		store.saveRun=function(...args){window.__bbDemoWrites.push(args[0]);return original.apply(this,args);};
		window.__bbDemoBefore={
			lastRecord:g.registry.get('lastRecord'),
			lastAwards:g.registry.get('lastAwards'),
			lastGhostTape:g.registry.get('lastGhostTape'),
			profile:JSON.stringify(g.registry.get('profile')??null),
		};
	});
}
async function waitForLiveDemo(page){
	try {
		await page.waitForFunction(()=>{
			const g=window.__bbGame,r=g?.scene?.getScene('RunScene');
			return g?.scene?.isActive?.('RunScene') && r?.takeover?.phase==='live' && r?._leaving===false && !!r?.ghostRecorder;
		},null,{timeout:15000});
	} catch (error) {
		const state=await page.evaluate(()=>{
			const g=window.__bbGame,s=g?.scene?.getScene('TitleScene'),r=g?.scene?.getScene('RunScene');
			return {titleActive:g?.scene?.isActive?.('TitleScene'),runActive:g?.scene?.isActive?.('RunScene'),
				titleAttract:s?.attract,titleStarting:s?.starting,runPhase:r?.takeover?.phase,runTick:r?.simClock?.tick,runLeaving:r?._leaving,
				runAbort:r?.takeover?.abort,runCrashed:r?.crashed,crashInfo:r?.crashInfo,pendingCrash:r?.pendingCrash,
				dailyRuleId:r?.dailyRuleId,seed:r?.seed,biomeMask:r?.biomeMask,
				replayDailyRule:r?._replayTape?.dailyRuleId,replayDailyRuleSource:r?._replayTape?.dailyRuleSource,
				replayTapeEnd:r?._replayTape?.endTick,notice:g?.registry?.get?.('takeoverNotice')};
		});
		throw new Error(`Playable demo failed to enter live state: ${JSON.stringify(state)} (${error.message})`);
	}
	return page.evaluate(()=>{
		const g=window.__bbGame,r=g.scene.getScene('RunScene'),router=g.registry.get('inputRouter');
		return {
			titleActive:g.scene.isActive('TitleScene'),
			runActive:g.scene.isActive('RunScene'),
			phase:r.takeover?.phase,
			source:r.takeover?.descriptor?.source,
			tick:r.simClock?.tick,
			target:r.takeover?.targetTick,
			liveFromTick:r.takeover?.liveFromTick,
			unranked:r.unrankedPractice,
			dailyOfficial:r.dailyOfficial,
			ghostRecorder:!!r.ghostRecorder,
			hasRealWorld:!!r.terrain&&!!r.sled&&!!r.matter?.world,
			triggerKeyDown:router.keysDown.size,
			triggerHopHeld:router.pad.state.hop,
			triggerHopEdge:router.pad.state.pressed.hop,
			triggerConfirmEdge:router.pad.state.pressed.confirm,
		};
	});
}
async function endDemoAndAssertNoSave(page){
	await page.evaluate(()=>{
		const g=window.__bbGame,r=g.scene.getScene('RunScene');
		if(!r?.endTakeover?.('quit'))throw Error(`could not end live attract takeover: ${JSON.stringify({active:g.scene.isActive('RunScene'),phase:r?.takeover?.phase,tick:r?.simClock?.tick,leaving:r?._leaving,crashed:r?.crashed,source:r?.takeover?.descriptor?.source})}`);
	});
	await page.waitForFunction(()=>window.__bbGame?.scene?.isActive?.('TakeoverEndScene'),null,{timeout:10000});
	return page.evaluate(()=>{
		const g=window.__bbGame,before=window.__bbDemoBefore;
		return {
			saveRunCalls:window.__bbDemoWrites.length,
			lastRecordUnchanged:g.registry.get('lastRecord')===before.lastRecord,
			lastAwardsUnchanged:g.registry.get('lastAwards')===before.lastAwards,
			lastGhostTapeUnchanged:g.registry.get('lastGhostTape')===before.lastGhostTape,
			profileUnchanged:JSON.stringify(g.registry.get('profile')??null)===before.profile,
			memoryOnlyTakeoverTape:!!g.registry.get('lastTakeoverTape'),
			endSceneActive:g.scene.isActive('TakeoverEndScene'),
		};
	});
}
async function buttonPoint(page){
	return page.evaluate(()=>{
		const g=window.__bbGame,s=g.scene.getScene('TitleScene'),b=s.attractDemoButton;
		const box=b.getBounds(),canvas=g.canvas.getBoundingClientRect();
		const sx=canvas.width/g.config.width,sy=canvas.height/g.config.height;
		return {x:canvas.left+((box.left+box.right)/2)*sx,y:canvas.top+((box.top+box.bottom)/2)*sy};
	});
}

try{
	let ready=false;
	for(let i=0;i<220;i++){
		try{if((await fetch(`http://127.0.0.1:${port}/`)).ok){ready=true;break;}}catch{}
		if(server.exitCode!==null)break;
		await new Promise(ok=>setTimeout(ok,80));
	}
	assert.equal(ready,true,'compiled Vite preview did not start');
	browser=await chromium.launch({headless:true,
		executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),
		args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});

	// Keyboard path: preserve the existing non-demo wake swallow, then explicitly start the real demo.
	const context=await browser.newContext({viewport:{width:960,height:540},serviceWorkers:'block'});
	const page=await context.newPage(),errors=[];
	page.on('pageerror',e=>errors.push(e.stack||e.message));
	await waitForTitle(page);
	const first=await page.evaluate(()=>{
		const g=window.__bbGame,s=g.scene.getScene('TitleScene');
		if(s.attract||s.starting||!s.backdrop)throw Error('Wrong real Title initial state');
		s.lastInputAt=s.time.now-21000;
		s._updateAttract(s.time.now,false);
		const reel=s.backdrop.physicsAttract?.reel;
		if(!reel||reel.frames.length!==100)throw Error('Actual physics reel did not enter');
		return {attract:s.attract,starting:s.starting,hasReel:s.backdrop.hasPhysicsAttractReel(),
			firstTick:reel.frames[0][0],dataFormat:reel.format,simRevision:reel.simRevision,
			titleRunActive:g.scene.isActive('RunScene'),playButton:!!s.attractDemoButton};
	});
	assert.deepEqual(first,{attract:true,starting:false,hasReel:true,firstTick:4,
		dataFormat:'bb-title-visual-reel',simRevision:SIM_REVISION,titleRunActive:false,playButton:true});
	const before=await page.evaluate(()=>{
		const s=window.__bbGame.scene.getScene('TitleScene'),r=s.backdrop.riderParts?.[0]||s.backdrop.riderG;
		return {angle:r.rotation,x:r.x,y:r.y,reduced:s.backdrop.reduced,titleNow:s.time.now,attractStart:s.backdrop.physicsAttract?.startMs};
	});
	// Rendering under software WebGL can miss a specific 520ms sample; assert
	// actual movement, not an arbitrary wall-clock snapshot.
	await page.waitForFunction(({angle,y})=>{
		const s=window.__bbGame?.scene?.getScene('TitleScene'),r=s?.backdrop?.riderParts?.[0]||s?.backdrop?.riderG;
		return !!r && r.rotation!==angle && r.y!==y;
	},before,{timeout:10000,polling:60});
	const after=await page.evaluate(()=>{
		const s=window.__bbGame.scene.getScene('TitleScene'),r=s.backdrop.riderParts?.[0]||s.backdrop.riderG;
		return {angle:r.rotation,x:r.x,y:r.y,reel:s.backdrop.hasPhysicsAttractReel(),
			stillTitle:s.game.scene.isActive('TitleScene'),stillNoRun:!s.game.scene.isActive('RunScene')};
	});
	assert.equal(after.reel,true);assert.equal(after.stillTitle,true);assert.equal(after.stillNoRun,true);
	assert.notEqual(before.angle,after.angle,`physics-derived rider angle did not animate: ${JSON.stringify({before,after})}`);
	assert.notEqual(before.y,after.y,'physics-derived rider altitude did not animate');
	await page.keyboard.press('ArrowUp');
	const woken=await page.evaluate(()=>{
		const s=window.__bbGame.scene.getScene('TitleScene');
		return {attract:s.attract,hasReel:s.backdrop.hasPhysicsAttractReel(),
			starting:s.starting,stillTitle:s.game.scene.isActive('TitleScene'),
			stillNoRun:!s.game.scene.isActive('RunScene')};
	});
	assert.deepEqual(woken,{attract:false,hasReel:false,starting:false,stillTitle:true,stillNoRun:true},
		'ordinary wake input must still be swallowed and must not start a run');

	// Explicit PLAY DEMO via keyboard. Hold Space through the intro to prove the handoff clears it.
	await enterAttract(page);
	await installNoSaveWatch(page);
	await page.keyboard.down('Space');
	const keyboardLive=await waitForLiveDemo(page);
	assert.equal(keyboardLive.titleActive,false);
	assert.equal(keyboardLive.runActive,true);
	assert.equal(keyboardLive.phase,'live');
	assert.equal(keyboardLive.source,'attract-demo');
	assert.equal(keyboardLive.tick,240);
	assert.equal(keyboardLive.target,240);
	assert.equal(keyboardLive.liveFromTick,240);
	assert.equal(keyboardLive.unranked,true);
	assert.equal(keyboardLive.dailyOfficial,false);
	assert.equal(keyboardLive.ghostRecorder,true);
	assert.equal(keyboardLive.hasRealWorld,true);
	await page.keyboard.up('Space');
	assert.equal(keyboardLive.triggerHopHeld,false,'PLAY gesture leaked into live hop');
	assert.equal(keyboardLive.triggerHopEdge,false,'PLAY gesture leaked a hop edge');
	assert.equal(keyboardLive.triggerConfirmEdge,false,'PLAY gesture leaked a confirm edge');

	// A separate live control is accepted after handoff (KeyA = air brake in Tricks Right).
	await page.keyboard.down('KeyA');
	try{
		await page.waitForFunction(()=>window.__bbGame.registry.get('inputRouter').pad.state.airBrake===true,
			null,{timeout:3000});
	}catch(error){
		const state=await page.evaluate(()=>{
			const g=window.__bbGame,r=g.scene.getScene('RunScene'),i=g.registry.get('inputRouter');
			return {active:g.scene.isActive('RunScene'),phase:r.takeover?.phase,tick:r.simClock?.tick,crashed:r.crashed,
				enabled:i.enabled,runActive:i.runActive,keysDown:[...i.keysDown],airBrake:i.pad.state.airBrake};
		});
		throw new Error(`Post-handoff KeyA rejected ${JSON.stringify(state)}: ${error.message}`);
	}
	const liveControl=await page.evaluate(()=>{
		const g=window.__bbGame,r=g.scene.getScene('RunScene'),router=g.registry.get('inputRouter');
		return {phase:r.takeover.phase,tick:r.simClock.tick,airBrake:router.pad.state.airBrake,
			unranked:r.unrankedPractice};
	});
	assert.equal(liveControl.phase,'live');assert.equal(liveControl.airBrake,true);assert.equal(liveControl.unranked,true);
	await page.keyboard.up('KeyA');
	const noSave=await endDemoAndAssertNoSave(page);
	assert.deepEqual(noSave,{saveRunCalls:0,lastRecordUnchanged:true,lastAwardsUnchanged:true,
		lastGhostTapeUnchanged:true,profileUnchanged:true,memoryOnlyTakeoverTape:true,endSceneActive:true});
	// Retrying from the unranked end screen must retain attract provenance, never become a human run.
	await page.evaluate(()=>window.__bbGame.scene.getScene('TakeoverEndScene').retry());
	const keyboardRetry=await waitForLiveDemo(page);
	assert.equal(keyboardRetry.source,'attract-demo');
	assert.equal(keyboardRetry.liveFromTick,240);
	assert.equal(keyboardRetry.unranked,true);
	const retryNoSave=await endDemoAndAssertNoSave(page);
	assert.equal(retryNoSave.saveRunCalls,0);
	assert.equal(retryNoSave.lastRecordUnchanged,true);
	assert.equal(retryNoSave.lastAwardsUnchanged,true);
	assert.equal(retryNoSave.profileUnchanged,true);
	await context.close();

	// Touch/pointer path: the explicit PLAY DEMO button, not the full-screen wake catcher, receives the tap.
	const touchContext=await browser.newContext({viewport:{width:960,height:540},hasTouch:true,serviceWorkers:'block'});
	const touchPage=await touchContext.newPage();touchPage.on('pageerror',e=>errors.push(e.stack||e.message));
	await waitForTitle(touchPage);await enterAttract(touchPage);
	await installNoSaveWatch(touchPage);
	const point=await buttonPoint(touchPage);
	await touchPage.touchscreen.tap(point.x,point.y);
	const touchLive=await waitForLiveDemo(touchPage);
	assert.equal(touchLive.phase,'live');assert.equal(touchLive.source,'attract-demo');
	assert.equal(touchLive.unranked,true);assert.equal(touchLive.hasRealWorld,true);
	const touchNoSave=await endDemoAndAssertNoSave(touchPage);
	assert.equal(touchNoSave.saveRunCalls,0);assert.equal(touchNoSave.lastRecordUnchanged,true);
	assert.equal(touchNoSave.memoryOnlyTakeoverTape,true);
	await touchContext.close();

	// Gamepad A path: keep the button physically held through handoff; it must stay released until a fresh press.
	const padContext=await browser.newContext({viewport:{width:960,height:540},serviceWorkers:'block'});
	const padPage=await padContext.newPage();padPage.on('pageerror',e=>errors.push(e.stack||e.message));
	await waitForTitle(padPage);await enterAttract(padPage);
	await installNoSaveWatch(padPage);
	await padPage.evaluate(()=>{
		const buttons=Array.from({length:16},()=>({pressed:false,value:0}));
		const pad={connected:true,index:0,mapping:'standard',id:'QA attract pad',buttons,axes:[0,0,0,0],timestamp:0};
		Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]});
		window.__qaAttractPad=pad;
		window.__qaAttractPad.buttons[0]={pressed:true,value:1};
	});
	const padLive=await waitForLiveDemo(padPage);
	assert.equal(padLive.phase,'live');assert.equal(padLive.source,'attract-demo');
	assert.equal(padLive.unranked,true);assert.equal(padLive.triggerHopHeld,false);
	await padPage.evaluate(()=>{window.__qaAttractPad.buttons[0]={pressed:false,value:0};});
	await padPage.waitForTimeout(100);
	await padPage.evaluate(()=>{window.__qaAttractPad.buttons[0]={pressed:true,value:1};});
	await padPage.waitForFunction(()=>window.__bbGame.registry.get('inputRouter').pad.state.hop===true,
		null,{timeout:3000});
	const freshPad=await padPage.evaluate(()=>({
		hop:window.__bbGame.registry.get('inputRouter').pad.state.hop,
		runLive:window.__bbGame.scene.getScene('RunScene').takeover.phase==='live',
	}));
	assert.deepEqual(freshPad,{hop:true,runLive:true},'a fresh post-handoff gamepad press must reach gameplay');
	await padPage.evaluate(()=>{window.__qaAttractPad.buttons[0]={pressed:false,value:0};});
	const padNoSave=await endDemoAndAssertNoSave(padPage);
	assert.equal(padNoSave.saveRunCalls,0);assert.equal(padNoSave.lastRecordUnchanged,true);
	assert.equal(padNoSave.memoryOnlyTakeoverTape,true);
	await padContext.close();

	// Reduced motion: keep the menu static, but leave an explicit, operable PLAY DEMO control.
	const reduced=await browser.newContext({viewport:{width:960,height:540},
		reducedMotion:'reduce',serviceWorkers:'block'});
	let pending;
	try{
		const rp=await reduced.newPage();rp.on('pageerror',e=>errors.push(e.message));
		await waitForTitle(rp);
		const still1=await rp.evaluate(()=>{
			const g=window.__bbGame,s=g.scene.getScene('TitleScene');
			s._enterAttract();s.backdrop.update(s.time.now);
			const rider=s.backdrop.riderParts?.[0]||s.backdrop.riderG;
			return {reduced:s.backdrop.reduced,angle:rider.rotation,y:rider.y,
				button:!!s.attractDemoButton,buttonVisible:!!s.attractDemoButton?.visible,
				runActive:g.scene.isActive('RunScene')};
		});
		await rp.waitForTimeout(420);
		const still2=await rp.evaluate(()=>{
			const s=window.__bbGame.scene.getScene('TitleScene'),r=s.backdrop.riderParts?.[0]||s.backdrop.riderG;
			return {reduced:s.backdrop.reduced,angle:r.rotation,y:r.y,
				button:!!s.attractDemoButton,buttonVisible:!!s.attractDemoButton?.visible,
				runActive:s.game.scene.isActive('RunScene')};
		});
		assert.equal(still1.reduced,true,'OS reduced-motion preference ignored');
		assert.deepEqual(still2,still1,'reduced-motion menu/rider should remain static with explicit demo control');
		pending=await rp.evaluate(()=>{
			const g=window.__bbGame,s=g.scene.getScene('TitleScene');
			s._exitAttract();
			const intent={kind:'qa-pending-postcard-share'};
			g.registry.set('postcardAutoShareIntent',intent);
			s._enterAttract();
			return {button:!!s.attractDemoButton,preserved:g.registry.get('postcardAutoShareIntent')===intent};
		});
		assert.deepEqual(pending,{button:false,preserved:true},'attract demo must not discard a pending postcard share intent');
	}finally{await reduced.close();}
	assert.deepEqual(errors,[],'real compiled game browser errors');
	console.log('PASS_COMPILED_PLAYABLE_ATTRACT_DEMO',JSON.stringify({
		first,before,after,woken,keyboardLive,liveControl,noSave,
		touchLive,touchNoSave,padLive,freshPad,padNoSave,pending,
	}));
}finally{
	await browser?.close();
	server.kill('SIGTERM');
}

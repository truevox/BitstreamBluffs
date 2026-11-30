#!/usr/bin/env node
/** Capture a synthetic, source-locked attract run FROM THE ACTUAL compiled Phaser/Matter game. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer as netServer} from 'node:net';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright';
const root=resolve(import.meta.dirname,'../..');
const out=join(root,'src/data/attractDemoTape.json');
const WRITE=process.argv.includes('--write');
const port=await new Promise((good,bad)=>{
	const s=netServer();s.once('error',bad);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>good(p));});
});
const server=spawn(join(root,'node_modules/.bin/vite'),['preview','--host','127.0.0.1','--port',String(port),'--strictPort'],{cwd:root,stdio:'ignore'});
let browser;
try {
	for(let i=0;i<160;i++){
		try{if((await fetch(`http://127.0.0.1:${port}/`)).ok)break;}catch{}
		await new Promise(ok=>setTimeout(ok,80));
	}
	browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE||chromium.executablePath(),args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
	const page=await browser.newPage({viewport:{width:960,height:540},serviceWorkers:'block'});
	const pageErrors=[];page.on('pageerror',e=>pageErrors.push(e.message));
	await page.goto(`http://127.0.0.1:${port}/`);
	await page.waitForFunction(()=>window.__bbGame?.scene?.isActive?.('TitleScene'),null,{timeout:30000});
	await page.waitForFunction(()=>typeof window.__bbGame?.scene?.getScene?.('TitleScene')?._suspendStatus==='string',null,{timeout:15000});
	const result=await page.evaluate(()=>{
		const game=window.__bbGame,registry=game.registry;
		if(registry.get('takeoverDescriptor')||registry.get('ghostReplay'))throw Error('unexpected preloaded replay');
		registry.set('seed','daily-2026-11-30');
		registry.set('biomeMask',3);
		registry.set('dailyOfficial',false);
		registry.set('bsodGymMode',false);
		game.scene.start('RunScene');
		game.scene.pause('RunScene');
		const scene=game.scene.getScene('RunScene');
		if(!scene.ghostRecorder)throw Error('real compiled RunScene has no ghost recorder');
		const router=registry.get('inputRouter');
		const original=router.poll;
		router.poll=()=>{
			const tick=scene.simClock.tick+1;
			return {push:tick<420,tilt:tick%90<45?1:-1,
				heli:tick%80<40?1:0,airBrake:tick%120===40,variableHop:true,noAutoNudge:true,
				pressed:{hop:tick%135===1,airBrake:tick%120===40}};
		};
		try{
			for(let i=0;i<400;i++){
				if(scene.crashed)throw Error(`run crashed at ${scene.simClock.tick}`);
				scene.update(0,scene.simClock.tickMs);
			}
		}finally{router.poll=original;}
		const recorder=scene.ghostRecorder;
		if(recorder.fingerprintErrorCount)throw Error(`fingerprint capture failed ${recorder.fingerprintErrorCount}`);
		const tape=recorder.finish({runId:'attract-demo-compiled-matter-v1',distanceM:scene.score.distanceM,score:scene.score.getTotal(),cause:'attract-demo',endedAt:Date.UTC(2026,10,30)+3333});
		tape.startedAt=Date.UTC(2026,10,30);
		tape.endedAt=Date.UTC(2026,10,30)+3333;
		return {tape,tick:scene.simClock.tick,crashed:scene.crashed,score:scene.score.getTotal(),distance:scene.score.distanceM,
			worldGravity:scene.matter.world.engine.gravity,positionIterations:scene.matter.world.engine.positionIterations};
	});
	assert.equal(result.tick,400);assert.equal(result.crashed,false);
	assert.equal(result.tape.checkpoints.length,3);
	assert.ok(result.tape.inputs.length>4);
	assert.deepEqual(pageErrors,[]);
	const json=JSON.stringify(result.tape,null,1)+'\n';
	const sha256=createHash('sha256').update(json).digest('hex');
	if(WRITE)await writeFile(out,json);
	else assert.deepEqual(JSON.parse(await readFile(out,'utf8')),result.tape,'production tape drift');
	console.log('PASS_PRODUCTION_SOURCE_RECORDING',JSON.stringify({mode:WRITE?'written':'verified',tick:result.tick,score:result.score,distance:result.distance,bytes:Buffer.byteLength(json),sha256,worldGravity:result.worldGravity,positionIterations:result.positionIterations}));
}finally{await browser?.close();server.kill('SIGTERM');}

#!/usr/bin/env node
/**
 * P0 #452 real browser IDB acceptance. Two tabs share one durable checkpoint
 * and revision re-evaluation request. No Lab trainer/fitness trusted yet.
 * This does not simulate IndexedDB or grant a trained brain runtime.
 */
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
// Exact source paths only (#441: localBrainCheckpoints now imports the platform adapter).
const modules=new Set(['systems/brain/localBrainCheckpoints.js','systems/brain/brainFilePreflight.js',
  'systems/brain/brainRevisionPolicy.js','systems/brain/campaignId.js','platform/adapter.js','platform/legacyStorage.js']);
const server=createServer(async(req,res)=>{
  const name=new URL(req.url,'http://localhost').pathname;
  if(name==='/'){
    res.writeHead(200,{'content-type':'text/html','cache-control':'no-store'});
    res.end('<!doctype html><meta charset="utf-8"><title>P0 452 native IndexedDB safety</title>');
    return;
  }
  const part=name.slice('/src/'.length);
  if(!name.startsWith('/src/')||!modules.has(part)){
    res.writeHead(404).end();return;
  }
  try{
    res.writeHead(200,{'content-type':'text/javascript','cache-control':'no-store'});
    res.end(await readFile(resolve(root,'src',part)));
  }catch{res.writeHead(404).end();}
});
let browser=null;
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
try{
  browser=await chromium.launch({headless:true,
    executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,
    args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader']});
  const context=await browser.newContext();
  const base='http://127.0.0.1:'+server.address().port;
  const a=await context.newPage(),b=await context.newPage();
  const errors=[];
  for(const page of [a,b])page.on('pageerror',e=>errors.push(String(e)));
  await Promise.all([a.goto(base),b.goto(base)]);
  const input={
    format:'bb-lab-checkpoint',version:2,campaignId:'camp-01',
    simRevision:9,modelAbi:'brain-abi-1',generation:1,
    brain:{weights:[1.3,0.1]},optimizer:{step:1},queue:[{seed:'A'}],rng:{state:7},
  };
  const args={expectedCampaignId:'camp-01',currentSimRevision:10,currentModelAbi:'brain-abi-1'};
  const first=await a.evaluate(async({input,args})=>{
    const {LocalBrainCheckpoints}=await import('/src/systems/brain/localBrainCheckpoints.js');
    const store=new LocalBrainCheckpoints({storage:{persisted:async()=>false,persist:async()=>false}});
    const saved=await store.save(JSON.stringify(input));
    const queued=await store.queueReevaluation(args);
    const pending=await store.inspectReevaluation(args);
    return {saved,queued,pending};
  },{input,args});
  assert.equal(first.saved.ok,true);
  assert.equal(first.saved.durability,'best-effort','Do not claim persistent storage grant');
  assert.equal(first.queued.ok,true);
  assert.equal(first.queued.queued,true);
  assert.equal(first.queued.alreadyQueued,false);
  assert.equal(first.queued.idle,'baseline');
  assert.equal(first.queued.ticket.checkpointSha256,first.saved.sha256);
  assert.equal(first.queued.ticket.generation,1);
  assert.equal(first.pending.ok,true);
  assert.equal(first.pending.status,'pending');
  assert(!('brain' in first.pending.ticket));
  assert(!('weights' in first.pending.ticket));
  assert(!('fitness' in first.pending.ticket));
  const second=await b.evaluate(async args=>{
    const {LocalBrainCheckpoints}=await import('/src/systems/brain/localBrainCheckpoints.js');
    const store=new LocalBrainCheckpoints();
    return {source:await store.read(),already:await store.queueReevaluation(args),
      stillPending:await store.inspectReevaluation(args)};
  },args);
  assert.equal(second.source.ok,true);
  assert.equal(second.source.sha256,first.saved.sha256);
  assert.equal(second.already.alreadyQueued,true);
  assert.equal(second.stillPending.ok,true);
  assert.equal(second.stillPending.ticket.checkpointSha256,first.saved.sha256);
  // A new generation in tab B changes the checkpoint SHA; old queued work
  // MUST be stale rather than trusted after a reload or across tabs.
  const advanced=await b.evaluate(async({input,args,sha})=>{
    const {LocalBrainCheckpoints}=await import('/src/systems/brain/localBrainCheckpoints.js');
    const store=new LocalBrainCheckpoints();
    const newer={...input,generation:2,brain:{weights:[2.8,0.4]},optimizer:{step:2}};
    const saved=await store.save(JSON.stringify(newer),{expectedSha256:sha});
    const stale=await store.inspectReevaluation(args);
    const refreshed=await store.queueReevaluation(args);
    return {saved,stale,refreshed};
  },{input,args,sha:first.saved.sha256});
  assert.equal(advanced.saved.ok,true,JSON.stringify(advanced.saved));
  assert.equal(advanced.stale.code,'stale-reevaluation-request');
  assert.equal(advanced.refreshed.ok,true);
  assert.equal(advanced.refreshed.alreadyQueued,false);
  assert.equal(advanced.refreshed.ticket.generation,2);
  assert.equal(advanced.refreshed.ticket.checkpointSha256,advanced.saved.sha256);
  // Simulated race at the actual native IDB transaction boundary: a competing
  // tab advances the checkpoint after its read, before the queue CAS starts.
  const race=await a.evaluate(async({input,args,sha})=>{
    const {LocalBrainCheckpoints}=await import('/src/systems/brain/localBrainCheckpoints.js');
    const store=new LocalBrainCheckpoints();
    const rival=new LocalBrainCheckpoints();
    const real=store._queueReevaluation.bind(store);
    const latest=await store.read();
    let competing;
    store._queueReevaluation=async ticket=>{
      const newer={...input,generation:3,brain:{weights:[3.3]}};
      competing=await rival.save(JSON.stringify(newer),{expectedSha256:sha});
      return real(ticket);
    };
    const attempt=await store.queueReevaluation(args);
    return {latest:latest.sha256,competing,attempt,
      pending:await store.inspectReevaluation(args)};
  },{input,args,sha:advanced.saved.sha256});
  assert.equal(race.latest,advanced.saved.sha256);
  assert.equal(race.competing.ok,true);
  assert.equal(race.attempt.ok,false);
  assert.equal(race.attempt.code,'checkpoint-changed');
  assert.equal(race.attempt.idle,'baseline');
  assert.equal(race.pending.code,'stale-reevaluation-request');
  const verified=await b.evaluate(async({input,args})=>{
    const {LocalBrainCheckpoints}=await import('/src/systems/brain/localBrainCheckpoints.js');
    const store=new LocalBrainCheckpoints();
    const active=await store.read();
    const current=await store.queueReevaluation(args);
    const pending=await store.inspectReevaluation(args);
    const wrongAbi=await store.queueReevaluation({...args,currentModelAbi:'next-abi-2'});
    const wrongCampaign=await store.queueReevaluation({...args,expectedCampaignId:'another-campaign'});
    const quarantine=await store.importForReview(JSON.stringify({...input,
      campaignId:'unknown',generation:999,brain:{weights:[9000]}}));
    const after=await store.read();
    return {active,current,pending,wrongAbi,wrongCampaign,quarantine,after};
  },{input,args});
  assert.equal(verified.active.generation,3);
  assert.equal(verified.current.ok,true);
  assert.equal(verified.current.ticket.generation,3);
  assert.equal(verified.pending.ok,true);
  assert.equal(verified.wrongAbi.code,'model-abi-incompatible');
  assert.equal(verified.wrongCampaign.code,'campaign-mismatch');
  assert.equal(verified.quarantine.ok,true);
  assert.equal(verified.after.sha256,verified.active.sha256);
  assert.equal(verified.after.generation,3);
  // A forged queue row is not silently repaired or granted authority.
  const poisoned=await b.evaluate(async args=>{
    const {LocalBrainCheckpoints,LAB_CHECKPOINT_DB,LAB_CHECKPOINT_STORE}=
      await import('/src/systems/brain/localBrainCheckpoints.js');
    const db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open(LAB_CHECKPOINT_DB,1);
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(LAB_CHECKPOINT_STORE,'readwrite');
      tx.objectStore(LAB_CHECKPOINT_STORE).put({id:'reevaluation',kind:'forged-trust',stats:'current'});
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
    });
    db.close();
    const store=new LocalBrainCheckpoints();
    return {inspect:await store.inspectReevaluation(args),
      enqueue:await store.queueReevaluation(args),active:await store.read()};
  },args);
  assert.equal(poisoned.inspect.code,'invalid-reevaluation-record');
  assert.equal(poisoned.enqueue.code,'invalid-reevaluation-record');
  assert.equal(poisoned.active.ok,true);
  assert.equal(poisoned.active.generation,3);
  assert.deepEqual(errors,[]);
  console.log('PASS_P0_452_REAL_CHROMIUM_IDB_REVISION_QUEUE',
    JSON.stringify({roundtrip:true,twoTabs:true,originalRevision:9,newRevision:10,
      initialGeneration:1,advancedGeneration:3,staleTicketRejected:true,
      racingCheckpointCASRejected:true,legacyFitnessNeverTrusted:true,
      quarantineIsolated:true,forgedQueueFailsClosed:true,pageErrors:errors.length}));
}finally{
  await browser?.close();
  await new Promise(ok=>server.close(ok));
}

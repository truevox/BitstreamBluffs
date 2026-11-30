import {LocalBrainCheckpoints,LAB_REEVALUATION_TICKET_ABI}
 from '../../src/systems/brain/localBrainCheckpoints.js';

const source={
 ok:true,version:2,campaignId:'alpha-01',simRevision:9,
 modelAbi:'brain-abi-1',generation:7,sha256:'a'.repeat(64),
 bytes:new Uint8Array([1,2,3]),
};
const args={expectedCampaignId:'alpha-01',currentSimRevision:10,currentModelAbi:'brain-abi-1'};
const make=()=>new LocalBrainCheckpoints({idb:null,storage:null});

test('a verified old checkpoint queues exactly its own identity, never weights or fitness',async()=>{
 const store=make(),tickets=[];
 store.read=async()=>source;
 store._queueReevaluation=async ticket=>{tickets.push(ticket);return {ok:true,alreadyQueued:false};};
 const response=await store.queueReevaluation(args);
 expect(response).toMatchObject({
  ok:true,queued:true,alreadyQueued:false,reason:'sim-revision-changed',
  idle:'baseline',stats:'stale',admission:'pending-reevaluation-only',
  ticket:{version:LAB_REEVALUATION_TICKET_ABI,status:'pending',campaignId:'alpha-01',
   checkpointSha256:'a'.repeat(64),generation:7,storedSimRevision:9,
   targetSimRevision:10,modelAbi:'brain-abi-1'},
 });
 expect(tickets).toHaveLength(1);
 expect(Object.isFrozen(tickets[0])).toBe(true);
 for(const secret of ['brain','weights','optimizer','rng','queue','fitness','verified','stats'])
  expect(tickets[0]).not.toHaveProperty(secret);
 expect(source.bytes).toEqual(new Uint8Array([1,2,3]));
});

test('matching current revision still queues missing evaluation; it is not automatically trusted',async()=>{
 const store=make();store.read=async()=>({...source,simRevision:10});
 let called=0;store._queueReevaluation=async()=>{called++;return {ok:true,alreadyQueued:true};};
 const response=await store.queueReevaluation(args);
 expect(response).toMatchObject({ok:true,alreadyQueued:true,
  reason:'evaluation-missing',idle:'baseline',stats:'stale'});
 expect(called).toBe(1);
});

test('bad campaign, missing identity, wrong model ABI, and historical v1 cannot schedule',async()=>{
 const store=make();let writes=0,reads=0;
 store.read=async()=>{reads++;return source;};
 store._queueReevaluation=async()=>{writes++;return {ok:true};};
 for(const bad of [
  {...args,expectedCampaignId:'../danger'},
  {...args,currentSimRevision:0},
  {...args,currentModelAbi:'../../bad'},
  {...args,currentModelAbi:'brain-abi-2'},
  {...args,expectedCampaignId:'other'},
 ]){
  const res=await store.queueReevaluation(bad);
  expect(res.ok).toBe(false);
  expect(res.idle).toBe('baseline');
 }
 store.read=async()=>({...source,version:1,campaignId:null});
 expect((await store.queueReevaluation(args)).code).toBe('legacy-unbound-campaign');
 expect(writes).toBe(0);
 expect(reads).toBe(2);
});

test('storage/transaction failure loudly refuses to queue, never claims persistent or fitness',async()=>{
 const store=make();store.read=async()=>source;
 store._queueReevaluation=async()=>({ok:false,code:'quota-exceeded'});
 expect(await store.queueReevaluation(args)).toMatchObject({ok:false,code:'quota-exceeded',
  idle:'baseline',stats:'stale',warning:expect.stringMatching(/NOT QUEUED/)});
 store.read=async()=>({ok:false,code:'integrity-mismatch'});
 expect(await store.queueReevaluation(args)).toMatchObject({ok:false,code:'integrity-mismatch',
  idle:'baseline',stats:'stale'});
});

test('unavailable real IndexedDB cannot grant a queued or active brain',async()=>{
 const store=make();
 expect(await store.queueReevaluation(args)).toMatchObject({
  ok:false,code:'storage-unavailable',idle:'baseline',stats:'stale'});
 expect(await store.inspectReevaluation(args)).toMatchObject({
  ok:false,code:'storage-unavailable',idle:'baseline'});
});

/** #451: versioned local-only campaign binding must not grant a brain authority. */
import {webcrypto} from 'node:crypto';
import {TextEncoder,TextDecoder} from 'node:util';
globalThis.TextEncoder=TextEncoder;globalThis.TextDecoder=TextDecoder;
import {inspectLabCheckpoint,LocalBrainCheckpoints,LAB_CHECKPOINT_ABI,
  LAB_CAMPAIGN_CHECKPOINT_ABI} from '../../src/systems/brain/localBrainCheckpoints.js';

const make=(campaignId='alpha.run-1',version=LAB_CAMPAIGN_CHECKPOINT_ABI,more={})=>JSON.stringify({
  format:'bb-lab-checkpoint',version,simRevision:9,modelAbi:'draft-test-1',generation:1,
  ...(version===LAB_CAMPAIGN_CHECKPOINT_ABI?{campaignId}:{}),
  brain:{weights:[1,2]},optimizer:{momentum:0},queue:[{seed:4}],rng:{seed:'a',state:3},...more,
});

test('v2 carries exact reviewed campaign binding and all four atomic state parts',()=>{
 const raw=make(),r=inspectLabCheckpoint(raw);
 expect(r).toMatchObject({ok:true,admission:'storage-only',version:2,campaignId:'alpha.run-1'});
 expect(new TextDecoder().decode(r.bytes)).toBe(raw);
 expect(JSON.parse(raw)).toMatchObject({brain:{weights:[1,2]},optimizer:{momentum:0},queue:[{seed:4}],rng:{seed:'a',state:3}});
});

test('v1 stays inert, readable and exportable, never implicitly campaign-bound',()=>{
 const r=inspectLabCheckpoint(make(undefined,LAB_CHECKPOINT_ABI));
 expect(r).toMatchObject({ok:true,version:1,campaignId:null,admission:'storage-only'});
 expect(inspectLabCheckpoint(make('alpha.run-1',1,{campaignId:'alpha.run-1'}))).toEqual({ok:false,code:'checkpoint-layout'});
});

test.each(['','/traversal','abc/def','a:b','a b','α','-'.repeat(129),null,43,[],{}])(
 'v2 rejects invalid campaign identity: %p',id=>{
  expect(inspectLabCheckpoint(make(id))).toEqual({ok:false,code:'checkpoint-layout'});
 });

test('v2 missing binding, unknown authority flag, malformed revision and future ABI fail closed',()=>{
 for(const raw of [make(null,2,{campaignId:undefined}),make('abc',2,{verified:true}),
  make('abc',2,{version:3}),make('abc',2,{simRevision:0}),make('abc',2,{queue:null}),
  make('abc',2,{modelAbi:'<injected>'})]){
  expect(inspectLabCheckpoint(raw)).toEqual({ok:false,code:'checkpoint-layout'});
 }
});

test('read-only campaign identity check gates old saves and mismatches without leaking model bytes',async()=>{
 const store=new LocalBrainCheckpoints({cryptoRef:webcrypto});
 const metadata=(campaignId,revision=9)=>store.inspectCompatibility({
  expectedCampaignId:campaignId,currentSimRevision:revision,currentModelAbi:'draft-test-1'});
 let snapshot={ok:true,campaignId:null,simRevision:9,modelAbi:'draft-test-1',generation:1};
 store.read=async()=>snapshot;
 expect(await metadata('alpha.run-1')).toMatchObject({ok:false,code:'legacy-unbound-campaign',admission:'none',idle:'baseline',stats:'stale'});
 snapshot={...snapshot,campaignId:'alpha.run-1'};
 expect(await metadata('beta.run-2')).toMatchObject({ok:false,code:'campaign-mismatch',admission:'none',idle:'baseline',stats:'stale'});
 for(const r of [await metadata('alpha.run-1'),await metadata('alpha.run-1',10)]){
  expect(r).toMatchObject({ok:true,admission:'storage-only',campaignBound:true,idle:'baseline',stats:'stale'});
  expect(r).not.toHaveProperty('bytes');expect(r).not.toHaveProperty('brain');
 }
 expect((await metadata('alpha.run-1',10)).compatibility.reason).toBe('sim-revision-changed');
 expect(await metadata('../bad')).toMatchObject({ok:false,code:'invalid-campaign-id'});
});

test('in-memory export retains campaign identity after refused save and never executes it',async()=>{
 const store=new LocalBrainCheckpoints({cryptoRef:webcrypto,storage:{persist:async()=>false}});
 store._write=async()=>({ok:false,code:'checkpoint-conflict'});
 const res=await store.save(make());
 expect(res).toMatchObject({ok:false,code:'checkpoint-conflict',durability:'memory-only',canExport:true});
 const exported=await store.export({pending:true});
 expect(exported.ok).toBe(true);
 expect(JSON.parse(new TextDecoder().decode(exported.bytes)).campaignId).toBe('alpha.run-1');
 exported.bytes.fill(0);
 expect(JSON.parse(new TextDecoder().decode((await store.export({pending:true})).bytes)).campaignId).toBe('alpha.run-1');
});

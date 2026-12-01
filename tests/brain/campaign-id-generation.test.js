/** #451: trusted local campaign IDs are CSPRNG-generated, strictly validated and fail closed. */
import {webcrypto} from 'node:crypto';
import {TextEncoder,TextDecoder} from 'node:util';
globalThis.TextEncoder=TextEncoder;globalThis.TextDecoder=TextDecoder;
import {generateCampaignId,isGeneratedCampaignId,CAMPAIGN_ID_PREFIX} from '../../src/systems/brain/campaignId.js';
import {inspectLabCheckpoint,LocalBrainCheckpoints,LAB_CAMPAIGN_CHECKPOINT_ABI} from '../../src/systems/brain/localBrainCheckpoints.js';

const noRandom=fn=>{const real=Math.random;let calls=0;Math.random=()=>{calls++;return 0.5;};
 try{fn();}finally{Math.random=real;}return calls;};
const seededRng=hex=>({getRandomValues:a=>{a.set(Buffer.from(hex,'hex'));return a;}});
const v2=(campaignId,more={})=>JSON.stringify({format:'bb-lab-checkpoint',version:LAB_CAMPAIGN_CHECKPOINT_ABI,
 simRevision:9,modelAbi:'draft-test-1',generation:2,campaignId,
 brain:{weights:[1,2]},optimizer:{momentum:0},queue:[],rng:{seed:'a',state:3},...more});

test('generated ID is prefix plus 128 bits as lowercase hex and fits the checkpoint grammar',()=>{
 const id=generateCampaignId({cryptoRef:webcrypto});
 expect(id).toMatch(/^bbc1-[0-9a-f]{32}$/);
 expect(id.startsWith(CAMPAIGN_ID_PREFIX)).toBe(true);
 expect(id).toHaveLength(37);
 expect(isGeneratedCampaignId(id)).toBe(true);
});

test('1000 generated IDs are unique',()=>{
 const ids=new Set();
 for(let i=0;i<1000;i++)ids.add(generateCampaignId({cryptoRef:webcrypto}));
 expect(ids.size).toBe(1000);
});

test('injected deterministic RNG gives a deterministic ID and uses exactly the RNG bytes',()=>{
 const id=generateCampaignId({cryptoRef:seededRng('00112233445566778899aabbccddeeff')});
 expect(id).toBe('bbc1-00112233445566778899aabbccddeeff');
 expect(generateCampaignId({cryptoRef:seededRng('00112233445566778899aabbccddeeff')})).toBe(id);
});

test('no Math.random is used to generate IDs',()=>{
 expect(noRandom(()=>generateCampaignId({cryptoRef:webcrypto}))).toBe(0);
});

test.each([
 ['absent crypto',{cryptoRef:null}],
 ['crypto without getRandomValues',{cryptoRef:{subtle:{}}}],
 ['all-zero entropy',{cryptoRef:seededRng('00'.repeat(16))}],
])('%s fails closed instead of falling back',(_name,opts)=>{
 let thrown=null;
 expect(noRandom(()=>{try{generateCampaignId(opts);}catch(e){thrown=e;}})).toBe(0);
 expect(thrown?.message).toMatch(/^campaign-id-/);
});

test.each([
 '',
 'bbc1-',
 'bbc1-00112233445566778899aabbccddee',
 'bbc1-00112233445566778899aabbccddeeff00',
 'bbc1-00112233445566778899AABBCCDDEEFF',
 'bbc1-0011223344556677 8899aabbccddeeff',
 ' bbc1-00112233445566778899aabbccddeeff',
 'bbc1-00112233445566778899aabbccddeeff ',
 'bbc1-00112233445566778899aabbccddeeff\n',
 'bbc1-00112233445566778899aabbccddeeg0',
 'BBC1-00112233445566778899aabbccddeeff',
 'bbc2-00112233445566778899aabbccddeeff',
 'bbc1_00112233445566778899aabbccddeeff',
 'bbc1-00000000000000000000000000000000',
 'bbc1-00112233445566778899aabbccddeeff/x',
 null,undefined,42,[],{},
])('validator rejects malformed or forged ID %p',id=>{
 expect(isGeneratedCampaignId(id)).toBe(false);
});

test('a v2 checkpoint with a generated ID saves, round-trips and checks compatibility',async()=>{
 const id=generateCampaignId({cryptoRef:webcrypto});
 const store=new LocalBrainCheckpoints({idb:null,storage:null,cryptoRef:webcrypto});
 let row=null;
 store._write=async r=>{row=r;return {ok:true};};
 const saved=await store.save(v2(id));
 expect(saved).toMatchObject({ok:true,saved:true});
 expect(row).toMatchObject({id:'active',version:2,campaignId:id,generation:2});
 expect(inspectLabCheckpoint(row.bytes)).toMatchObject({ok:true,version:2,campaignId:id});
 store.read=async()=>({ok:true,bytes:Uint8Array.from(row.bytes),sha256:row.sha256,version:2,
  campaignId:id,simRevision:9,modelAbi:'draft-test-1',generation:2});
 expect(await store.inspectCompatibility({expectedCampaignId:id,currentSimRevision:9,
  currentModelAbi:'draft-test-1'})).toMatchObject({ok:true,campaignBound:true,admission:'storage-only'});
});

test.each([
 'bbc1-00112233445566778899AABBCCDDEEFF',
 'bbc1-00112233445566778899aabbccddee',
 'bbc1-00000000000000000000000000000000',
 'bbc1-00112233445566778899aabbccddeeff ',
])('forged or malformed generated-looking campaign ID %p is refused on save',async id=>{
 const store=new LocalBrainCheckpoints({idb:null,storage:null,cryptoRef:webcrypto});
 let writes=0;store._write=async()=>{writes++;return {ok:true};};
 expect(inspectLabCheckpoint(v2(id))).toEqual({ok:false,code:'checkpoint-layout'});
 expect(await store.save(v2(id))).toEqual({ok:false,code:'checkpoint-layout'});
 expect(writes).toBe(0);
});

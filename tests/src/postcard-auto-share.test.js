/** #74: H is a local one-shot UI intent, never proof, authority or a stored flag. */
import {jest} from '@jest/globals';
const H=await import('./takeoverHarness.js');
const {buildTakeoverDescriptor}=await import('../../src/systems/replay/Takeover.js');
const {armPostcardOnReady,consumePostcardOnReady,POSTCARD_AUTO_SHARE_KEY}=await import('../../src/systems/replay/PostcardAutoShare.js');
const {PostcardReady}=await import('../../src/ui/PostcardReady.js');
const {launchTakeover}=await import('../../src/ui/TakeoverLauncher.js');
const {suggestHighlightMoments}=await import('../../src/systems/replay/HighlightMoments.js');
const {decideTakeoverLaunch,takeoverKeyAllowed,highlightShareAllowed}=await import('../../src/ui/TakeoverHook.js');
const {REG}=await import('../../src/constants.js');

const REC=H.recordRun({seed:'highlight-oneclick',padFor:t=>H.livePad({push:t<400,variableHop:true,
 noAutoNudge:true,hop:t>=300&&t<=303,pressed:{hop:t===300}}),fpEvery:1000});
const tape=REC.tape;
const desc=()=>buildTakeoverDescriptor({tape,tick:suggestHighlightMoments(tape)[0].tick,source:'last-run'});
const makeReg=()=>{const values=new Map();return {values,get:k=>values.get(k),set:(k,v)=>values.set(k,v),remove:k=>values.delete(k)};};

test('one deliberate action arms only a real original-run exact-tick/digest intent',()=>{
 const d=desc(),r=makeReg();
 expect(d.tick).toBeGreaterThan(0);
 expect(armPostcardOnReady(r,d)).toBe(true);
 expect(r.get(POSTCARD_AUTO_SHARE_KEY)).toEqual({runId:tape.runId,tick:d.tick,parentDigest:d.parentDigest});
 expect(consumePostcardOnReady(r,d)).toBe(true);
 expect(r.get(POSTCARD_AUTO_SHARE_KEY)).toBeUndefined();
 expect(consumePostcardOnReady(r,d)).toBe(false);
});

test('mismatched original/tick/digest and retry/received postcard cannot consume one-click intent',()=>{
 const d=desc();
 for(const wrong of [{...d,tick:d.tick+1},{...d,parentDigest:'sha256:'+ 'a'.repeat(64)},
  {...d,tape:{...d.tape,runId:'other'}},{...d,source:'retry'},
  {...d,source:'postcard'},null,{}]){
  const reg=makeReg();expect(armPostcardOnReady(reg,d)).toBe(true);
  expect(consumePostcardOnReady(reg,wrong)).toBe(false);
  expect(reg.get(POSTCARD_AUTO_SHARE_KEY)).toBeUndefined();
 }
 expect(armPostcardOnReady(makeReg(),{...d,source:'postcard'})).toBe(false);
});

test('rank initials, modal, stale/other tape guard and invalid compatibility deny H entirely',()=>{
 const state={entry:null,shopOpen:false,ghostView:null,coachView:null,takeoverPicker:null,leaving:false};
 expect(takeoverKeyAllowed(state)).toBe(true);
 for(const k of ['entry','shopOpen','ghostView','coachView','takeoverPicker','leaving']){
  expect(takeoverKeyAllowed({...state,[k]:true})).toBe(false);
 }
 const d=decideTakeoverLaunch(state,tape,desc().tick);
 expect(d).toMatchObject({action:'launch',descriptor:{kind:'bb-takeover',source:'last-run'}});
 expect(decideTakeoverLaunch({...state,entry:{}},tape,desc().tick)).toMatchObject({action:'back-to-entry'});
 expect(decideTakeoverLaunch(state,{...tape,simRevision:-1},desc().tick).action).toBe('refused');
});

test('H remains disabled until async ranked board check resolves; never preempts initials entry',()=>{
 const scene={entry:null,shopOpen:false,ghostView:null,coachView:null,
  takeoverPicker:null,leaving:false,alive:true,_reportBoardPending:true};
 // The original T picker has its own delayed-entry guard. H leaves Game Over
 // immediately, so it MUST be disabled before the first create()/update tick.
 expect(takeoverKeyAllowed(scene)).toBe(true);
 expect(highlightShareAllowed(scene)).toBe(false);
 expect(highlightShareAllowed({...scene,_reportBoardPending:undefined})).toBe(false);
 expect(highlightShareAllowed({...scene,_reportBoardPending:false,entry:{}})).toBe(false);
 expect(highlightShareAllowed({...scene,_reportBoardPending:false,alive:false})).toBe(false);
 expect(highlightShareAllowed({...scene,_reportBoardPending:false,leaving:true})).toBe(false);
 expect(highlightShareAllowed({...scene,_reportBoardPending:false})).toBe(true);
});

test('auto-open consumes flag ONCE, only after real READY, without automatic GO/copy',async()=>{
 const d=desc(),reg=makeReg();armPostcardOnReady(reg,d);
 // Real RunScene + frozen original replay, not fabricated postcard bytes.
 class T extends H.RunScene{
  create(){this.registry.set(H.RULESET_KEY,H.RULESET);this.registry.set(H.REG.TAKEOVER,d);for(const [k,v] of reg.values)this.registry.set(k,v);super.create();}
 }
 const run=H.createRun(T,H.REG,{seed:'anything'});
 expect(run.takeover?.phase).toBe('seeking');
 expect(run.registry.get(POSTCARD_AUTO_SHARE_KEY)).toEqual(reg.get(POSTCARD_AUTO_SHARE_KEY));
 run.inputRouter={poll:()=>H.livePad(),setEnabled(){}};
 for(let i=0;i<500&&run.takeover.phase==='seeking';i++)run.update(0,1000/120);
 expect(run.takeover.phase).toBe('ready');
 const calls=[];
 const fake={scene:{registry:run.registry,scene:{get:()=>run}},ready:false,all:[],count:{setVisible(){}},hint:{scene:{},setText(){}},lines:Array.from({length:5},()=>({setText(){}})),
  open:()=>{calls.push('OPEN_VIEW');return Promise.resolve();}};
 Object.setPrototypeOf(fake,PostcardReady.prototype);
 fake.onState({phase:'ready'});
 await Promise.resolve();
 expect(calls).toEqual(['OPEN_VIEW']);expect(run.registry.get(POSTCARD_AUTO_SHARE_KEY)).toBeUndefined();
 fake.onState({phase:'ready'});await Promise.resolve();expect(calls).toEqual(['OPEN_VIEW']);
 expect(run.takeover.phase).toBe('ready');expect(run.unrankedPractice).toBe(true);
});


test('normal takeover launch clears stale one-action intent; only explicitly flagged launch arms it',()=>{
 const reg=makeReg(),d=desc();armPostcardOnReady(reg,d);
 const started=[];
 const scene={registry:reg,scene:{stop:x=>started.push(['stop',x]),start:x=>started.push(['start',x])}};
 launchTakeover(scene,d);
 expect(reg.get(POSTCARD_AUTO_SHARE_KEY)).toBeUndefined();
 expect(reg.get(REG.TAKEOVER).kind).toBe('bb-takeover');
 launchTakeover(scene,d,{autoPostcard:true});
 expect(reg.get(POSTCARD_AUTO_SHARE_KEY)).toEqual({runId:d.tape.runId,tick:d.tick,parentDigest:d.parentDigest});
 expect(started.some(([op,x])=>op==='start'&&x==='RunScene')).toBe(true);
});

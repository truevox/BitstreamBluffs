/**
 * Bounded fixed-tick controller of an already initialized authoritative RunScene.
 * No alternative Matter/terrain/trick/score/replay implementation exists here.
 * Production host and trusted internal callbacks are prerequisites; this is
 * NOT an arbitrary-code sandbox, trainer, persistence or Verified authority.
 */
import {captureCausalState} from '../replay/fingerprintCapture.js';
import {fingerprintState} from '../replay/fingerprint.js';

const MAX_BATCH_TICKS=1200;
const VALID_KEYS=new Set(['push','tilt','heli','airBrake','parachute','tuck',
 'brake','hop','divebomb','corkscrew','pressed']);
const PRESSED_KEYS=new Set(['hop','reset','pause','airBrake','parachute','confirm']);
const sceneOwners=new WeakMap();
const isPlain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&
 (Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
function dataFields(value,allowed,label){
 if(!isPlain(value))throw new TypeError('Invalid SimWorld '+label+' shape');
 const fields=Object.getOwnPropertyDescriptors(value);
 for(const key of Reflect.ownKeys(fields)){
  if(typeof key!=='string'||!allowed.has(key)||!Object.hasOwn(fields[key],'value'))
   throw new TypeError('Invalid SimWorld '+label+' keys');
 }
 return fields;
}
/** Copy one descriptor snapshot, avoiding getters and ignoring no own keys. */
export function validateSimWorldPad(value){
 const fields=dataFields(value,VALID_KEYS,'input');
 const pad=Object.create(null);
 for(const [key,{value:v}] of Object.entries(fields)){
  if(key==='pressed'){
   const edges=dataFields(v,PRESSED_KEYS,'pressed');
   const pressed=Object.create(null);
   for(const [p,{value:b}] of Object.entries(edges)){
    if(typeof b!=='boolean')throw new TypeError('Invalid SimWorld input edge');
    pressed[p]=b;
   }
   pad.pressed=pressed;
  }else if(key==='tilt'){
   if(typeof v!=='number'||!Number.isFinite(v)||v < -1||v > 1)
    throw new TypeError('Invalid SimWorld analog tilt');
   pad[key]=v;
  }else if(key==='heli'){
   if(v!==-1&&v!==0&&v!==1)throw new TypeError('Invalid SimWorld heli axis');
   pad[key]=v;
  }else{
   if(typeof v!=='boolean')throw new TypeError('Invalid SimWorld button');
   pad[key]=v;
  }
 }
 if(!pad.pressed)pad.pressed=Object.create(null);
 if(pad.pressed.pause||pad.pressed.reset)
  throw new TypeError('Pause/reset not admitted to SimWorld atomic steps');
 return pad;
}
function assertAdmissible(scene,clock,owner){
 if(sceneOwners.get(scene)!==owner||scene.simClock!==clock||
  !Number.isSafeInteger(clock.tick)||scene.tapePlayer||scene.coachSim||
  (scene.takeover&&scene.takeover.phase!=='live')||scene.bsodGym||
  scene.gymReadyMs>0||scene.gymBeatWaitMs>0||
  scene.sys?.isActive?.()!==true||scene.sys?.isPaused?.()===true||
  scene._manualPausePending===true||
  clock._edges!==null||clock._timeline!==null||scene._leaving)
  throw new Error('SimWorld refuses nonexclusive/stale/queued/live-mode scene');
}
export function createSimWorld(scene){
 if(!scene||typeof scene.update!=='function'||!scene.simClock||
  !Number.isFinite(scene.simClock.tickMs)||!Number.isSafeInteger(scene.simClock.tick)||
  !scene.score||!scene.sled||typeof scene.score.getTotal!=='function'||
  sceneOwners.get(scene)?.clock===scene.simClock)
  throw new TypeError('SimWorld requires unowned initialized authoritative RunScene');
 const clock=scene.simClock;
 const owner={busy:false,poisoned:false,clock};
 sceneOwners.set(scene,owner);
 const status=()=>Object.freeze({
  tick:scene.simClock.tick,crashed:scene.crashed===true,
  score:scene.score.getTotal(),distanceM:scene.score.distanceM,
 });
 const enter=()=>{
  if(owner.busy)throw new Error('SimWorld reentrant step refused');
  if(owner.poisoned)throw Error('SimWorld invalidated after uncertain failure; recreate scene');
  owner.busy=true;
 };
 const exit=()=>{owner.busy=false;};
 const advance=(raw)=>{
  if(scene.crashed)return {advanced:false,terminal:true,...status()};
  const before=clock.tick;
  assertAdmissible(scene,clock,owner);
  const pad=validateSimWorldPad(raw);
  assertAdmissible(scene,clock,owner);
  if(clock.tick!==before)throw Error('SimWorld input callback changed simulation tick');
  const prior=scene.inputRouter;
  try{
   scene.inputRouter={poll:()=>pad,setEnabled(){}};
   scene.update(0,clock.tickMs);
   if(scene.simClock!==clock||clock.tick!==before+1)
    throw Error('SimWorld did not advance exactly one authoritative tick');
  }catch(err){owner.poisoned=true;throw err;}
  finally{scene.inputRouter=prior;}
  return {advanced:true,terminal:scene.crashed===true,...status()};
 };
 const step=raw=>{
  enter();try{return advance(raw);}finally{exit();}
 };
 const run=(count,padAt)=>{
  if(!Number.isSafeInteger(count)||count<1||count>MAX_BATCH_TICKS||typeof padAt!=='function')
   throw new TypeError('Invalid bounded SimWorld batch');
  enter();let advanced=0;
  try{
   for(let i=0;i<count&&!scene.crashed;i++){
    const before=clock.tick;
    assertAdmissible(scene,clock,owner);
    let raw;
    try{raw=padAt(before+1);}
    catch(err){owner.poisoned=true;throw err;}
    if(scene.simClock!==clock||clock.tick!==before){owner.poisoned=true;
     throw Error('SimWorld input callback mutated simulation');}
    if(advance(raw).advanced)advanced++;
   }
  }finally{exit();}
  // A batch may stop early only because the real game crashed.
  return Object.freeze({requested:count,advanced,terminal:scene.crashed===true,...status()});
 };
 const fingerprint=()=>{
  if(owner.poisoned)throw Error('SimWorld invalidated after uncertain failure');
  const f=fingerprintState(captureCausalState(scene,{chunkMemo:false}));
  return Object.freeze({tick:scene.simClock.tick,combined:f.combined,
   subsystems:Object.freeze({...f.subsystems})});
 };
 return Object.freeze({step,run,status,fingerprint});
}

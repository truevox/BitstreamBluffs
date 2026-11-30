/**
 * Authoritative fixed-tick SimWorld boundary for a fully initialized RunScene.
 *
 * No physics implementation lives here: the host's production RunScene.update
 * owns controls, Matter, terrain, hazards, score, crash, and GhostRecorder.
 * The host supplies its platform/presentation dependencies; a browser Worker
 * may use the established inert presentation host, a live game its real host.
 * This is NOT a trainer, worker pool, reward/Verified authority or save loader.
 */
import {captureCausalState} from '../replay/fingerprintCapture.js';
import {fingerprintState} from '../replay/fingerprint.js';

const MAX_BATCH_TICKS=1200;
const isObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const isPlain=value=>isObject(value)&&(Object.getPrototypeOf(value)===Object.prototype||
 Object.getPrototypeOf(value)===null)&&Reflect.ownKeys(value).every(key=>
  typeof key==='string'&&Object.hasOwn(Object.getOwnPropertyDescriptor(value,key),'value'));
const VALID_KEYS=new Set(['push','tilt','heli','airBrake','parachute','tuck','brakeHeld',
 'variableHop','noAutoNudge','pressed']);
const PRESSED_KEYS=new Set(['hop','reset','pause','airBrake','parachute','confirm']);

/** No caller-owned mutable pad references cross into the authoritative scene. */
export function validateSimWorldPad(value){
 if(!isPlain(value)||Object.keys(value).some(k=>!VALID_KEYS.has(k)))
  throw new TypeError('Invalid SimWorld input keys');
 const pad=Object.create(null);
 for(const [key,v] of Object.entries(value)){
  if(key==='pressed'){
   if(!isPlain(v)||Object.keys(v).some(k=>!PRESSED_KEYS.has(k)))
    throw new TypeError('Invalid SimWorld pressed keys');
   const pressed=Object.create(null);
   for(const [p,b] of Object.entries(v)){
    if(typeof b!=='boolean')throw new TypeError('Invalid SimWorld input edge');
    pressed[p]=b;
   }
   pad.pressed=pressed;
  }else if(key==='tilt'||key==='heli'){
   if(v!==-1&&v!==0&&v!==1)throw new TypeError('Invalid SimWorld axis');
   pad[key]=v;
  }else{
   if(typeof v!=='boolean')throw new TypeError('Invalid SimWorld button');
   pad[key]=v;
  }
 }
 if(!pad.pressed)pad.pressed=Object.create(null);
 // A 'pause' edge pauses the scene rather than advancing the simulation.
 // A 'reset' edge is legitimate game control, but not a valid atomic Lab tick.
 if(pad.pressed.pause||pad.pressed.reset)
  throw new TypeError('Pause/reset not admitted to SimWorld atomic steps');
 return pad;
}

export function createSimWorld(scene){
 if(!scene||typeof scene.update!=='function'||
  !scene.simClock||!Number.isFinite(scene.simClock.tickMs)||
  !Number.isSafeInteger(scene.simClock.tick)||!scene.score||!scene.sled||
  typeof scene.score.getTotal!=='function')
  throw new TypeError('SimWorld requires initialized authoritative RunScene');
 let busy=false,running=false;
 const status=()=>Object.freeze({
  tick:scene.simClock.tick,crashed:scene.crashed===true,
  score:scene.score.getTotal(),distanceM:scene.score.distanceM,
 });
 const advance=(raw,insideRun)=>{
  if((running&&!insideRun)||busy)throw new Error('SimWorld reentrant step refused');
  if(scene.crashed)return {advanced:false,terminal:true,...status()};
  const pad=validateSimWorldPad(raw);
  const before=scene.simClock.tick,prior=scene.inputRouter;
  busy=true;
  try{
   scene.inputRouter={poll:()=>pad,setEnabled(){}};
   scene.update(0,scene.simClock.tickMs);
  }finally{scene.inputRouter=prior;busy=false;}
  if(scene.simClock.tick!==before+1)
   throw new Error('SimWorld did not advance exactly one authoritative tick');
  return {advanced:true,terminal:scene.crashed===true,...status()};
 };
 const step=raw=>advance(raw,false);
 const run=(count,padAt)=>{
  if(!Number.isSafeInteger(count)||count<1||count>MAX_BATCH_TICKS||typeof padAt!=='function')
   throw new TypeError('Invalid bounded SimWorld batch');
  if(running||busy)throw new Error('SimWorld reentrant batch refused');
  let advanced=0;
  running=true;
  try{
   for(let i=0;i<count&&!scene.crashed;i++){
    if(advance(padAt(scene.simClock.tick+1),true).advanced)advanced++;
   }
  }finally{running=false;}
  return Object.freeze({requested:count,advanced,terminal:scene.crashed===true,...status()});
 };
 const fingerprint=()=>{
  const f=fingerprintState(captureCausalState(scene,{chunkMemo:false}));
  return Object.freeze({tick:scene.simClock.tick,combined:f.combined,
   subsystems:Object.freeze({...f.subsystems})});
 };
 return Object.freeze({step,run,status,fingerprint});
}

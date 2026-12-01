/** #453: REAL page/game signal source for the Lab resource governor.
 *
 * Read-only and event-driven. It never writes to Phaser, the registry, the
 * sim, RNG, score or the frame loop, and it creates nothing until a Lab caller
 * asks for it (nothing in the app imports it at boot). No polling timers.
 * Every unavailable signal stays unknown/absent so the governor applies its
 * own conservative defaults; nothing is fabricated.
 *
 * Ride-active semantics: the Ride scene (default key 'RunScene') is
 * considered active from its Phaser 'start' event until 'shutdown'/'sleep'/
 * 'destroy'. A Ride that is merely PAUSED (pause menu, or the hidden staged
 * suspend-resume scene) still counts as active: the player is still in that
 * Ride and the governor has no "paused Ride" input, so we do not invent one.
 */
const RIDE_BEGIN=['start','wake'];
const RIDE_END=['shutdown','sleep','destroy'];
const validBattery=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=1;

/** Ride source over a Phaser.Game (or any object shaped like game.scene). */
export function phaserRideSource(game,sceneKey='RunScene'){
 return Object.freeze({
  isActive(){
   try{
    const sys=game?.scene?.getScene?.(sceneKey)?.sys;
    return !!sys&&(sys.isActive()||sys.isPaused());
   }catch{return false;}
  },
  subscribe(onChange){
   let scene;
   try{scene=game?.scene?.getScene?.(sceneKey);}catch{scene=undefined;}
   const events=scene?.events;
   if(!events||typeof events.on!=='function')return()=>{};
   const begin=()=>onChange(true),end=()=>onChange(false);
   for(const e of RIDE_BEGIN)events.on(e,begin);
   for(const e of RIDE_END)events.on(e,end);
   return()=>{
    for(const e of RIDE_BEGIN)events.off(e,begin);
    for(const e of RIDE_END)events.off(e,end);
   };
  },
 });
}

const readVisibility=d=>{
 try{
  if(d?.visibilityState==='visible'||d?.visibilityState==='hidden')return d.visibilityState;
  if(d?.hidden===true)return'hidden';
  if(d?.hidden===false)return'visible';
 }catch{/* unknown */}
 return'unknown';
};

/**
 * @param {{rideSource?:{isActive():boolean,subscribe(cb):Function},
 *  game?:object,sceneKey?:string,documentRef?:object,navigatorRef?:object}} o
 * Without a ride source, Ride state is UNKNOWN to this module and
 * snapshot().rideActive is true (fail closed: governor denies admission).
 */
export function createLabPlaySignals({rideSource,game,sceneKey,
 documentRef=globalThis.document,navigatorRef=globalThis.navigator}={}){
 const ride=rideSource??(game?phaserRideSource(game,sceneKey):null);
 const listeners=new Set();
 let disposed=false,started=false,rideActive=ride?ride.isActive():true;
 let batteryManager=null,batteryLevel,batteryCharging,batterySource='unsupported';
 const unsubs=[];
 const notify=()=>{
  if(disposed)return;
  for(const l of [...listeners]){try{l(snapshot());}catch{/* observer must not break us */}}
 };
 const readBattery=()=>{
  const b=batteryManager;
  if(validBattery(b?.level)&&typeof b?.charging==='boolean'){
   batteryLevel=b.level;batteryCharging=b.charging;batterySource='reported';
  }else{batteryLevel=undefined;batteryCharging=undefined;batterySource='unavailable';}
 };
 function snapshot(){
  let hardwareConcurrency,deviceMemoryGiB;
  try{hardwareConcurrency=navigatorRef?.hardwareConcurrency;}catch{/* absent */}
  try{deviceMemoryGiB=navigatorRef?.deviceMemory;}catch{/* absent */}
  return Object.freeze({rideActive,visibility:readVisibility(documentRef),
   hardwareConcurrency,deviceMemoryGiB,batteryLevel,batteryCharging,
   batterySource,pressure:'unknown'});
 }
 const api={
  /** Begin listening. Idempotent. Resolves once the Battery API has answered. */
  async start(){
   if(disposed||started)return api;
   started=true;
   if(ride){
    rideActive=ride.isActive();
    unsubs.push(ride.subscribe(v=>{rideActive=!!v;notify();}));
   }
   if(documentRef?.addEventListener){
    const onVis=()=>notify();
    documentRef.addEventListener('visibilitychange',onVis);
    unsubs.push(()=>documentRef.removeEventListener('visibilitychange',onVis));
   }
   try{
    if(typeof navigatorRef?.getBattery==='function'){
     const b=await navigatorRef.getBattery();
     if(disposed)return api;
     batteryManager=b;readBattery();
     if(b?.addEventListener){
      const onBat=()=>{readBattery();notify();};
      for(const e of ['levelchange','chargingchange'])b.addEventListener(e,onBat);
      unsubs.push(()=>{for(const e of ['levelchange','chargingchange'])b.removeEventListener(e,onBat);});
     }
     notify();
    }
   }catch{batterySource='unavailable';}
   return api;
  },
  snapshot,
  /** Governor inputs for a caller-owned request. Caller still owns entitlement + real activeWorkers. */
  budgetInputs({authorizedSlots,requestedSlots,activeWorkers,schoolPreset=false}){
   const s=snapshot();
   return {authorizedSlots,requestedSlots,activeWorkers,schoolPreset,
    rideActive:s.rideActive,visibility:s.visibility,
    hardwareConcurrency:s.hardwareConcurrency,deviceMemoryGiB:s.deviceMemoryGiB,
    batteryLevel:s.batteryLevel,batteryCharging:s.batteryCharging,pressure:s.pressure};
  },
  /** Called with a fresh snapshot whenever Ride, visibility or battery changes. */
  subscribe(cb){listeners.add(cb);return()=>listeners.delete(cb);},
  dispose(){
   if(disposed)return;
   disposed=true;listeners.clear();
   for(const u of unsubs.splice(0)){try{u();}catch{/* already gone */}}
  },
 };
 return api;
}

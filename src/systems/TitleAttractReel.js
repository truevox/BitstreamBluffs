/** P1 #75 — a tiny, NON-AUTHORITATIVE menu-motion reel from actual
 * RunScene/Matter/GhostRecorder. This is NOT a GhostTape, simulation engine,
 * verified run, save, training demonstration or playable replay.
 * Pure, bounded and deliberately separate from game progress.
 */
import {SIM_REVISION} from './replay/ruleset.js';
const PHYSICS_REEL_FORMAT='bb-title-visual-reel';
const REAL_SOURCE='real-RunScene-Matter-GhostRecorder';
const FINITE=Number.isFinite;

/** Fail closed to the original cosmetic Backdrop instead of crashing Title. */
export function validateTitleAttractReel(reel){
 if(!reel||typeof reel!=='object'||Array.isArray(reel)||
  reel.format!==PHYSICS_REEL_FORMAT||reel.version!==1||
  reel.simRevision!==SIM_REVISION||reel.source!==REAL_SOURCE||
  typeof reel.seed!=='string'||!reel.seed||reel.seed.length>120||
  !Number.isInteger(reel.biomeMask)||reel.biomeMask<0||reel.biomeMask>2047||
  reel.tickHz!==120||reel.frameEvery!==4||
  !Number.isInteger(reel.endTick)||reel.endTick<120||reel.endTick>1200||
  reel.endTick%4!==0||!Array.isArray(reel.frames)||
  reel.frames.length!==reel.endTick/4||reel.frames.length>300||
  !Array.isArray(reel.inputs)||reel.inputs.length>1000||
  !Array.isArray(reel.checkpoints)||reel.checkpoints.length!==Math.floor(reel.endTick/120))
  return null;
 for(let i=0;i<reel.frames.length;i++){
  const f=reel.frames[i];
  if(!Array.isArray(f)||f.length!==3||f[0]!==4*(i+1)||
   !FINITE(f[1])||Math.abs(f[1])>1000||
   !FINITE(f[2])||Math.abs(f[2])>100)return null;
 }
 let tick=0;
 for(const row of reel.inputs){
  if(!Array.isArray(row)||row.length!==3||!Number.isInteger(row[0])||row[0]<1||
   !Number.isSafeInteger(row[1])||row[1]<0||row[1]>0xffffffff||
   !Number.isInteger(row[2])||Math.abs(row[2])>127)return null;
  tick+=row[0];if(tick>reel.endTick)return null;
 }
 if(reel.inputs.length===0||tick<1)return null;
 for(let i=0;i<reel.checkpoints.length;i++){
  const c=reel.checkpoints[i];
  if(!Array.isArray(c)||c.length!==2||c[0]!==120*(i+1)||
   typeof c[1]!=='string'||!/^xxh32x2:[0-9a-f]{16}$/.test(c[1]))return null;
 }
 return reel; // bundled constant: never mutates during playback
}

/** Pure 120Hz-tick interpolation; never reads a clock or advances physics.
 * The tiny menu rider reflects sample altitude/angle only, never exact
 * course geometry. Loop starts/ends on similar grounded poses.
 */
export function sampleTitleAttractReel(reel,elapsedMs){
 if(!reel||!FINITE(elapsedMs))return null;
 const firstTick=4,range=reel.endTick-firstTick;
 const raw=firstTick+(Math.max(0,elapsedMs)*reel.tickHz/1000)%range;
 const lower=Math.min(reel.frames.length-1,Math.max(0,Math.floor(raw/4)-1));
 const upper=Math.min(reel.frames.length-1,lower+1);
 const p=Math.max(0,Math.min(1,(raw-reel.frames[lower][0])/4));
 const a=reel.frames[lower],b=reel.frames[upper];
 const altitude=(a[1]+(b[1]-a[1])*p)-reel.frames[0][1];
 const angle=(a[2]+(b[2]-a[2])*p)-reel.frames[0][2];
 return {airPx:Math.max(0,Math.min(38,altitude*.34)),
  angleRad:Math.max(-8,Math.min(8,angle)),tick:raw};
}

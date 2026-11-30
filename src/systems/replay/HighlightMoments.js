/**
 * #74: developer-independent, read-only candidate moments from an EXISTING ghost tape.
 * Suggestions are not proofs of survival, tricks, valid scores, crashes, or fair challenges.
 * Only #72's actual Takeover -> RunScene re-sim and #67's live fingerprint
 * can turn one into a playable, UNRANKED postcard. No sim, physics or storage.
 */
import {SIM_TICK_HZ} from '../SimClock.js';

const MAX_CHECKPOINTS=1200;
const MOMENT_SPACING=2*SIM_TICK_HZ;
const LEAD_IN=2*SIM_TICK_HZ;
const PRE_CRASH=5*SIM_TICK_HZ;
const MAX_MOMENTS=3;
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const safeTick=(n,end)=>Math.max(1,Math.min(end-1,Math.round(n)));

/**
 * A short deterministic UI suggestion list, never a verdict about replay validity.
 * `FINAL SECONDS` is purely time based; `FAST SECTION` is derived from
 * recorded checkpoint velocities; `ROTATION` from recorded angular velocity.
 * No hazard or trick is inferred from position-only traces.
 */
export function suggestHighlightMoments(tape){
  if(!tape||!Number.isSafeInteger(tape.endTick)||tape.endTick<2||tape.endTick>10*60*SIM_TICK_HZ)return [];
  const end=tape.endTick;
  const candidates=[{kind:'finish',label:'FINAL SECONDS',tick:safeTick(end-PRE_CRASH,end),evidenceTick:end}];
  const cps=tape.checkpoints;
  if(Array.isArray(cps)&&cps.length<=MAX_CHECKPOINTS){
    let fastest=null,rotating=null;
    for(const row of cps){
      // Official GhostRecorder rows are [tick, x, y, angle, vx, vy, omega, score].
      if(!Array.isArray(row)||row.length!==8||!Number.isInteger(row[0])||row[0]<1||row[0]>=end||
        !finite(row[4])||!finite(row[5])||!finite(row[6]))continue;
      // IEEE-defined sqrt is permitted by the #121 causal Math allowlist;
      // native Math.hypot is not allowed on a replay-associated path.
      const speed=Math.sqrt(row[4]*row[4]+row[5]*row[5]),spin=Math.abs(row[6]);
      if(finite(speed)&&speed>=125&&(!fastest||speed>fastest.metric))
        fastest={kind:'speed',label:'FAST SECTION',tick:safeTick(row[0]-LEAD_IN,end),evidenceTick:row[0],metric:speed};
      if(spin>=2&&(!rotating||spin>rotating.metric))
        rotating={kind:'rotation',label:'HIGH ROTATION',tick:safeTick(row[0]-LEAD_IN,end),evidenceTick:row[0],metric:spin};
    }
    if(rotating)candidates.push(rotating);
    if(fastest)candidates.push(fastest);
  }
  const result=[];
  for(const c of candidates){
    if(result.some(x=>Math.abs(x.tick-c.tick)<MOMENT_SPACING))continue;
    if(c.tick>=end)continue;
    result.push(Object.freeze({kind:c.kind,label:c.label,tick:c.tick,evidenceTick:c.evidenceTick}));
    if(result.length>=MAX_MOMENTS)break;
  }
  return Object.freeze(result);
}

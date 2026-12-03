/**
 * #83 — additive, local-only special Daily *personal goals*, not new physics,
 * official score rules, rewards, or trust authority. No Phaser imports.
 *
 * The actual course identity ALWAYS remains DailyPatch date/seed/rule/mask,
 * Classic/Draft rankings remain separate, and historical replays do not need
 * any event metadata to replay. No events exist before 2026-11-30.
 *
 * Curated event rows are append-only: changing one after publication would
 * reinterpret a player's historical optional goal. Unlisted or bad rows fall
 * back to the original Daily, without modifying its seed, mask or physics.
 * Dates AFTER the last curated row get a generated goal (see generatedDailyEventFor);
 * dates between or before curated rows still have none.
 */
import {DailyPatch} from './DailyPatch.js';
import {SCORING} from '../constants.js';
import {isOfficialDaily} from './Ranking.js';

export const DAILY_EVENT_REVISION=1;

/** Verified immutable UTC date snapshots of DailyPatch's existing schedule.
 * This is a small editorial pilot, NOT an automatic claim that a procedurally
 * generated course has been proven fair or that the named specialty exists.
 */
export const DAILY_EVENT_ROWS=Object.freeze([
 Object.freeze({dateKey:'2026-11-30',id:'trick-trio-v1',name:'TRICK TRIO',
  goal:'PERFORM 3 DISTINCT STUNTS',kind:'trick-types',target:3,
  ruleId:'slickLines',biomeMask:8}),
 Object.freeze({dateKey:'2026-12-03',id:'close-call-v1',name:'CLOSE CALL',
  goal:'SURVIVE 2 NEAR MISSES',kind:'near-misses',target:2,
  ruleId:'stiffNeck',biomeMask:0}),
 Object.freeze({dateKey:'2026-12-06',id:'long-haul-v1',name:'LONG HAUL',
  goal:'RIDE 250 METRES',kind:'distance-m',target:250,
  ruleId:'heavyPackets',biomeMask:128}),
 Object.freeze({dateKey:'2026-12-09',id:'hang-time-v1',name:'HANG TIME',
  goal:'REACH 1.4 SECONDS AIRTIME',kind:'airtime-ms',target:1400,
  ruleId:'stickyBits',biomeMask:0}),
 Object.freeze({dateKey:'2026-12-12',id:'combo-lab-v1',name:'COMBO LAB',
  goal:'REACH A 2X COMBO',kind:'best-combo',target:2,
  ruleId:'turboTuck',biomeMask:1}),
]);
const KINDS=Object.freeze(['trick-types','near-misses','distance-m','airtime-ms','best-combo']);
const SAFE_ID=/^[a-z0-9][a-z0-9-]{2,48}$/;
const SAFE_TEXT=/^[A-Z0-9 .!+\-]+$/;
// Utility button activations (AirBrake/parachute) grant their own base points
// but are not separate rotational STUNT types for an event diversity goal.
// RunRecord.tricks is the authoritative *performed* trick-event ledger,
// including midair tricks later lost to a crash, so the goal says PERFORM,
// not LAND or BANK. No extra payout or new scoring rules.
// Rotational stunts only (the hold-tuck GRAB is a combo step but not a rotation): keeps the curated ceiling at 5.
const STUNT_TYPES=Object.freeze(['backflip','frontflip','helicopterCCW','helicopterCW','corkscrew']);
const isRecord=o=>o&&typeof o==='object'&&!Array.isArray(o)&&
 (Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);

/** Validate an editorial event AGAINST the canonical course identity. A
 * failed or unavailable catalog row must NEVER corrupt the ordinary Daily.
 * @param {unknown} entry @param {string} dateKey
 */
export function validateDailyEvent(entry,dateKey){
 const info=DailyPatch.infoForDateKey(dateKey);
 if(!info||!isRecord(entry)||entry.dateKey!==dateKey||
  typeof entry.id!=='string'||typeof entry.name!=='string'||
  typeof entry.goal!=='string'||typeof entry.kind!=='string'||
  !SAFE_ID.test(entry.id)||!SAFE_TEXT.test(entry.name)||
  entry.name.length>24||!SAFE_TEXT.test(entry.goal||'')||entry.goal.length>54||
  /\b(?:SHARDS?|XP|REWARDS?|PRIZES?|CREDITS?|BITS?)\b/.test(entry.goal)||
  !KINDS.includes(entry.kind)||!Number.isSafeInteger(entry.target)||
  entry.target<1||entry.target>10000||
  (entry.kind==='best-combo'&&entry.target>
   SCORING.comboStart+SCORING.comboStep*SCORING.comboStepTypes.length)||
  (entry.kind==='trick-types'&&entry.target>STUNT_TYPES.length)||
  entry.ruleId!==info.rule.id||
  entry.biomeMask!==info.biomeMask) return null;
 // The event never supplies an alternate gameplay seed, rule or mask.
 return Object.freeze({revision:DAILY_EVENT_REVISION,id:entry.id,
  dateKey,seed:info.seed,ruleId:info.rule.id,biomeMask:info.biomeMask,
  variant:'OPTIONAL-PERSONAL-GOAL-v1',name:entry.name,goal:entry.goal,
  kind:entry.kind,target:entry.target,noReward:true,noRankingEffect:true});
}

/** Goal templates for generated dates. Each kind/target sits inside the validator's ceiling and is an
 * integer (validateDailyEvent requires safe integers), so best-combo can only ask for 2X. The template
 * names no course: rule, mask and seed always come from DailyPatch for that date.
 */
const GENERATED_TEMPLATES=Object.freeze([
 Object.freeze({name:'STUNT SPLIT',goal:'PERFORM 2 DISTINCT STUNTS',kind:'trick-types',target:2}),
 Object.freeze({name:'STUNT MIX',goal:'PERFORM 3 DISTINCT STUNTS',kind:'trick-types',target:3}),
 Object.freeze({name:'STUNT QUARTET',goal:'PERFORM 4 DISTINCT STUNTS',kind:'trick-types',target:4}),
 Object.freeze({name:'CLOSE SHAVE',goal:'SURVIVE 3 NEAR MISSES',kind:'near-misses',target:3}),
 Object.freeze({name:'EDGE WALKER',goal:'SURVIVE 5 NEAR MISSES',kind:'near-misses',target:5}),
 Object.freeze({name:'STEADY SLIDE',goal:'RIDE 300 METRES',kind:'distance-m',target:300}),
 Object.freeze({name:'KILOMETRE PUSH',goal:'RIDE 1000 METRES',kind:'distance-m',target:1000}),
 Object.freeze({name:'LONG RIDE',goal:'RIDE 1500 METRES',kind:'distance-m',target:1500}),
 Object.freeze({name:'SHORT FLIGHT',goal:'REACH 1.0 SECONDS AIRTIME',kind:'airtime-ms',target:1000}),
 Object.freeze({name:'HIGH HANG',goal:'REACH 1.6 SECONDS AIRTIME',kind:'airtime-ms',target:1600}),
 Object.freeze({name:'DOUBLE TAKE',goal:'REACH A 2X COMBO',kind:'best-combo',target:2}),
]);
const DATE_KEY_TEXT=/^\d{4}-\d{2}-\d{2}$/;

/** FNV-1a (32-bit) over the date key: the same date picks the same template on every device, forever. */
function stableHash(text){
 let h=0x811c9dc5;
 for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0;}
 return h>>>0;
}

/** Latest curated dateKey in `rows`, or null when there are none. Lexicographic order is date order for YYYY-MM-DD. */
function lastCuratedDateKey(rows){
 let last=null;
 for(const e of rows){
  if(isRecord(e)&&typeof e.dateKey==='string'&&DATE_KEY_TEXT.test(e.dateKey)&&(last===null||e.dateKey>last))last=e.dateKey;
 }
 return last;
}

/** Generated goal for a date strictly AFTER the last curated row. Pure and deterministic: no clock, no
 * randomness. Every output passes validateDailyEvent unchanged, or it is null (a normal Daily).
 */
export function generatedDailyEventFor(dateKey,rows=DAILY_EVENT_ROWS){
 if(!Array.isArray(rows)||typeof dateKey!=='string')return null;
 const last=lastCuratedDateKey(rows);
 if(last===null||!(dateKey>last))return null;
 const info=DailyPatch.infoForDateKey(dateKey);
 if(!info)return null;
 const t=GENERATED_TEMPLATES[stableHash(dateKey)%GENERATED_TEMPLATES.length];
 return validateDailyEvent({dateKey,id:`gen-${t.kind}-${dateKey.replace(/-/g,'')}`,name:t.name,goal:t.goal,
  kind:t.kind,target:t.target,ruleId:info.rule.id,biomeMask:info.biomeMask},dateKey);
}

/** Pure archived lookup; a removed/invalid curation row is a normal Daily.
 * A curated row for the date always wins (even an invalid one, which then stays a normal Daily).
 * Optional `rows` is for QA of failed curation, not a live user input.
 */
export function dailyEventForDateKey(dateKey,rows=DAILY_EVENT_ROWS){
 if(!DailyPatch.infoForDateKey(dateKey)||!Array.isArray(rows))return null;
 const candidates=rows.filter(e=>isRecord(e)&&e.dateKey===dateKey);
 // Duplicate editorial entries are ambiguous; fail closed to normal Daily.
 if(candidates.length>1)return null;
 if(candidates.length===1)return validateDailyEvent(candidates[0],dateKey);
 return generatedDailyEventFor(dateKey,rows);
}

/** Match the visible UTC day, including when Title refreshes at midnight. */
export function dailyEventForDate(date=new Date()){
 if(!(date instanceof Date)||!Number.isFinite(date.getTime()))return null;
 return dailyEventForDateKey(date.toISOString().slice(0,10));
}

function measuredProgress(record,event){
 let value;
 switch(event.kind){
  case 'trick-types': {
   const tricks=record.tricks;
   if(!isRecord(tricks)||Object.keys(tricks).length>100)return null;
   const nums=Object.values(tricks);
   if(nums.some(n=>!Number.isSafeInteger(n)||n<0||n>1000000))return null;
   value=STUNT_TYPES.filter(type=>tricks[type]>0).length;break;
  }
  case 'near-misses':value=record.nearMisses??0;break;
  case 'distance-m':value=record.distanceM;break;
  case 'airtime-ms':value=record.maxAirtimeMs;break;
  case 'best-combo':value=record.bestCombo;break;
  default:return null;
 }
 return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=10000000?value:null;
}

/** Local, non-authoritative end-of-run bonus-goal feedback.
 * Invalid or practice/imported/tampered runs never display "cleared".
 * Does NOT mutate the record or issue any reward/official ranking.
 */
export function dailyEventResult(record){
 if(!isRecord(record))return Object.freeze({status:'none'});
 const dateKey=DailyPatch.dateKeyFromSeed(record.seed);
 const event=dateKey?dailyEventForDateKey(dateKey):null;
 if(!event)return Object.freeze({status:'none'});
 if(record.imported===true||record.toolAssisted===true||record.tas===true||
  record.ghostReplay===true||!isOfficialDaily(record))
  return Object.freeze({status:'practice',event});
 const progress=measuredProgress(record,event);
 if(progress===null)return Object.freeze({status:'invalid-record',event});
 return Object.freeze({status:progress>=event.target?'complete':'incomplete',event,
  progress,target:event.target});
}

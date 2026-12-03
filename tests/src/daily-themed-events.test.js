/** #83: non-authoritative, curated themed Daily personal goal verification.
 * No score, gameplay, shard, official rank or replay identity changes.
 */
import {DailyPatch} from '../../src/systems/DailyPatch.js';
import {SCORING} from '../../src/constants.js';
import {DAILY_EVENT_REVISION,DAILY_EVENT_ROWS,dailyEventForDateKey,dailyEventForDate,
 validateDailyEvent,dailyEventResult} from '../../src/systems/DailyEvents.js';
import {isOfficialDaily} from '../../src/systems/Ranking.js';
import {measureText} from '../../src/ui/PixelFont.js';

const eventDate='2026-11-30';
const info=DailyPatch.infoForDateKey(eventDate);
const official=(dateKey=eventDate,over={})=>{
 const d=DailyPatch.infoForDateKey(dateKey);
 return {id:'local-run',seed:d.seed,dailyRuleId:d.rule.id,
  biomeMask:d.biomeMask,hashV:2,dailyOfficial:true,dailyMode:'classic',
  score:400,distanceM:300,tricks:{backflip:1,corkscrew:2,helicopterCW:1},
  nearMisses:3,maxAirtimeMs:1600,bestCombo:3,...over};
};

test('scheduled names/variants are immutable and all bound to canonical UTC course identities',()=>{
 expect(DAILY_EVENT_REVISION).toBe(1);
 expect(Object.isFrozen(DAILY_EVENT_ROWS)).toBe(true);
 expect(DAILY_EVENT_ROWS).toHaveLength(5);
 const ids=new Set(),dates=new Set();
 for(const row of DAILY_EVENT_ROWS){
  expect(Object.isFrozen(row)).toBe(true);
  expect(ids.has(row.id)).toBe(false);ids.add(row.id);
  expect(dates.has(row.dateKey)).toBe(false);dates.add(row.dateKey);
  const e=dailyEventForDateKey(row.dateKey),d=DailyPatch.infoForDateKey(row.dateKey);
  expect(e).not.toBeNull();expect(Object.isFrozen(e)).toBe(true);
  expect(e).toMatchObject({revision:1,id:row.id,dateKey:row.dateKey,
   seed:d.seed,ruleId:d.rule.id,biomeMask:d.biomeMask,
   noReward:true,noRankingEffect:true,variant:'OPTIONAL-PERSONAL-GOAL-v1'});
  expect(e.goal).toBe(row.goal);
  expect(measureText(`GOAL: ${e.goal}`)).toBeLessThanOrEqual(406);
  expect(measureText(`${e.name} RETRY`)).toBeLessThanOrEqual(122);
 }
});

test('historical dates and unscheduled dates are unchanged ordinary Daily runs',()=>{
 // 2026-12-31 is after the last curated row, so it now gets a generated goal (daily-generated-events.test.js).
 for(const dateKey of ['2026-11-28','2026-11-29','2026-12-01','2026-12-04',
  '2000-01-01']){
  expect(dailyEventForDateKey(dateKey)).toBeNull();
  expect(DailyPatch.infoForDateKey(dateKey)).not.toBeNull();
 }
 for(const key of ['2026-02-30','2026-00-01','2026-13-01','not-a-day','',null,
  undefined,{},32,'2030-12-01T01:00:00Z'])expect(dailyEventForDateKey(key)).toBeNull();
});

test('UTC midnight 1ms boundary selects the exact date; no local timezone dependency',()=>{
 expect(dailyEventForDate(new Date('2026-11-29T23:59:59.999Z'))).toBeNull();
 expect(dailyEventForDate(new Date('2026-11-30T00:00:00.000Z')).id).toBe('trick-trio-v1');
 expect(dailyEventForDate(new Date('2026-12-01T00:00:00.000Z'))).toBeNull();
 expect(dailyEventForDate(new Date('invalid'))).toBeNull();
 expect(dailyEventForDate(null)).toBeNull();
});

test('a corrupt/ambiguous/missing catalog falls back to normal Daily without altering course',()=>{
 const row=DAILY_EVENT_ROWS[0];
 const errors=[
  {...row,ruleId:'fake'}, {...row,biomeMask:999},
  {...row,dateKey:'2026-12-01'}, {...row,target:0},
  {...row,target:Infinity},{...row,target:1.5},
  {...row,kind:'browser-javascript'}, {...row,id:'../../evil'},
  {...row,name:'A\nSCORE+999'},{...row,goal:'GIVE SHARDS!'},
  {...row,goal:'TOO LONG '.repeat(20)},
  {...row,id:123},{...row,name:42},{...row,goal:17},{...row,kind:5},
  null,[],false,42,
 ];
 for(const error of errors)expect(validateDailyEvent(error,eventDate)).toBeNull();
 for(const error of errors)expect(dailyEventForDateKey(eventDate,[error])).toBeNull();
 expect(dailyEventForDateKey(eventDate,[])).toBeNull();
 expect(dailyEventForDateKey(eventDate,[row,{...row}])).toBeNull();
 expect(dailyEventForDateKey(eventDate,'bad')).toBeNull();
 const still=DailyPatch.infoForDateKey(eventDate);
 expect(still.seed).toBe(info.seed);
 expect(still.biomeMask).toBe(info.biomeMask);
 expect(still.rule.id).toBe(info.rule.id);
});

test('Trick Trio rewards diverse tricks rather than farming the same trick',()=>{
 expect(dailyEventResult(official()).status).toBe('complete');
 expect(dailyEventResult(official(eventDate,{tricks:{backflip:99}}))).toMatchObject({status:'incomplete',progress:1,target:3});
 expect(dailyEventResult(official(eventDate,{tricks:{backflip:1,corkscrew:1,helicopterCW:0}}))).toMatchObject({status:'incomplete',progress:2});
 expect(dailyEventResult(official(eventDate,{tricks:{backflip:1,corkscrew:2,helicopterCW:3}}))).toMatchObject({status:'complete',progress:3});
});

test('Near Miss, Long Haul, Airtime and Combo goals evaluate actual run data',()=>{
 const examples=[
  ['2026-12-03','nearMisses',2,1],
  ['2026-12-06','distanceM',250,249.9],
  ['2026-12-09','maxAirtimeMs',1400,1399],
  ['2026-12-12','bestCombo',2,1.99],
 ];
 for(const [date,key,pass,fail] of examples){
  expect(dailyEventResult(official(date,{[key]:pass})).status).toBe('complete');
  expect(dailyEventResult(official(date,{[key]:fail})).status).toBe('incomplete');
 }
});

test('official classic and valid official draft both may clear a PERSONAL bonus; no new ranking',()=>{
 for(const mode of ['classic','draft']){
  const rec=official(eventDate,{dailyMode:mode});
  expect(isOfficialDaily(rec)).toBe(true);
  expect(dailyEventResult(rec)).toMatchObject({status:'complete',progress:3});
 }
});

test('typed daily seed and ghost/import/TAS runs cannot claim a themed event clear',()=>{
 const cases=[
  {dailyOfficial:false}, {biomeMask:0}, {dailyRuleId:'other'},
  {imported:true}, {toolAssisted:true}, {tas:true}, {ghostReplay:true},
 ];
 for(const over of cases){
  const out=dailyEventResult(official(eventDate,over));
  expect(out.status).toBe('practice');expect(out.event.id).toBe('trick-trio-v1');
 }
 expect(dailyEventResult(official(eventDate,{seed:'plain'}))).toEqual({status:'none'});
 expect(dailyEventResult(null)).toEqual({status:'none'});
});

test('NaN, negative, giant and hostile stats never display a cleared goal',()=>{
 for(const tricks of [null,[],{backflip:-1},{backflip:NaN},{backflip:Infinity},{backflip:1.3},{backflip:1000001},
  Object.fromEntries(Array.from({length:101},(_,i)=>['k'+i,1]))]){
  expect(dailyEventResult(official(eventDate,{tricks})).status).toBe('invalid-record');
 }
 expect(dailyEventResult(official('2026-12-06',{distanceM:Infinity})).status).toBe('invalid-record');
 expect(dailyEventResult(official('2026-12-12',{bestCombo:NaN})).status).toBe('invalid-record');
});

test('evaluation is frozen, pure and does not mutate immutable historical records',()=>{
 const r=official();Object.freeze(r.tricks);Object.freeze(r);
 const original=JSON.stringify(r);
 const out=dailyEventResult(r);
 expect(Object.isFrozen(out)).toBe(true);
 expect(Object.isFrozen(out.event)).toBe(true);
 expect(JSON.stringify(r)).toBe(original);
 expect('eventId' in r).toBe(false);
 expect('rewards' in out).toBe(false);
 expect('shards' in out).toBe(false);
});

// #157 independently found that AirBrake/parachute appear in the recorded
// TrickTracker map, but pressing a utility button is NOT a new stunt family.
test('Trick Trio cannot be cleared by airbrake/parachute utility button farming or fake names',()=>{
 const onlyUtilities=official(eventDate,{tricks:{airBrake:95,parachute:95,backflip:3}});
 expect(dailyEventResult(onlyUtilities)).toMatchObject({status:'incomplete',progress:1});
 expect(dailyEventResult(official(eventDate,{tricks:{airBrake:1,parachute:1,unknown:1}})))
  .toMatchObject({status:'incomplete',progress:0});
 expect(dailyEventResult(official(eventDate,{tricks:{backflip:1,frontflip:1,corkscrew:1,airBrake:99,parachute:99}})))
  .toMatchObject({status:'complete',progress:3});
});

test('no themed event advertises an unreachable combo multiplier or impossible stunt count',()=>{
 const maximum=SCORING.comboStart+SCORING.comboStep*SCORING.comboStepTypes.length;
 expect(maximum).toBe(2.5); // rev 13: corkscrew + tuckGrab are combo steps
 expect(dailyEventForDateKey('2026-12-12').target).toBe(2);
 const combo=DAILY_EVENT_ROWS.find(x=>x.kind==='best-combo');
 expect(validateDailyEvent({...combo,target:3},combo.dateKey)).toBeNull();
 const stunt=DAILY_EVENT_ROWS.find(x=>x.kind==='trick-types');
 expect(validateDailyEvent({...stunt,target:50},stunt.dateKey)).toBeNull();
});

test('old official Daily replay identity and fixed historical date remain unchanged by event lookup',()=>{
 for(const date of ['2026-02-01','2026-11-16','2026-11-17','2026-11-29','2026-11-30','2026-12-03','2026-12-12']){
  const before=DailyPatch.infoForDateKey(date);
  const original={seed:before.seed,dailyRuleId:before.rule.id,biomeMask:before.biomeMask,
   dailyOfficial:true,hashV:2,tricks:{backflip:1},score:499,distanceM:14.9};
  const serialized=JSON.stringify(original);
  const officialBefore=isOfficialDaily(original);
  const event=dailyEventForDateKey(date);
  const result=dailyEventResult(original);
  expect(JSON.stringify(original)).toBe(serialized);
  expect(isOfficialDaily(original)).toBe(officialBefore);
  expect(DailyPatch.infoForDateKey(date)).toEqual(before);
  expect(event===null||event.seed===original.seed).toBe(true);
  expect(event===null||event.ruleId===original.dailyRuleId).toBe(true);
  expect(event===null||event.biomeMask===original.biomeMask).toBe(true);
  expect(['none','complete','incomplete','invalid-record']).toContain(result.status);
 }
});

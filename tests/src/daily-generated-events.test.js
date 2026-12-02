/** Generated Daily personal goals: dates AFTER the last curated row only. Pure; no clock or randomness.
 * The curated rows themselves are covered by daily-themed-events.test.js.
 */
import {DailyPatch} from '../../src/systems/DailyPatch.js';
import {DAILY_EVENT_ROWS,dailyEventForDateKey,generatedDailyEventFor,validateDailyEvent}
 from '../../src/systems/DailyEvents.js';

const LAST_CURATED=DAILY_EVENT_ROWS[DAILY_EVENT_ROWS.length-1].dateKey;

/** The `count` UTC date keys after `from`, consecutive. */
function datesAfter(from,count){
 const out=[];
 const t=Date.parse(`${from}T00:00:00.000Z`);
 for(let i=1;i<=count;i++)out.push(new Date(t+i*86400000).toISOString().slice(0,10));
 return out;
}
const GENERATED_DATES=datesAfter(LAST_CURATED,60);

describe('generated Daily events', () => {
 test('the same date always yields the same event', () => {
  for(const dateKey of GENERATED_DATES.slice(0,10)){
   const a=dailyEventForDateKey(dateKey);
   const b=dailyEventForDateKey(dateKey);
   expect(a).not.toBeNull();
   expect(b).toEqual(a);
   expect(generatedDailyEventFor(dateKey)).toEqual(a);
  }
 });

 test('60 consecutive generated dates all pass the unchanged validator', () => {
  for(const dateKey of GENERATED_DATES){
   const e=dailyEventForDateKey(dateKey);
   expect({dateKey,ok:e!==null}).toEqual({dateKey,ok:true});
   // Re-validating the emitted event against its own date must succeed through the existing gate.
   expect(validateDailyEvent({...e},dateKey)).not.toBeNull();
   expect(e.dateKey).toBe(dateKey);
   expect(e.id).toMatch(new RegExp(`^gen-${e.kind}-${dateKey.replace(/-/g,'')}$`));
   expect(e.name).toMatch(/^[A-Z0-9 .!+\-]+$/);
   expect(e.name.length).toBeLessThanOrEqual(24);
   expect(e.goal).toMatch(/^[A-Z0-9 .!+\-]+$/);
   expect(e.goal.length).toBeLessThanOrEqual(54);
   expect(e.goal).not.toMatch(/\b(?:SHARDS?|XP|REWARDS?|PRIZES?|CREDITS?|BITS?)\b/);
   expect(e.noReward).toBe(true);
   expect(e.noRankingEffect).toBe(true);
   expect(e.variant).toBe('OPTIONAL-PERSONAL-GOAL-v1');
  }
 });

 test('generated rows take their course identity from DailyPatch, never from the template', () => {
  for(const dateKey of GENERATED_DATES){
   const e=dailyEventForDateKey(dateKey);
   const info=DailyPatch.infoForDateKey(dateKey);
   expect({dateKey,seed:e.seed,ruleId:e.ruleId,biomeMask:e.biomeMask})
    .toEqual({dateKey,seed:info.seed,ruleId:info.rule.id,biomeMask:info.biomeMask});
  }
 });

 test('the generator spreads across every goal kind and several templates over 60 days', () => {
  const events=GENERATED_DATES.map((d)=>dailyEventForDateKey(d));
  const kinds=new Set(events.map((e)=>e.kind));
  const names=new Set(events.map((e)=>e.name));
  expect(kinds).toEqual(new Set(['trick-types','near-misses','distance-m','airtime-ms','best-combo']));
  expect(names.size).toBeGreaterThanOrEqual(8);
 });

 test('curated dates are unchanged: the curated row wins over the generator', () => {
  for(const row of DAILY_EVENT_ROWS){
   const e=dailyEventForDateKey(row.dateKey);
   expect(e.id).toBe(row.id);
   expect(e.name).toBe(row.name);
   expect(e.goal).toBe(row.goal);
   expect(e.id.startsWith('gen-')).toBe(false);
  }
 });

 test('a curated row that fails validation stays a normal Daily; the generator does not fill in for it', () => {
  const row=DAILY_EVENT_ROWS[DAILY_EVENT_ROWS.length-1];
  expect(dailyEventForDateKey(row.dateKey,[{...row,target:3}])).toBeNull();
 });

 test('dates before the first curated row have no event', () => {
  for(const dateKey of ['2000-01-01','2026-11-01','2026-11-29']){
   expect(dailyEventForDateKey(dateKey)).toBeNull();
  }
 });

 test('dates between curated rows still have no event (the generator is only after the last row)', () => {
  for(const dateKey of ['2026-12-01','2026-12-04','2026-12-10']){
   expect(dailyEventForDateKey(dateKey)).toBeNull();
  }
 });

 test('no generated event before or on the last curated date, and invalid keys stay null', () => {
  expect(generatedDailyEventFor(LAST_CURATED)).toBeNull();
  for(const key of ['2026-02-30','not-a-day','',null,undefined,{},32]){
   expect(dailyEventForDateKey(key)).toBeNull();
  }
 });

 test('with an empty curation list nothing is generated', () => {
  expect(dailyEventForDateKey(GENERATED_DATES[0],[])).toBeNull();
 });
});

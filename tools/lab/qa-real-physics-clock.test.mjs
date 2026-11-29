import test from 'node:test';
import assert from 'node:assert/strict';
import {DailyPatch} from '../../src/systems/DailyPatch.js';
import {GOLDEN_QA_UTC_DAY,withQaDailyRule} from './qa-real-physics-clock.mjs';
test('QA pins original physics day and restores production Daily method',()=>{
 const original=DailyPatch.getDailyInfo;
 assert.equal(GOLDEN_QA_UTC_DAY,'2026-11-28');
 const observed=withQaDailyRule(GOLDEN_QA_UTC_DAY,()=>{
  assert.equal(DailyPatch.getDailyInfo().rule.id,'heavyPackets');
  // Explicit date requests still mean the date they name.
  assert.equal(DailyPatch.getDailyInfo(new Date('2026-11-29T12:00:00Z')).rule.id,'featherweight');
  return DailyPatch.getDailyInfo().dateKey;
 });
 assert.equal(observed,'2026-11-28');
 assert.equal(DailyPatch.getDailyInfo,original);
});
test('QA also pins November 29 spike and restores after exception',()=>{
 const original=DailyPatch.getDailyInfo;
 assert.throws(()=>withQaDailyRule('2026-11-29',()=>{
  assert.equal(DailyPatch.getDailyInfo().rule.id,'featherweight');
  throw Error('test failure');
 }),/test failure/);
 assert.equal(DailyPatch.getDailyInfo,original);
 for(const bad of ['2026-02-30','2026-13-02','garbage'])
  assert.throws(()=>withQaDailyRule(bad,()=>{}),TypeError);
});

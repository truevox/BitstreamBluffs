/** QA ONLY: isolate real RunScene physics from the current UTC calendar day.
 * RunScene intentionally uses today's Daily modifier for ordinary typed seeds.
 * Tests and spike experiments MUST freeze that rule at create() so real Matter
 * goldens do not silently change on UTC midnight. This module changes no
 * production source or clock APIs, and restores the static method promptly.
 */
import {DailyPatch} from '../../src/systems/DailyPatch.js';

export const GOLDEN_QA_UTC_DAY='2026-11-28'; // pinned #491 original Heavy Packets physics witnesses
const DAY=/^20\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;
export function withQaDailyRule(day,fn){
 if(typeof day!=='string'||!DAY.test(day)||
  new Date(day+'T12:00:00.000Z').toISOString().slice(0,10)!==day||
  typeof fn!=='function')throw new TypeError('Invalid pinned QA UTC Daily day/callback');
 const original=DailyPatch.getDailyInfo;
 const pinnedDate=new Date(day+'T12:00:00.000Z');
 DailyPatch.getDailyInfo=function(date){
  return original.call(this,date===undefined?pinnedDate:date);
 };
 try{return fn();}
 finally{DailyPatch.getDailyInfo=original;}
}

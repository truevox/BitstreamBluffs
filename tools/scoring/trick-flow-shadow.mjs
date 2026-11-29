/** #157: disposable READ-ONLY candidate scoring contrast. Not a production
 * ScoreManager, model ABI, official Score or replay format. No game imports.
 * Always use completed VALID landing trick events; utility button actions
 * retain their stock credit but cannot inflate VARIETY or freshness.
 *
 * All hypothetical numbers are explicitly marked proposed, not owner approved.
 */
export const SHADOW_SCORING_CANDIDATE=Object.freeze({
 familyRepeatPenalty:0.10,minimumMarginal:0.60,extraFamilyBonus:0.15,
 maximumVarietyBonus:0.45,priorLandingWindow:4,
});
export const STUNT_FAMILIES=Object.freeze({
 backflip:'backflip',frontflip:'frontflip',
 helicopterCCW:'helicopter',helicopterCW:'helicopter',
 corkscrew:'corkscrew',
});
const UTILITY=new Set(['airBrake','parachute']);
const roundPoints=n=>Math.round(n);
const validType=t=>Object.hasOwn(STUNT_FAMILIES,t)||UTILITY.has(t);
const validNumber=x=>Number.isFinite(x)&&x>=0&&x<=Number.MAX_SAFE_INTEGER/1000;
const invalid=()=>{throw new TypeError('Invalid developer-only completed-trick receipt');};
export function normalizeLanding(landing){
 if(!landing||!['good','perfect','sloppy','crash'].includes(landing.quality)||
  !Array.isArray(landing.tricks)||landing.tricks.length>1024||
  !validNumber(landing.banked)||!validNumber(landing.bonus)||
  !Number.isInteger(landing.tick)||landing.tick<0)invalid();
 const tricks=[];
 for(const t of landing.tricks){
  const row=Array.isArray(t)?t:[t.tick,t.type,t.count,t.value];
  if(row.length!==4||!Number.isInteger(row[0])||row[0]<0||row[0]>landing.tick||
   !validType(row[1])||!Number.isSafeInteger(row[2])||row[2]<1||row[2]>1024||
   !Number.isSafeInteger(row[3])||row[3]<0||!validNumber(row[3]))invalid();
  tricks.push({tick:row[0],type:row[1],count:row[2],value:row[3],
   family:STUNT_FAMILIES[row[1]]||null});
 }
 // Prevent arbitrary out-of-order receipts and cumulative-rotation double-pays.
 for(let i=1;i<tricks.length;i++)if(tricks[i].tick<tricks[i-1].tick)invalid();
 const counts=new Map();
 for(const t of tricks){
  const previous=counts.get(t.type)||0;
  if(t.count<=previous)invalid();
  counts.set(t.type,t.count);
 }
 if(landing.quality==='crash'&&(landing.banked!==0||landing.bonus!==0))invalid();
 const raw=tricks.reduce((s,t)=>s+t.value,0);
 if(landing.quality!=='crash'&&landing.banked>0&&raw===0)invalid();
 return {quality:landing.quality,tick:landing.tick,banked:landing.banked,
  bonus:landing.bonus,tricks,raw};
}
/** Pure candidate shadow projection, no mutation of any original input.
 * Fatigue counts one actual occurrence per cumulative trick event; repeated
 * landings remain fresh only after the bounded *four completed landings*
 * window, not simply one new jump. Variety counts stunt FAMILIES, not keys.
 * The original final banked/raw quotient captures stock combo, flow and zone
 * multiplicative effects. This is an approximation, not a new authoritative
 * ScoreManager implementation; verify the attribution separately before tuning.
 */
export function compareTrickFlow(completedLandings,config=SHADOW_SCORING_CANDIDATE){
 if(!Array.isArray(completedLandings)||completedLandings.length>4000||
  !Number.isFinite(config.familyRepeatPenalty)||config.familyRepeatPenalty<0||
  config.familyRepeatPenalty>1||!Number.isFinite(config.minimumMarginal)||
  config.minimumMarginal<=0||config.minimumMarginal>1||
  !Number.isFinite(config.extraFamilyBonus)||config.extraFamilyBonus<0||
  config.extraFamilyBonus>1||!Number.isFinite(config.maximumVarietyBonus)||
  config.maximumVarietyBonus<0||config.maximumVarietyBonus>1||
  !Number.isSafeInteger(config.priorLandingWindow)||config.priorLandingWindow<1||
  config.priorLandingWindow>16)invalid();
 const history=[];
 let priorTick=-1;
 const rows=completedLandings.map((candidate,index)=>{
  const landing=normalizeLanding(candidate);
  if(landing.tick<=priorTick)invalid();
  priorTick=landing.tick;
  if(landing.quality==='crash'){
   history.length=0;
   return {landing:index+1,tick:landing.tick,quality:'crash',stockBanked:0,
    shadowBanked:0,bonus:0,stuntRaw:0,utilityRaw:0,
    fatigueAdjustment:0,varietyAdjustment:0,varietyFamilies:[],
    detail:[],note:'Crash forfeits pending tricks; no new fatigue state'};
  }
  const seenHere=new Map(),familySet=new Set(),detail=[];
  let stuntRaw=0,utilityRaw=0,stuntFatigued=0;
  for(const t of landing.tricks){
   if(!t.family){
    utilityRaw+=t.value;
    detail.push({type:t.type,family:null,raw:t.value,freshness:1,
     adjusted:t.value,stunt:false});
    continue;
   }
   const previous=history.reduce((sum,h)=>sum+h.filter(f=>f===t.family).length,0)+
     (seenHere.get(t.family)||0);
   const freshness=Math.max(config.minimumMarginal,
    1-config.familyRepeatPenalty*previous);
   const adjusted=t.value*freshness;
   stuntRaw+=t.value;stuntFatigued+=adjusted;
   detail.push({type:t.type,family:t.family,raw:t.value,freshness,adjusted,stunt:true});
   seenHere.set(t.family,(seenHere.get(t.family)||0)+1);
   familySet.add(t.family);
  }
  const distinct=familySet.size;
  const varietyRate=Math.min(config.maximumVarietyBonus,
   Math.max(0,distinct-1)*config.extraFamilyBonus);
  const finalRaw=utilityRaw+stuntFatigued*(1+varietyRate);
  const stockMultiplier=landing.raw>0?landing.banked/landing.raw:0;
  const shadowBanked=roundPoints(finalRaw*stockMultiplier);
  if(!Number.isSafeInteger(shadowBanked)||shadowBanked<0)invalid();
  // A family appears once PER ACTUAL COMPLETED TRICK OCCURRENCE.
  history.push(landing.tricks.filter(t=>t.family).map(t=>t.family));
  while(history.length>config.priorLandingWindow)history.shift();
  return {landing:index+1,tick:landing.tick,quality:landing.quality,
   stockBanked:landing.banked,shadowBanked,bonus:landing.bonus,
   stuntRaw,utilityRaw,stockMultiplier,varietyRate,
   fatigueAdjustment:stuntFatigued-stuntRaw,
   varietyAdjustment:stuntFatigued*varietyRate,
   varietyFamilies:[...familySet].sort(),detail};
 });
 const totals=rows.reduce((out,row)=>{
  out.stockBanked+=row.stockBanked;
  out.shadowBanked+=row.shadowBanked;
  out.landingBonus+=row.bonus;
  out.fatigueRawAdjustment+=row.fatigueAdjustment;
  out.varietyRawAdjustment+=row.varietyAdjustment;
  return out;
 },{stockBanked:0,shadowBanked:0,landingBonus:0,
  fatigueRawAdjustment:0,varietyRawAdjustment:0});
 return {kind:'UNAPPROVED_DEV_ONLY_TRICK_FLOW_SHADOW',config:{...config},rows,totals:{
  ...totals,stockIncludingLandingBonus:totals.stockBanked+totals.landingBonus,
  shadowIncludingLandingBonus:totals.shadowBanked+totals.landingBonus,
  differenceBanked:totals.shadowBanked-totals.stockBanked},
  warning:'NOT real player scoring, source changes, verified trick outcomes, or approved coefficients'};
}

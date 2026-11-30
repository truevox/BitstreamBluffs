/** Developer-only #127 real-physics interpretation. Proving a single scripted
 * trajectory can pass a hazard is NOT proving normal human fairness; a failed
 * script cannot prove a generated course is impossible.
 */
const VALID_STATUS=Object.freeze([
 'passed-target-unprotected','passed-target-assisted',
 'unverified-target-passed-position','died-near-pinned-target',
 'died-before-clearance','horizon-ended-before-clearance',
 'unknown-incomplete',
]);
export {VALID_STATUS};
export function classifyReachabilityTrial(trial){
 if(!trial||!trial.target||trial.realEngine!=='production-RunScene-PhaserMatter-120Hz'||
  trial.recorderFailures!==0||!Array.isArray(trial.checkpoints)||
  trial.checkpoints.some((p,i)=>p.tick!==120*(i+1)||
   !/^xxh32x2:[0-9a-f]{16}$/.test(p.combined))||
  trial.checkpoints.length!==Math.floor(trial.tick/120)||
  !Number.isSafeInteger(trial.tick)||trial.tick<1||
  !Number.isSafeInteger(trial.ticksRequested)||trial.tick>trial.ticksRequested||
  !Number.isFinite(trial.endX)||!Number.isFinite(trial.maxX)||
  typeof trial.crashed!=='boolean')
  throw new TypeError('INVALID_REAL_MATTER_CAUSAL_TRIAL');
 if(/^(?:warn-response-(?:250|450)|go-response-(?:150|250))$/.test(trial.policy||'')){
  const reaction=trial.reactionEvidence,ms=Number(trial.policy.split('-').at(-1)),
   goPolicy=trial.policy.startsWith('go-');
  if(!reaction||reaction.signalDerivedFromActualTracker!==true||
   reaction.idealOracleDisabled!==true||
   !Array.isArray(trial.hops)||trial.hops.length>1||
   typeof reaction.responseUnableToHop!=='boolean')
   throw TypeError('ISSUE127_FAKE_REACTION_SIGNAL');
  const warn=reaction.warningSeenTick,scheduled=reaction.responseScheduledTick,
   go=reaction.goCueSeenTick;
  if(warn===null){
   if(scheduled!==null||reaction.firstWarningMs!==null||trial.hops.length||go!==null)
    throw TypeError('ISSUE127_HOP_WITHOUT_WARNING');
  }else{
   if(!Number.isSafeInteger(warn)||warn<1||warn>trial.tick||
    !Number.isFinite(reaction.firstWarningMs)||
    reaction.firstWarningMs<0||
    (go!==null&&(!Number.isSafeInteger(go)||go<warn||go>trial.tick)))
    throw TypeError('ISSUE127_BAD_WARNING_TIMELINE');
   const sourceTick=goPolicy?go:warn;
   if(scheduled!==(sourceTick===null?null:sourceTick+Math.ceil(ms*120/1000)))
    throw TypeError('ISSUE127_BAD_WARNING_TIMELINE');
  }
  for(const hop of trial.hops){
   if(warn===null||hop.tick!==scheduled||hop.tick>trial.tick||
    hop.signal!==(goPolicy?'ground-telegraph-go':'ground-telegraph-warn')||
    hop.reactionMs!==ms||
    hop.grounded!==true||reaction.responseUnableToHop)
    throw TypeError('ISSUE127_ORACLE_DISGUISED_AS_REACTION');
  }
  if(scheduled!==null&&scheduled<=trial.tick&&trial.hops.length===0&&
   !reaction.responseUnableToHop)
   throw TypeError('ISSUE127_MISSING_RESPONSE_OUTCOME');
 }
 const targetSpotted=Boolean(trial.observedTarget&&
  trial.observedTarget.id===trial.target.id&&
  trial.observedTarget.chunk===trial.target.chunk&&
  Math.abs(trial.observedTarget.spawnX-trial.target.x)<.01);
 const base={observedTarget:targetSpotted,physicalClearanceWitness:false,
  noImpossibilityOrHumanFairnessClaim:true};
 if(trial.clearanceTick!==null){
  if(trial.maxX<=trial.target.x+trial.target.clearancePx)
   throw TypeError('UNWITNESSED_CLEARANCE_POSITION');
  if(!Number.isSafeInteger(trial.clearanceTick)||trial.clearanceTick<0||
   trial.clearanceTick>trial.tick)throw TypeError('UNTRUSTED_CLEARANCE_TICK');
  if(!targetSpotted)return {...base,status:'unverified-target-passed-position'};
  const assisted=trial.shieldedAtCrossing||trial.boostedAtCrossing||
   trial.everProtected;
  return {...base,status:assisted?'passed-target-assisted':'passed-target-unprotected',
   physicalClearanceWitness:true};
 }
 const nearCrash=trial.crashed&&trial.crashInfo?.hazardId===trial.target.id&&
  Math.abs(trial.endX-trial.target.x)<240;
 if(nearCrash&&targetSpotted)return {...base,status:'died-near-pinned-target'};
 if(trial.crashed)return {...base,status:'died-before-clearance'};
 if(trial.tick===trial.ticksRequested)
  return {...base,status:'horizon-ended-before-clearance'};
 return {...base,status:'unknown-incomplete'};
}

/** Validate that the object has only the few grounded status labels. Any
 * verdict like "unreachable", "fair", "verified" fails closed. */
export function verifyReachabilityLabel(entry){
 if(!entry||!VALID_STATUS.includes(entry.interpretation?.status)||
  entry.interpretation.noImpossibilityOrHumanFairnessClaim!==true)
  throw new TypeError('ISSUE127_UNGROUNDED_FAIRNESS_LABEL');
 const recomputed=classifyReachabilityTrial(entry.run);
 if(JSON.stringify(entry.interpretation)!==JSON.stringify(recomputed))
  throw Error('ISSUE127_LABEL_DOES_NOT_MATCH_REAL_CAUSAL_TRIAL');
 return recomputed;
}

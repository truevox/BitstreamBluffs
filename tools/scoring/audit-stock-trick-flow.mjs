/** Source-bound historical scored trick events, no live-control simulation.
 * Compares proposal to exact recorded score at source fixture. Does not imply
 * SIM11 fixture matches current game physics or a human playtest.
 */
import evidence from '../../tools/qa/fixtures/trick-baseline-sim11.json' with {type:'json'};
import {compareTrickFlow,SHADOW_SCORING_CANDIDATE} from './trick-flow-shadow.mjs';
const result=compareTrickFlow(evidence.expected.landings);
if(result.totals.stockIncludingLandingBonus!==evidence.expected.trickPoints)
 throw Error('Historical scoring receipt did not reconcile');
const sensitivity=[];
for(const floor of [0.6,0.8,0.9])for(const penalty of [0.05,0.1]){
 const config={...SHADOW_SCORING_CANDIDATE,minimumMarginal:floor,familyRepeatPenalty:penalty};
 const audit=compareTrickFlow(evidence.expected.landings,config);
 sensitivity.push({floor,penalty,banked:audit.totals.shadowBanked,
  changePercent:Math.round((audit.totals.shadowBanked/result.totals.stockBanked-1)*10000)/100});
}
const output={kind:'DEV_ONLY_PROPOSAL_NO_RANKED_SCORE',
 historicalFixtureSource:evidence.sourceCommit,fixtureSourceBundle:evidence.entry,
 fixtureSeed:evidence.seed,fixtureTickCount:evidence.endTick,
 historicExpectedTrickPoints:evidence.expected.trickPoints,
 sourceData:'Preexisting actual Chromium scored trick + landing events, not a replay in current code',
 sensitivity,...result};
console.log('TRICK_FLOW_SHADOW_HISTORICAL_RECEIPT',JSON.stringify(output));

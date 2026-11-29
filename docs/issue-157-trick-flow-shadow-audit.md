# P1 #157 — shadow-only Trick Flow scoring A/B, no production balance change

## Status

**Design experiment, NOT approved coefficients or shipping gameplay.** The owner-endorsed direction is to reward technique diversity without destroying the joyful aerial toy. Exact floor, repeat penalty, variety cap, score display, and loop timing have **not** been owner-approved. This module lives ONLY in `tools/scoring/`, is not imported by `src/`, does not modify SIM_REVISION, ScoreManager, stored runs, replay, public leaderboards, or rewards. The input is an already-recorded real Chromium scoring fixture, **not a new current-SIM engine run** and not Colin Dunleavy's original playthrough.

### Source receipt

The pre-existing exact-bundle fixture `tools/qa/fixtures/trick-baseline-sim11.json` comes from historical source commit `8dd230bfc7db8f3eed7e73bb0a0b0fb92b`, a scripted stock `sim-11` course in Chromium. It records three completed (perfect/good/good) landings at ticks 246, 608, 920. Each has exactly one paid AirBrake event, one paid parachute event, and four **cumulative** corkscrew events (counts 1,2,3,4). These events earn 44+45 utility points plus 3591 stunt points per landing, with actual **11,040 banked trick points + 20 perfect landing points = 11,060 total trick/bonus**. The source fixture is reconciled exactly against that original recorded sum. Its 4th trick-tuple value is the historical **marginal** point increment, not four independent all-in-one spins. Do not retcon the past source into today’s new physics.

`tools/scoring/trick-flow-shadow.mjs` accepts **only validated completed landing receipts**, never raw keypresses or pending pre-landing tricks. An `airBrake` physical one-shot and a sustained parachute may retain their legitimate original scoring but NEVER qualify as a new STUNT family; only `backflip`, `frontflip`, `helicopterCW/CCW` (together one family) and `corkscrew` count for variety/freshness. Actual crash receipts bank zero and reset the candidate's history. Each actual cumulative spin increment counts exactly once, no retroactive entire-combo re-valuation.

The read-only proposed shadow computation attenuates each **stunt marginal point increment** with `max(floor, 1 − penalty × [same-family occurrences within current landing and previous 4 completed landings])`; then awards a capped variety rate based on distinct valid stunt families in that landed combo. Utility points and flat landing bonuses are not fatigued or variety-boosted. The historical `banked / sum(marginal event points)` quotient is held constant per landing to preserve the original *effective* combo/flow/zone amplification while comparing the proposed raw component changes. This is an approximation, **not** a new authoritative award formula: it cannot disambiguate the separately rounded live combo/flow/zone operation sequence. Future proposal must use a true live ScoreManager instrumented attribution, replay goldens, new SIM_REVISION and real playtest A/B before touching production.

## Numerical candidate — one historical repetitive pattern ONLY

| Hypothetical minimum marginal stunt credit | Hypothetical per-prior-occurrence penalty | New banked trick points | Change from 11,040 |
|---:|---:|---:|---:|
| 60% | 5% | 8,032 | −27.25% |
| 60% | 10% | 7,313 | **−33.76%** |
| 80% | 5% | 9,177 | −16.87% |
| 80% | 10% | 8,959 | −18.85% |
| 90% | 5% | 9,999 | −9.43% |
| 90% | 10% | 9,979 | −9.61% |

All comparisons preserve the separate **+20** original landing bonus. The illustrative default proposal `floor=.60`, penalty `=.10`, +15% per additional distinct stunt family capped at +45%, 4 prior completed landings yields **7,313 banked**, or 7,333 including the original +20 landing bonus. The historically observed all-corkscrew pattern gains **zero** diversity, despite also scoring two utility-control events each flight.

**Important game-feel warning:** reducing an already valid spectacular corkscrew combo by a third may make an excellent player feel punished. A 90% floor is a much gentler hypothesis, not an endorsed solution. The real trick exploit may also reflect survivor pressure, airtime, AirBrake/parachute utility points, and BSOD chase. Do not let this scoring proposal mask any of those distinct causes.

## Tests and next acceptance

`npm run test -- --runInBand tests/scoring/trick-flow-shadow.test.js` runs 16 tests validating exact original 11,060 score, utility exclusions, same-family helicopter directions, four-landing freshness, A/B alternation, crash forfeiture, 60% positive marginal floor, bounded headroom, malformed/faked receipts, and immutable original input. Synthetic counterfactual mixed-family receipts with **identical input marginal points** show the *provisional math* rewards variety, not that humans can execute equally risky combos. `node tools/scoring/audit-stock-trick-flow.mjs` prints the source-bound full audit and sensitivity grid. Exact-head GitHub CI reruns these plus current ScoreManager/TrickTracker regression tests; it does NOT claim player-approved scoring.

Remaining issue #157 acceptance: recorded *current* game and input tapes of repeated aerial farming under multiple biomes; real varied high-skill recordings, matched risk/hazard exposure and novice outcomes; source-bounded replay identity with versioned score rules if changed; independent blind human A/B listening/playing and approval of formula/labels before shipping. Keep #157 **OPEN**. Underlying human movement physics, music and input freedoms remain unchanged.

**Provenance:** prior archived scored Playwright fixture is external tool evidence, owner-approved *direction* comes from #157, and all coefficients / arithmetic / hypotheses in this document are Gal Friday engineering proposals, **not Marvin approvals**.

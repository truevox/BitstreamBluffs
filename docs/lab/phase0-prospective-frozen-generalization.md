# #454 — prospective frozen policy generalization, disjoint 40-course cohort

**Commercial question:** does the already frozen and trained Gen-2 champion
produce robust physical gains on previously unseen terrain, **including
against its actual Gen-1 selected ancestor**, rather than only the scripted
QA Push/Hop baseline? This is about *genuine* RunScene/Matter performance,
not a player reward, score, approved model ABI or two-minute guided Lab.

## Integrity boundary fixed before any prospective course was executed

A standalone **preregistered seed-and-threshold plan was COMMITTED AND PUSHED
before evaluation**, Git SHA `dcd5eaa18bf7cf3a336ca3a789faf44d9152217b`.
The immutable plan file is
`tools/lab/spike/evidence/phase0-prospective-v1-plan.json`. It specifies:
40 deterministic never-before-evaluated labels
`phase0-prospective-blind-20261129-v1-course-001` through `-040`,
10 seconds maximum of genuine 120-Hz RunScene/Matter for each course,
`2026-11-29` UTC Daily rule, the **same original frozen source weights**
from the committed 2026-11-29 training evidence, and three arms: final Gen-2,
original selected Gen-1, and scripted neutral QA baseline. Source file hash
`75113fe323b9aa3c84dccd28bb03e078bbc9ab401c1332038659a04e2c0d5e99`
was checked before the first course. The plan demands ≥5 m mean paired gain
AND improvements on ≥24/40 fresh seeds **separately against EACH comparator**.
The script does not select, train, mutate, merge, or optimize policies; its
course order and comparison thresholds are frozen. This is prospective
validation, not 30 separately initialized training searches.

These seed strings never appear in the original four training or thirty
already-inspected held-out courses, and differ from the contemporaneous
independent 30-seed two-horizon experiment (`phase0-blind-...` salted hashes)
executed by another QA branch. No synthetic physics, TAS training, or AI
results distilled as player demonstrations.

## Execution correction and outcome handling

The first local attempt stopped on course 6 due to an overly strict **QA
witness-availability check**: some genuine RunScene episodes have no
`ghostRecorder.fingerprints` (e.g., when an episode crashes before recording
starts). This was an evidence-collection validation error, not a training or
physics error. It produced **no final aggregate result**. We kept the same
precommitted seeds, models and thresholds. The reporter now stores
`recorderAvailable:false` and `recorderFingerprints:null` where genuinely
absent rather than fabricating a valid recorded tape; actual terminal
position, score, crash, tick and causal checkpoint witnesses remain recorded.

## First prospective result (preregistered criteria unchanged)

**On the 40 precommitted previously uninspected course seeds, all 120 real
RunScene/Matter episodes completed. Both separately predeclared paired
criteria PASSED** without policy retraining or replacing any seed:

| Frozen controller | Mean physical distance | Crashed courses |
|---|---:|---:|
| Gen-2 final champion | **230.168 m** | **6/40** |
| Actual Gen-1 trained winner | 218.733 m | 7/40 |
| Scripted QA Push/Hop baseline | 215.678 m | 8/40 |

Gen-2 vs Gen-1 mean gain **+11.435 m**, positive on **38/40** courses;
Gen-2 vs scripted QA baseline **+14.490 m**, positive on **37/40** courses.
Those were compared to the **already committed** +5 m mean and >=24/40
paired-wins criteria. No trained weights were changed and all regressions are
included in the source receipt. The first validation-script attempt stopped
at course 6 (missing optional recorder witness) and had no final aggregate
report; the same precommitted experiment was rerun after correcting only
evidence-collection typing. The original runner/policy source SHA remains
identical to archived #516 proof. Local validation: six preregistration and
receipt-integrity tests, including deliberate tamper negatives, pass. **The
independent exact-head GitHub full-episode replay is required before merge.**

This new result is evidence of some policy-learning generalization, but not a
statistical guarantee of future courses; it may still reflect one favorable
training initialization or the current short 10-second evaluation horizon.
No unseen human player watched it train; physical Chromebook performance
remains unknown. The separate concurrent 30-course two-horizon trial and
30-initialization study are distinct, not pooled as if they were one test.

The final JSON receipt
`tools/lab/spike/evidence/phase0-prospective-v1-results.json` contains ALL
120 distinct actual real-Matter evaluated episodes and per-course signed
physical distance deltas, actual crash counts, true terminal ticks and native
causal fingerprints. The CI workflow independently repeats **all 120** in a
fresh Chromium running the original Vite-served RunScene/Matter modules at the exact PR head, comparing the
entire physics evidence against the committed receipt, not just mean gains.
The test job MUST be red if any causal evidence or model identity differs.
Disappointing training results are still *successful reproducible evidence*,
not permission to weaken the declared physical threshold or cherry-pick seeds.

**Limits:** 40 distinct deterministic course labels are not cryptographically
secret and don't prove real user play diversity. These are 10-second physics
runs, not a player watching a brain train for two minutes. It tests ONE
already-frozen successful training initialization, not 30 independent
population starts; no real low-powered Chromebook was benchmarked, no
live Autopilot, leaderboard, Verified reward or monetization is enabled.
Do not call this P0 #454 complete until controlled unfamiliar-player testing,
independent training-start replication, and physical hardware measurements.

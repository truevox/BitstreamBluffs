# P1 #247 — current SIM9 AirBrake owner-approved retune closure review

**Owner choice already shipped:** the actual `PHYSICS.airBrakeDecel=0.60`
instant speed-loss and `TUNING.airBrakeLiftBudgetFraction=0.40` unchanged
upward impulse, no sustained hover/float or gravity reduction. Marvin approved
that feel explicitly on 2026-11-23; shipping implementation was merged
in [#300](https://github.com/truevox/BitstreamBluffs/pull/300) as
`9e0258076eab0e8edd8aa1d551090efb3d5a32e3` on 2026-11-24, not stale
SIM7 draft #248. This does not imply the unrelated score-farming trick meta
#157 or optimized infinite BSOD escape #128 is resolved.

## Why a second current-source evidence record is justified

The prior 24-seed retune comparison in #247 was recorded from a proposed
**SIM7** branch, now superseded. It is not evidence that the released
SIM9+ code still behaves the same. Here, a separate CLEAN worktree at commit
`2c2e2347f2a0cc42ceb99944dde101af207f3326`, SIM_REVISION=9, independently
ran the present native `tools/exploits/run-exploits.mjs` against all
**24 exact deterministic seeds `sim-01`…`sim-24`** and four fixed policies
(`handsOff`, `flip`, `canopyHop`, `canopyFlip`). This is source-locked
post-release QA, **NOT a new gameplay change or proposal for an unreviewed
coefficient**.

Command:

```bash
OUT_DIR=/tmp/bsb247-local-qa \
  node tools/exploits/run-exploits.mjs \
  --seeds 24 --policies handsOff,flip,canopyHop,canopyFlip \
  --baseline flip --maxM 3000 --maxSec 90 --workers 4 --biomeMask 0
```

Each policy's per-seed data contains physical distance, score, active AirBrake
and parachute frame exposure, max isolated airtime, crash/end reason, censoring
at 90 seconds and minimum/terminal actual BSOD gaps. All raw records are
archived losslessly at
[`issue247-current-sim9-24seed-20261130.json.gz`](issue247-current-sim9-24seed-20261130.json.gz),
with committed gzip SHA-256, original source hashes and recomputed summaries
in the adjacent `*.provenance.json`. The new
`tools/exploits/verify-247-sim9-closure.mjs` checks all 96 run identities,
seed pairing, source SHA and observed control counters. Deliberate record
falsification tests cover removed/duplicated seeds, advertised fake gains,
source drift and invalid SIM revision. The exact-head GitHub workflow checks
that archive *plus* the current owner-approved movement/BSOD recovery tests.

## Measured four-arm result

*The source-stamped raw record and computed summary supply the authoritative
metrics; no inference from outdated SIM7 baseline is used.*

| SIM9 policy | Runs | Median score | Median longest airborne interval | 90s right-censored | Fatal crashes | Sampled AirBrake active frames |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| handsOff | 24 | 332.5 | 0.919 s | 0/24 | 24/24 | 0 |
| flip only | 24 | 1,091 | 1.059 s | 0/24 | 24/24 | 0 |
| canopyHop | 24 | 4,586 | 2.450 s | **21/24** | 3/24 | 32,838 |
| canopyFlip | 24 | 6,389.5 | 2.452 s | **14/24** | 10/24 | 21,854 |

**An important unresolved gameplay issue:** on these current-SIM9 seeds,
canopyFlip scores higher than flip-only in **24/24** paired cases. This is
not a balance victory or proof the overall canopy/scoring exploit is cured.
The existing [#157](https://github.com/truevox/BitstreamBluffs/issues/157)
Trick Flow anti-farming and [#128](https://github.com/truevox/BitstreamBluffs/issues/128)
BSOD inevitability/escape research remain **OPEN**. The right-censored
90-second runs are not guaranteed survival after that cap. The tested
retune's *instant* one-shot horizontal speed cost, absence of continuous
AirBrake float and unchanged vertical impulse are supported by source and
the owner-approved movement/fingerprint tests. Those limited mechanics are
what [#247](https://github.com/truevox/BitstreamBluffs/issues/247) closes.

The exact compressed archive SHA-256 is
`befb7bcbfb2ef57966093aea6bb3911ed3e6143fbdc6c3053ae0ece4561f14ff`
(uncompressed JSON SHA-256
`eb263de09759b49008fd1bd8b3bd2d48dde2a15b58b49a5d982ccb9c037be6c6`).
The original exploit-factory `--reuse` record completeness check and the
independent final auditor both accepted the 96-run matrix. Source/physics
path hash and raw data remain in committed provenance rather than merely
an ephemeral local screenshot. Four deliberate bad-record unit tests pass.


The purpose is to confirm the shipped retune and preserve QA evidence, NOT to
promise every exploit eliminated. Survival up to the 90-second cap is
**right-censored**, not an undefeated safe infinite run. The 24 seeds exercise
a scripted policy set, not a player cohort or an optimized adversarial TAS.
Chromium is headless; physical Steam Deck/Chromebook feel needs its own
separate release QA when relevant, not a retroactive assertion here.

**Unchanged:** score/reward economy, pursuit tuning, physics constants,
SIM9 ruleset, all historical replay archives, player version and active
production game. No stale draft #248 merge. #247's production AirBrake
implementation and its source-specific 24-seed acceptance evidence are the
closure target; broader score-farming or BSOD inevitability are retained in
already-existing #157 and #128 rather than opening replacement issues.

*This evidence write-up is Gal Friday QA review, not a new Marvin decision.*
[skip netlify]

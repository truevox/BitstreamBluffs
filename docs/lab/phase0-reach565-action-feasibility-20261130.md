# P0 #565 — legal player-action feasibility on genuine SIM9 Matter

**Positive for local physical hazard clearance; negative for whole-run
reliability.** This is explicitly private, source-locked root-cause physics
research using *already exposed* #543 TRAIN courses. It does **not** show a
competent AI, a human player demonstration, a new trained model, a ranked
ghost, or any 60-second survivor. No game physics, ruleset, reward, AI weights,
Steam content, leaderboard or player data was changed.

## First study — honestly invalid as a hop-search efficacy result

The original bound was frozen in Git as
[`phase0-reach565-plan.json`](../../tools/lab/spike/phase0-reach565-plan.json)
(commit `612a5d5f`), and real RunScene/Matter source and script were committed
and pushed as `c6a2038a3ddd46c6b0b4afe853302b03f007d495` **before**
28/28 real-Matter episodes ran. Those 28 recordings are preserved, without
editing, as `evidence/phase0-reach565-v1-nonactuating-20261130.json.gz`
(SHA-256 `5c929574b248e279b34e913fb316e0b686bc1e72d9d425255eb144d0103b1c1d`).
All 28 died and **zero scheduled hop overrides actually fired**. Both frozen
risk controllers were *already airborne* when the target fatal packetSpike
first came into the 1000px warning window (near ticks 1466 and 1467). Thus
those 28 trials **do not** establish that legal hops are too weak. A player
cannot issue a genuine grounded takeoff while already flying. This failed
instrumentation outcome, and the fact that it motivated the follow-up, must
remain explicit rather than being erased as inconvenient data.

## Second study — publicly traceable postpilot adaptation, fixed before rerun

Only **after** the first pilot, the adaptively designed
[`phase0-reach565-plan-v2.json`](../../tools/lab/spike/phase0-reach565-plan-v2.json)
was separately committed in `b2bf416f`, together with the intact v1 archive.
This **is not** an independently held-out or preregistered-before-v1 search.
The original v2 code and source digest were committed and pushed as
`01c8747152d915488b681168f20b934ba6786939` before *any* original v2 episodes.
After the P1 #155 Drone→Original camera handoff correction changed `RunScene.js`, the exact same frozen 36-episode plan was freshly re-executed against source commit `708e637580bb0cfc5357f216759cee970b4ee722`. This was a provenance recapture, not a new search or new blind cohort; the immediately prior Pulp-source receipt and original v2 receipt remain preserved in Git history.

On exactly two previously opened #543 **TRAIN** seeds, both from frozen
initialization 1 (courses 1 and 3), existing frozen 27-weight risk policy
crashed at packetSpike hazards at 354.106m and 391.689m. Search is hard capped
at **18 fixed action arms per seed, 36 total episodes, at most 7200 real 120Hz
ticks per episode and 259,200 possible ticks**. Every intervention starts a
FRESH deterministic native `RunScene` + Matter life from that seed, original
weights and date 2026-11-29, not a cloned or teleported scene. The tested
prefix is the real from-tick-zero deterministic trajectory; there is no
unsupported Matter savestate branching.

V2 uses ONLY the existing normal input pad: temporarily block the risk
controller's premature hop requests starting 70, 100 or 130m before its
original known fatal location, then issue one ordinary `pressed.hop` while
**actually grounded** at a predetermined target hazard ETA threshold of
250, 400, 550 or 700ms. The same finite prereg also tests two suppress-only
controls, the unmodified original controller, two legal landing-tilt
variations, and a push variation. Each arm and its parameters were frozen
before the v2 browser measurement. The oracle gets prior fatal locations,
trial-and-error across 18 arms, and future exposure of an old training
course: **it is deliberately not a fair human or AI baseline.**

Success on a **single targeted obstacle** is narrowly defined: the sled must
cross the exact identified canonical packetSpike's world X, move at least
**120 physical pixels beyond it**, actually land on terrain with
`sled.grounded===true`, and have genuine measured progress at least **8m
past the original fatal location** without having died. A jump animation,
pass-by in midair, larger score, another cause of death at the same obstacle,
or a fake prewritten cleared field is not success.

## Real-Matter result

| Previously opened TRAIN course | Original frozen-risk death | Tested v2 candidates | Actual forced Hop candidates | Verified first safe touchdowns | Distinct successful causal paths | Full 60s survivors | Longest distance seen, even if later crashed |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Start 1 · course 1 | packetSpike at 354.106m | 18 | 15 | **10** | **4** | **0** | 721.187m (later badLanding) |
| Start 1 · course 3 | packetSpike at 391.689m | 18 | 15 | **10** | **10** | **0** | 862.044m (later terrain collision) |
| **Total** | Both original runs fatal | **36** | **30** | **20** | **14** | **0** | Not a survival milestone |

The 36 runs executed **72,402 advancing native Matter physics ticks**;
recorded outcomes: **30 hazard crashes, 4 bad landings, 2 terrain deaths**.
The ten reported successes per course aren't ten statistically independent
controllers. Some input suppression thresholds produced the **same exact
causal fingerprint sequences**. Unique successful paths are only **4 + 10**.
The first legal safe touchdown is not full-run success; all 36 episodes
ultimately died before 60 seconds.

A concrete witnessed action on start 1/course 1 suppresses early hop and
triggers a legal grounded hop at approximately 250ms ETA (at native tick
1623); actual hazard-clearance touchdown at tick 1708, 365.976m, 206.7px
beyond the original spike. It subsequently reaches 721.187m before a
badLanding. On the second course, other precommitted alternatives clear and
land well beyond the original 391.689m spike, some later reaching 862m.

This positive result rules out a blanket claim that those particular
packetSpike encounters are physically unavoidable. It does **not** prove
that other terrain obstacles or nonbase biomes are controllable; it does not
show the linear-27 controller knows how to withhold a hop to create an
appropriate takeoff window. The likely next engineering focus is controller
**state/observation and action timing** (e.g., hold a grounded launch for a
known target rather than blindly hopping), separately evaluated on new
unopened TRAIN/HOLDOUT starts. No new blind cohorts were run or authorized
here. #24 / #454 / #529 and the original **>=27/30** independently verified
learning bar remain OPEN.

## Evidence, independent verification, and privacy firewall

- The complete v2 raw 36-episode archive is
  `evidence/phase0-reach565-v2-20261130.json.gz`, SHA256
  `7c918549638bf01975a5ef3bcde5b2466167fd4c9c804066ab2543443eb0c7f2`.
  The current `.provenance.json` pins the Pulp source commit
  `708e637580bb0cfc5357f216759cee970b4ee722` and source digest
  `a3c929a08a3b71aeca4d3767ea90209d71ea88f6b8f0f79b3b0db4ee3c01bf9e`,
  plus the original v1 and #543/#563 archives, unchanged plan, recomputed
  summary and author scope. The earlier `c08ed18...` receipt remains in Git
  history and was not silently relabelled.
- `node tools/lab/spike/phase0-reach565-v2-audit.mjs` cross-checks every
  claimed action, original fatal course, conditional first grounded touchdown,
  original source bytes, complete 36-run arm matrix and all commitments.
- `node --test tools/lab/spike/phase0-reach565-v2-audit.test.mjs` includes
  hostile mutations: forged safe touchdown, impossible distance/terrain
  clearance, missing arm, forged hop press, changed owner/provenance, fake
  survivor and attempt to classify a machine trajectory as training data.
- `node tools/lab/spike/phase0-reach565-v2-browser-replay.mjs` compiles
  native RunScene/Matter in a **fresh** Chromium session, reruns all 36
  original full episodes from their old seed and frozen weights, and compares
  every full physics checkpoint fingerprint, legal input event, fatal cause,
  crash tick, measured progress and first native touchdown EXACTLY. Independent
  browser replay, not a receipt that merely has a plausible hash, is required
  for merge acceptance.

**HARD TRAINING FIREWALL:** The owner permits training from **human player
demonstration runs ONLY**. These oracle/TAS/scripted QA lives must NEVER enter
human demonstration datasets, AI imitation/LoRA/supervised training, ranked
GhostTape, player rewards, public Machine PAR, or remote verified leaderboards.
The records reside only in the research evidence tree, label
`forbiddenForModelTraining:true`, `neverPublicGhost:true`, `noGameWrites:true`,
`trainOnly:true`, `noNewBlind:true`. This conclusion is Gal Friday's research
analysis, not a new Marvin approval or a declaration of achieved AI learning.

**Exit decision for #565:** Bounded physical controllability diagnostic
completed with a positive first-safe-touchdown witness and a largest limitation
of **zero full-horizon surviving policies**. The only next justified step is a
separately preregistered representation/controller investigation; do NOT start
unattended blind/training experiments based on this pilot, or change owner-
approved game physics. No new issue required to record the remaining existing
parent blockers. [skip netlify]

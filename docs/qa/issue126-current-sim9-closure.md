# P1 #126 — Human-Noise Bots: current-SIM9 acceptance and closure evidence

**Purpose:** Close the existing two-item developer-QA acceptance contract with current-source, real-Phaser/Matter reproduction. This is not human-reaction-time calibration, a player-facing feature, a balanced Daily course, or a ranked or authenticated performance claim. No new P0/P1 issue is required.

## Already-merged implementation

- [PR #171](https://github.com/truevox/BitstreamBluffs/pull/171): three opt-in named seeded hop profiles, identical fixed course panels, pass/crash/timeout/stall distributions, and exact observed fixed-tick input capture verified against a seeded repeat **and a separate input-tape playback** in disposable real-Chromium contexts.
- [PR #189](https://github.com/truevox/BitstreamBluffs/pull/189): optional elapsed-simulation-time fatigue ramp; `ideal` remains untouched; no changes to the v1 default evidence; no claim the synthetic ramp models people.
- [PR #218](https://github.com/truevox/BitstreamBluffs/pull/218): source-constrained comparison of complete matched panels over different seeded reaction labels, pass counts and per-seed outcome flips, strict ideal-control parity and input bounds.
- Old draft [PR #341](https://github.com/truevox/BitstreamBluffs/pull/341) proposes an additional *classic versus fatigue* comparison. It is optional research, **not** required for original #126 acceptance, and was not merged as part of this closure.

## Current-source acceptance witness

Original current-SIM9 worktree source: `315a11be648e80e969ecb0696f8fadf1d579aef0` (v2.25.37). Re-run on that source, no production file edits. `node tools/ruleset/build-ruleset.mjs --check` and `--check-identity` pass; production Vite build passes (existing size warning), and 38/38 focused Jest tests pass across the human-noise and noise-seed-sensitivity suites.

Reproducible native-browser command, run **once for each** `bb-noise-1` and `independent-review` reaction salt:

```sh
node tools/sim/run.mjs --verify \
  --seeds sim-01,sim-02,sim-03 --policy hop \
  --noiseProfiles ideal,steady,distracted \
  --maxM 500 --maxSec 25 \
  --noiseSeed bb-noise-1 --out /tmp/bb-noise-a.json
# Repeat with --noiseSeed independent-review and a distinct output path.
node tools/sim/compare-noise-seeds.mjs \
  --build "$(git rev-parse HEAD)" \
  --panel /tmp/bb-noise-a.json --panel /tmp/bb-noise-b.json
```

Each of the 9 original trials in a panel has an independent **same-seed retry** and **captured-input playback**. That is 27 real Chromium/Matter contexts per reaction salt, 54 across both. All inputs use the actual game loop, 120 Hz fixed ticks, 60 Hz harness-frame synthetic reaction scheduling. A pass means the actual physics reaches 500 m before a crash; crashing or timing out counts against the denominator. Source runs are 500 m / 25 simulated seconds on exactly the same three course seeds. No personal names, players, accounts, score submissions or stored game runs are generated.

| Reaction label | ideal | steady | distracted | Recorded same-source evidence |
| --- | ---: | ---: | ---: | --- |
| `bb-noise-1` | 1/3 | 1/3 | 0/3 | 9/9 same-seed repeats and 9/9 tape playbacks matched |
| `independent-review` | 1/3 | 1/3 | 0/3 | 9/9 same-seed repeats and 9/9 tape playbacks matched; strict panel comparison passed |

The two original source-local synthetic panels independently verified **all 54 physical contexts** (18 measured trials, 18 seeded repeats and 18 recorded-input playbacks); the second reaction salt produced different noisy-control observations but no pass/non-pass flips in these three courses. This is **not** proof that all reaction noise is irrelevant on other courses.

The new exact-head workflow at `.github/workflows/human-noise-sim9-closure-qa.yml` replays both panels, validates their full verification flags and compares two complete matched distributions. It also executes a one-seed opt-in fatigue panel, requiring real input replay parity and the correct unranked fatigue report kind. No golden result counts are hardcoded; deterministic correctness and *observed* valid outcomes matter more than a predetermined winning policy.

## Acceptance boundaries

1. **Multiple named profiles, identical seeds and pass-rate distribution:** `ideal`, `steady`, `distracted` are evaluated on the same three real courses under identical thresholds, with the per-profile actual pass counts reported and matched by a strict second reaction-seed comparator.
2. **Seeded, replayable timing noise:** every original run is repeated with the same synthetic reaction seed and independently replayed from its saved fixed-tick input rows in a new browser context. Invalid/inconsistent panels fail; opt-in fatigue is separately tested and does not silently alter classic panels.

**No production changes:** no shipped AI agent, human estimate, game scoring, physics, leaderboard, saved GhostTape format, XP, Shards, Official Daily selection, network uploads, or SIM revision touched. Existing #70 course curation and #128 BSOD inevitability remain separate work. This records Gal Friday's implementation verification and interpretation of the original acceptance criteria, not new Marvin-authored gameplay policy.

[skip netlify]

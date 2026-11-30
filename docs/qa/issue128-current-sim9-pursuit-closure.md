# P1 #128 — current-SIM9 real-physics BSOD pursuit long-horizon search

**Outcome: empirical test complete; no unbounded escape found within the
scripted policy/seed/horizon sample. Mathematical inevitability, all loadouts,
and every possible player input strategy are NOT proven.** This is a QA-only
report, not a request to change the owner-approved wall.

## Shipped pursuer under test — unchanged

The direct 2026-11-23 owner selection, **Fast Approach / Soft Finish**, is
still the actual normal-game default: initial 4,500px gap, initial 300px/s
wall speed, nominal 4px/s² acceleration, smoothstep physical wall slowdown
up to 18% in the last 3,000px. No automatic catch timer or player speed
rubberband. Source-backed defaults are in `src/systems/BsodPursuit.js`;
`tools/sim/verify-bsod-sim9-closure.mjs` rejects changes to these constants
or any of the nine source files before treating the archive as current.
The current causal ruleset remains **SIM_REVISION = 9**.

## Actual recorded experiment and preexisting baseline

The older source-pinned [#247 SIM9 AirBrake closure run](./issue247-current-sim9-airbrake-closure.md)
is the first 24 exact seeds × 4 strategies × 90 simulated seconds: **96
actual Phaser/Matter episodes**, recorded on source
`2c2e2347f2a0cc42ceb99944dde101af207f3326`. That study's
SHA-pinned gzip is left UNMODIFIED and checked again here.

New current-source clean worktree `315a11be648e80e969ecb0696f8fadf1d579aef0`
ran **the same first 8 seeds × 4 real scripted strategies** under the
existing Exploit Factory for up to **240 simulated seconds** and up to
100,000 m: **32 additional actual Phaser/Matter episodes**. Work was
completed before provenance/checker files were added. Both samples contain
full per-seed raw end reasons, minimum and final real active wall gaps,
actual durations, airtime maxima, score and control activity in independent
archives:

- `issue247-current-sim9-24seed-20261130.json.gz` (96 earlier 90s runs).
- `issue128-current-sim9-240s-20261130.json.gz` (32 new 240s runs).
- `issue128-current-sim9-pursuit-20261130.provenance.json` pins exact gzip
  SHA-256, original clean Git source, nine relevant source SHA-256 digests,
  owner-approved wall constants and all independently computed summaries.

Reproduce the longer study (in clean checkout with pinned engine):

```bash
OUT_DIR=/tmp/bsb128-repeat REPORT_MD=/tmp/bsb128-repeat/report.md \
  node tools/exploits/run-exploits.mjs --seeds 8 \
  --policies handsOff,flip,canopyHop,canopyFlip --baseline flip \
  --maxM 100000 --maxSec 240 --workers 4 --biomeMask 0
node tools/sim/verify-bsod-sim9-closure.mjs
node --test tests/sim/bsod-sim9-pursuit-closure.test.mjs
```

The test runs the genuine browser `RunScene` + Matter physics with a frozen
course seed, deterministic 120 Hz fixed simulation, neutralized Daily modifiers
and audio, no player account, no manually adjusted wall position and no
forced deaths. The four strategies are **scripted QA heuristics**, never
claimed to be human demonstrations or optimized search solutions.

## Actual 240-second results

| Strategy | Runs | BSOD-wall catches | Other fatal crashes | 240s survivors | Median duration | Median smallest wall gap |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Hands off | 8 | 0 | 8 | 0 | 10.565s | 4,373.97px |
| Flip only | 8 | 0 | 8 | 0 | 28.60s | 4,373.97px |
| Canopy + hop | 8 | **5** | 3 | **0** | 127.225s | **5.85px** |
| Canopy + flip | 8 | **2** | 6 | **0** | 105.06s | 773.24px |

Every run ended before 240s; the latest was a canopyHop attempt at **144.07s**.
The five canopyHop wall catches and two canopyFlip wall catches are **actual
reported fatal BSOD events**, not an estimate inferred from a low gap.
Minimum BSOD distance is the tool's **60 Hz sampled** active gap, not a
mathematically exact continuous-time collision margin. Hands-off and flip
runs died to other hazards before they seriously pressured the wall, so they
cannot establish how easily the wall catches those controllers on clear
terrain.

## What changed after the old 90-second censoring window

On the SAME first 8 seeds, **7 canopyHop and 6 canopyFlip runs** reached the
90s cap alive. Replaying the actual game with the 240s ceiling gives:

| Old 90s right-censored arm | Later actual wall catch | Later other fatal event | Still alive at 240s |
| --- | ---: | ---: | ---: |
| Canopy + hop (7) | 5 | 2 | **0** |
| Canopy + flip (6) | 2 | 4 | **0** |

All other **19/19** runs that died before 90s reproduce their original
fatal cause, frame, score, distance and sampled gap exactly under the longer
ceiling. This is a strong source/physics continuity check; a tampered old
record, changed source, or different replay sequence cannot silently count
as equivalent. The baseline used a 3,000m maximum distance whereas the long
run uses 100,000m to avoid premature distance termination; this distinction
is retained in metadata and limits any overly broad causal comparison.

**Negative balancing result:** the canopyFlip heuristic still dominates
flip-only score on all **8/8** longer-panel paired seeds. The paid AirBrake
retune (#247) and empirical wall study here do NOT cure repetitive tricks or
canopy score meta. Existing [#157](https://github.com/truevox/BitstreamBluffs/issues/157)
remains responsible for score diversity and anti-farming; no new issue.

## Evidence quality, independent recapture, limitations

The archive verifier checks source and byte hashes, exact owner wall
parameters, original #247 report provenance, four policy arms, planned seed
identities, the 90s and 240s per-run end conditions, actual minimum wall
gaps, right censoring, and that no 90s fatal trajectory changes after
extending the horizon. Negative tests reject missing/duplicate arms, changed
seed, forged timeout, fabricated score/survival/min-gap, modified constants,
changed source identity and manufactured summaries.

Exact-head GitHub CI reruns six carefully selected actual Chromium
Matter episodes (`sim-02` and `sim-04` × flip/canopyHop/canopyFlip) against
the entire pinned archive. Their terminal ticks, crash causes, speed-independent
minimum gap, distance, score, longest airtime and active wall tick counts must
match—not just superficially similar screenshot frames.

**Scope boundary:** Our finite 8-seed/240-second sample cannot mathematically
prove the BSOD *always* catches an optimal or upgraded player. No nonbase
terrain masks, rich permanent progression tiers, human reaction limits or
unbounded input search were exercised in this newer sample. These would be
useful research if priorities change, but none grants a license to secretly
tune the production wall. #128's stated acceptance was a repeatable long-run
adversarial search quantifying gap and survival with the fixed pursuer; this
empirical measurement is now complete with honest limitations, not a proof
of an impossibility theorem.

**Authorship/provenance:** Gal Friday QA conclusions, not a new Marvin design
or balance approval. No gameplay, physics, version, auto-tuning, ad/monetization
or player-storage changes in this PR. [skip netlify]

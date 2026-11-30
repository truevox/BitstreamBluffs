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

The original current-source clean worktree `315a11be648e80e969ecb0696f8fadf1d579aef0`
ran **the same first 8 seeds × 4 real scripted strategies** under the
existing Exploit Factory for up to **240 simulated seconds** and up to
100,000 m: **32 actual Phaser/Matter episodes**. After the P1 #155 Drone→Original camera handoff correction, that exact same 32-run matrix was freshly re-executed against source commit `abd36e4e67ceba1b3cf068f65c2ce5c5c0e91e93`; the current nine source-file digests were independently compared to that commit. This was a source-provenance recapture, not a new policy search. The previous Pulp-source archive and original archive remain preserved in Git history. The current archive contains the same per-seed raw end
reasons, minimum and final real active wall gaps, actual durations, airtime
maxima, score and control activity:

- `issue247-current-sim9-24seed-20261130.json.gz` (96 earlier 90s runs).
- `issue128-current-sim9-240s-20261130.json.gz` (32 source-recaptured 240s runs).
- `issue128-current-sim9-pursuit-20261130.provenance.json` pins exact gzip
  SHA-256, Pulp source commit `abd36e4e67ceba1b3cf068f65c2ce5c5c0e91e93`,
  nine relevant source SHA-256 digests, owner-approved wall constants and
  all independently recomputed summaries. The long archive SHA-256 is
  `e4d7b199494268b80e94fd23240e5ec46e5f1ad220cd9cfbe1436c797f6cdafe`;
  raw JSON SHA-256 is
  `d13a86c7b19417228b77dc465b54a4275ad5cc0604e5949289be9f9988b49d17`.
  The 90s baseline remains the separately pinned #247 archive and its
  original source commit; its bytes were not changed.

Reproduce the longer study (in clean checkout with pinned engine):

```bash
OUT_DIR=/tmp/bsb128-repeat REPORT_MD=/tmp/bsb128-repeat/report.md \
  node tools/exploits/run-exploits.mjs --seeds 8 \
  --policies handsOff,flip,canopyHop,canopyFlip --baseline flip \
  --maxM 100000 --maxSec 240 --workers 4 --biomeMask 0
node tools/sim/verify-bsod-sim9-closure.mjs --historical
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

## Subsequent presentation-only camera source change (2026-11-30)

The original 90-second (96 episodes) and 240-second (32 episodes) source-pinned native-Matter records were captured **before** the P1 #155 Pulp camera tick-zero framing change. Their original commit IDs, exact SHA-256 digests, and measured physics must remain immutable. `node tools/sim/verify-bsod-sim9-closure.mjs --historical` audits the original producing Git-commit bytes, the canonical archived record bytes, policy/control inputs, owner-approved pursuit constants, and all comparison arithmetic; it does **not** falsely assert that the old screenshots or old studies were produced by current HEAD. Plain invocation without `--historical` deliberately fails on changed current-source bytes.

The exact-head GitHub workflow separately executes six genuine **current-source** Chromium/Phaser/Matter episodes with the same normal pad input policies and checks their terminal physics, score, timings and minimum BSOD gaps against the immutable prior long study through `--historical --compare-recapture FILE`. That second check is an independent cross-source parity test, not a rewritten source digest or a relaxation of pursuit acceptance. No claim of an infinite escape or player run is made.

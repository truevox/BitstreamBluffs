# Developer-only Phase 0 visual champion replay (P0 #454)

The owner's Lab MVP v2 requires **watching a real champion improve** before
locking an algorithm or building the commercial UI. This inspection aid runs
the **actual production Phaser-rendered RunScene and Matter physics** in two
isolated same-seed frames, controlled by (1) the fixed neutral benchmark from
`tools/lab/spike/linear27-train.mjs`, and (2) its already-frozen 27-weight
champion from `docs/lab/evidence/phase0-linear27-sim9-20261129.json`.
It is **NOT a player feature** and no developer tool grants rewards or
relabels machine runs as human demonstration data. It imports existing data
and policies, does not modify production source, score, stored brain,
SIM_REVISION, or any shipped scene.

From a Linux desktop with Chromium (and `npm ci` already run):

```sh
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/lab/spike/open-champion-viewer.mjs
```

The launcher uses a loopback-only Vite server and creates a **fresh ephemeral
Playwright Chromium context**, never the user's ordinary browser profile. The
server stops when the window closes. The visible page offers a previously
measured held-out course selector, side-by-side game canvases, observed
controls, Play/Pause, 4-tick manual stepping and Restart. The chosen 10-second
simulation uses the exact real physics route at 120 fixed ticks/s. It labels
both rendered runs `MATCH` **only when measured distance and crash match the
independent original experiment**; otherwise `MISMATCH — NOT
experiment-equivalent`. Same-course frames are deliberately displayed to
evaluate the rider's look/feel, not to establish statistical generalization.

The default formerly held-out course `...-03` has an independent source record
of **168.071 m baseline with crash** vs **232.571 m trained champion surviving
all 1,200 ticks** (+64.500 m). This example is intentionally chosen for visible
contrast, **not a new blind test or evidence of the desired 60-second learning
milestone**. The full 30-seed old result and caveats remain in #516; all
courses in the selector have already been opened by that experiment. To test
a new algorithm, preregister NEW unseen seeds, not these visual showcase
seeds. The rough viewer does not itself train, pause/resume a checkpoint,
play a human tape, or measure real Chromebook behavior.

Browser regression:

```sh
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/lab/spike/test-champion-viewer-browser.mjs
```

This loads two actual WebGL games in ephemeral Chromium, advances 1,200 real
fixed simulation ticks per lane, checks finite unmodified evidence, exact
observed crash and recorded distance, WebGL framebuffer changes, input/status
visibility, and a fresh model/scene reset on another previously measured seed.
The test uses **no real player profile**, no upload, and no monetization APIs.
If a future gameplay change drifts the physics result, the gate must FAIL or
show a visible mismatch; never regenerate an outcome to make the movie look
successful. Production identity and replay goldens stay gated independently.

## New: compare the ACTUAL selected Gen 1 policy with frozen Gen 2

The `Compare with champion` selector provides **Fixed scripted QA baseline** (the original #521 view) or **First-generation selected policy**. Both lanes are genuinely rendered Phaser WebGL/Matter with the **identical seed and real game physics**; the first-generation candidate comes from the first-generation winning weight vector in the immutable merged #516 experiment receipt (`history[0].candidates[winnerIndex].weights`), never an invented rookie script. The champion uses the final `frozenChampion` from the same source. Replay controls, same 30 previously measured course seeds and original baseline/champion integrity checks remain in the original, unique viewer; no parallel competing viewer was created.

**Important validation distinction:** the original 30-seed benchmark did NOT separately preserve independent per-seed first-generation held-out outcomes. Therefore the Gen 1 lane says **UNBENCHMARKED GEN 1 — no original independent held-out witness** on completion, *not* MATCH. The frozen champion still uses the original exact seeded distance/crash reference and openly says MATCH or MISMATCH. The output is a **visual case study**, not a newly blinded fitness evaluation or the completed two-minute player-experience gate. The fixed baseline is **not hands-off**: it executes precommitted Push for the first 300 ticks and Hop on ticks 101 and 301. Do not confuse it with an evolving brain.

Both lanes now activate the existing unranked guest-practice write policy **before tick zero**, removing any replay/takeover handoff and ensuring `unrankedPractice=true`, no `GhostRecorder`, no TapePlayer, no official SaveStore records, no Shards, no Verified, and no player progression. The first-generation comparison remains nonrewarding despite its real gameplay Score being displayed as a read-only local measurement. Each scene's implicit UTC Daily modifier is pinned to the original 2026-11-29 fixture **during real `RunScene.create()`** using the already-merged #512 scoped QA helper, rather than replacing modifiers after creating the course (which could hide a UTC-midnight mismatch). The original `DailyPatch.getDailyInfo` is restored outside that narrow setup window.

A fresh **real Chromium** test on the previously examined seed `phase0-independent-v2-20261128-heldout-01` observed Gen 1 **231.6663m** and final Gen 2 **246.5321m**, a visible gain of **14.8657m**, both completing **1,200 real Matter ticks** without a crash, with different score readouts but **no credited runs**. The final champion still matches the previously archived independent source-distance and crash witness. Repeated reset to another seed correctly begins at tick zero and never carries a different frozen policy into the new run.

![Actual original Bitstream Bluffs Phaser WebGL comparison, first-generation vs trained champion](evidence/phase0-canonical-firstgen-vs-champion-sim9-20261129.png)

Reproduce using the **same existing** launcher `CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/lab/spike/open-champion-viewer.mjs`, then choose **First-generation selected policy**. Existing browser test `test-champion-viewer-browser.mjs` now verifies the new mode after the old baseline comparison: real WebGL framebuffer, no JS errors, no credited save/ghost at launch or completion, Gen 1 candidly UNBENCHMARKED, frozen champion independently MATCH, reproducible within the original receipt tolerance. Set `LAB_CHAMPION_VIEWER_PROOF_DIR=/tmp/bsb-phase0-viewer-proof` to save a new first-generation screenshot and source-linked JSON. GitHub's exact-head viewer job uploads that artifact for review. **P0 #454 and #24 remain open** pending new hidden seeds, long-horizon learning, physical Chromebook and real unfamiliar-player evidence.

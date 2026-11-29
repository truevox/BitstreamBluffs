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

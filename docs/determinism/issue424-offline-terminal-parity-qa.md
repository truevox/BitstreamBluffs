# P0 #424 — compiled player offline Resume versus genuine uninterrupted terminal control

**Acceptance scope:** independent terminal-equivalence test added to the existing P0 #424 release/CI gates. This is **not** a complete #424 closure and does not add game or save code.

## What the test actually does

The new `tools/savestate-experiment/test-player-suspend-terminal-compiled-browser.mjs` serves the **real minified, service-worker-installable Pages PWA**. It creates two **separate fresh Chromium browser contexts**, so the baseline and player save do not share IndexedDB, GhostLibrary, or replay evidence. Both launch the same built-in stock RunScene with the same `compiled-biome-mask` seed and an explicit biome mask, with default no-input controls. It never changes physics, moves a hazard, injects a tape, advances an artificial sim tick, fabricates a crash, or calls diagnostic save/restore APIs.

1. An **unsuspended control** plays naturally through a genuine fatal event. The browser must produce a complete `lastRecord`, `lastGhostTape`, and a valid deferred, combined-checkpoint replay-evidence archive.
2. The separate player starts the same course, reaches at least tick 180, uses the actual Pause scene and a physical pointer click on **SUSPEND RUN**, and persists a genuine one-use IndexedDB READY slot. The source page is closed and the browser context is explicitly taken **offline**.
3. A fresh browser page cold-boots the installed PWA from its service-worker cache and physically clicks **R RESUME SAVE**. The runId and tick must match the saved source, and the durable slot must become empty.
4. The resumed rider plays **naturally to Game Over**, with no synthesized result. The test requires at least 537 post-save ticks; then it compares all **gameplay fields** in the native RunRecord, the **complete causal GhostTape**, and the evidence bundle's `inputs`, `checkpoints`, `exact` and `claims`. Both evidence archives must independently validate and be labeled combined-fingerprint evidence; fingerprint count equals actual GhostTape checkpoint count. No browser errors or outbound modifying requests are permitted.

Two independently played real-world sessions naturally have different `runId`, `startedAt`, and `endedAt`, and the RunRecord `ledgerHash` commits those timestamp-derived fields. The comparison intentionally **excludes exactly those four record fields** (`id`, `startedAt`, `endedAt`, `ledgerHash`) and the three tape identity/time fields (`runId`, `startedAt`, `endedAt`). It does **not** claim byte-identical complete RunRecords or identical full evidence-bundle SHA values across different run IDs. Every substantive score, distance, trick, input, physics checkpoint, terminal claim and causal fingerprint is compared. Each result's own replay-evidence digest is validated through the production deferred capture/store pipeline.

## Observed local compiled Chromium

| Stock mask | Save tick | Natural terminal tick | Subsequent ticks | Fingerprint checkpoints | Final score | Distance |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 181 | 1,780 | 1,599 | 14 | 365 | 365 m |
| 3 | 182 | 1,780 | 1,598 | 14 | 365 | 365 m |

Both tests **PASS**, with no page errors. These two masks share the same initial generated geometry. Thus they are independent runs of the same deterministic early course, not proof of two different biome/hazard worlds.

Run locally using the existing source-pinned release build:

```sh
node tools/pwa/build-pages-site.mjs / dist-biome-qa
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/savestate-experiment/test-player-suspend-terminal-compiled-browser.mjs dist-biome-qa --mask=1
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/savestate-experiment/test-player-suspend-terminal-compiled-browser.mjs dist-biome-qa --mask=3
```

## What remains outside this proof

Physical Chromebook, true device storage pressure/power loss, additional eligible upgrade configurations, migration from incompatible backups, independent server Verified authority, human performance, and broader distinct biome/hazard combinations are **not proved**. The narrower 481/936 strict native tests and the previously merged real collision/hazard physical Resume tests remain separate and unchanged. Keep #424 open until all acceptance criteria have real evidence; parent #119 has already been independently closed under its own original contract.

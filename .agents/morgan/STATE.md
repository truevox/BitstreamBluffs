# Morgan — Bitstream Bluffs working checkpoint

Last reconciled: 2026-12-05 14:30 UTC. Main `434b5a98895ee6d8479a7fc3f21c6d20f45845e6` (v2.34.4/SIM13) [exact Pages build/deploy](https://github.com/truevox/BitstreamBluffs/actions/runs/47472977897) passed. No independent installed-client update check.
Goal: advance the handed [#168](https://github.com/truevox/BitstreamBluffs/issues/168)
portfolio one independently testable Morgan slice at a time. The tracker is a closed historical report, not feature completion. “Keep going” means reconcile the two open issues and six owned draft dispositions, not take over another lane or merge a draft.

## Next actions

- **v2.34.4 shipped on Pages:** v2.34.3 frames terrain during big air in the Original camera; v2.34.4 saves its two new camera fields for mid-air restores. Exact-main [restore equivalence](https://github.com/truevox/BitstreamBluffs/actions/runs/47472977961), [interactive demo](https://github.com/truevox/BitstreamBluffs/actions/runs/47472977783) and [identity](https://github.com/truevox/BitstreamBluffs/actions/runs/47472977982) passed. SIM13 stays unchanged. The release does not revalidate #375's historical forced-cue fixture or supply human evidence for #127. No scoring source change; #287 still differs by one test file, and no review of its current head has arrived. Preserve the exact review target.

- **v2.34.2 shipped on Pages:** [#651](https://github.com/truevox/BitstreamBluffs/pull/651) restores recorded boost ownership in replay and expands Crash Coach candidate inputs; [#652](https://github.com/truevox/BitstreamBluffs/pull/652) bumps version and requires future merges to main to include a version bump (bundled PRs can share one). SIM13 and #287's scoring/tracker/constants blobs are unchanged; keep the exact test-only review target. No new local Jest receipt or first publicly playable third-party release established.

- **v2.34.0 launch hardening shipped on Pages:** [#647](https://github.com/truevox/BitstreamBluffs/pull/647) adds ordered profile migrations, save import/backup, itch embedding and analytics controls. Exact main [PWA retention](https://github.com/truevox/BitstreamBluffs/actions/runs/47338835033) and [privacy QA](https://github.com/truevox/BitstreamBluffs/actions/runs/47338834999) passed; [PR itch package QA](https://github.com/truevox/BitstreamBluffs/actions/runs/47333682605) passed a simulated iframe, not an actual itch upload or storefront deployment. Keep the compatibility cutover contingent on first publicly playable third-party release, not packaging/Pages or a wishlist page. #636 cosmetics closed via #640; #447 wishlist remains open. #287 still compares as one test file and direct scoring/tracker/constants blobs match its tested base. Preserve exact review head; no new Jest receipt or approval.

- **#635 polish shipped:** [#638](https://github.com/truevox/BitstreamBluffs/pull/638) landed v2.31.0, closes #635 and keeps SIM13. Main [interactive demo](https://github.com/truevox/BitstreamBluffs/actions/runs/47183186876), [restore equivalence](https://github.com/truevox/BitstreamBluffs/actions/runs/47183187271) and [77-case compiled acceptance](https://github.com/truevox/BitstreamBluffs/actions/runs/47183187576) passed. ScoreManager, TrickTracker and constants blobs match #287’s tested main; the PR compare still changes only its fixture. Retain exact review head and label 154/154 by its actual tested base, not as a fresh re-run on v2.31.0. No #157/#127 disposition change. #636 cosmetics is a separate owner lane and does not replace the Steam wishlist target.

- **#634 shipped SIM13:** [#634](https://github.com/truevox/BitstreamBluffs/pull/634) merged `fb554fc87836bf1a168eef12c190dd183d433583` from `5f46a38d10b31adac9487ab126fb01811171c8d4`. [Merged Pages](https://github.com/truevox/BitstreamBluffs/actions/runs/47035536609) and [merged interactive demo](https://github.com/truevox/BitstreamBluffs/actions/runs/47035536761) passed. Current main also includes #637, which waits for live RunScene state instead of fixed sleeps in an existing QA probe. Source/CI evidence is not physical newcomer play or installed-client verification. No formal GitHub review was listed; no claim about private approval.

- **#632 shipped; Steam #447 remains review-only:** [#632](https://github.com/truevox/BitstreamBluffs/pull/632) merged at `17d39a21` from `bbac05d8`. PR records owner-requested recapture; no further recapture approval needed for that completed work. Exact merged [Steam browser replay](https://github.com/truevox/BitstreamBluffs/actions/runs/46811893634/job/143223923422) independently passed all five natural and six supplemental witnesses; clean capsule audit passed. No asset selected or approved for upload yet. Inspect Candy Cane rider at lower edge and NEAR MISS in header/main crops before selection; verify App ID/Store Presence fields, art and rights before submission.

- **PLAY DEMO #75 follow-up:** [post-merge browser acceptance](https://github.com/truevox/BitstreamBluffs/actions/runs/46811893708/job/143223923869) reached live keyboard practice but sampled running tick 243 against exact 240; [PR-head browser](https://github.com/truevox/BitstreamBluffs/actions/runs/46810423778/job/143218943269) passed full sequence. Separate poll/read and advancing clock make the timing assertion suspect, not proof of a deployed regression. Recheck exact source/browser: assert target and recorded transition tick 240, allow the later sampled live clock to advance, retain unranked, input-isolation, device and no-save checks. The failed run stopped before later checks. Morgan built exact main and ran unchanged full test with Chromium 158.0.8127.0: keyboard, touch, gamepad, unranked, fresh-input and zero writes all passed. A deliberate delayed sample made the old assertion fail at 244; allowing a safe-integer running tick >=240 while retaining exact target and recorded transition checks passed the full suite at sampled/target/transition 244/240/240. This confirms timing sensitivity, not a production fix or rerun of the original GitHub job. No changes pushed. If the owner lane ports this, change only the browser assertion and keep all behavior/no-save checks.

- **Museum #633:** open `c37650c3`, no longer mergeable. Main classifies at SIM12 but still prints SIM9. If its author ports the label and browser/save QA, retain SIM12 and main release identity; rerun both offline Museum routes and whole-run save parity. Do not restore old SIM11 constant, title demo, or v2.28.4 metadata. No takeover.

- **#157 / [#287 SIM13 refresh](https://github.com/truevox/BitstreamBluffs/pull/287):** current draft `0e640cb211f6d492571db71fa07a7ffc11376655` over shipped main `29fcb57799293109529122a7cc155609a0b23182` changes exactly one test file (blob `ca6cdb6c718e378bc0d222778ff0fb233a5e059a`). Unchanged SIM12 fixture passed 3/10 on this SIM13 source; the seven failures were old immediate-credit expectations. SIM13 keeps paid/unpaid/duplicate utility, canopy, per-landing values and Flow behavior in this fixture, credits perfect bonus immediately, and settles trick points through The Line: no bank at 1,499 ms, one bank at 1,500 ms, correct two-landing multiplier and no double credit. Locked repository Jest **154/154** across baseline, score, tricks and shadow suites, with exact remote blob verified. A scratch one-ms-early production mutation failed six fixture cases and was reverted. No runtime edits or balance claims. Exact review handoff in draft description; fresh independent review outstanding. Four exact-head workflows passed ([identity](https://github.com/truevox/BitstreamBluffs/actions/runs/47125894000), [compiled PLAY DEMO](https://github.com/truevox/BitstreamBluffs/actions/runs/47125893988), and two lifecycle runs). They do not replace the focused local scoring receipt. No merge authorized.

- **Dec 1 SIM10 release handoff:** Main `3f6e3f359b6ce011d746d02809008035de93a969` includes v2.28.0 and Suspend fix `0fb49af186dd3b73f477beaa29690df428ec454a` (12/12 GitHub Actions runs successful, including Pages). Historical-evidence gate commit `ffd492ff94992a789a2f4dd0070440ba1f6c257c` is an ancestor of main; 11/11 runs successful, including Pages. SIM9 AirBrake, BSOD and Phase 0 checks are historical, not live SIM10 equivalence. Open [#627](https://github.com/truevox/BitstreamBluffs/issues/627) tracks fresh AirBrake/BSOD evidence and owner re-approval; Phase 0 rebaseline optional. BSOD live recapture skips with notice outside SIM9. Human playtesting remains for hop/kick escape, speed tiers and dividends. Team A reported Draft matches shop, DOUBLE HOP is perk-only, and no lost existing saves; not independently verified here. Do not claim revision-10 re-approval or physical playtesting.

- **Dec 1 draft disposition review** (main `eab673fd`): 19/21 closed, #127/#157 still open, six exact-head workflow sets green, no fresh approval. Keep #287 as the exact current-utility baseline, not a scoring decision. #341’s paired classic/fatigue comparison remains optional by #572’s own closure criteria; retain as research, not an acceptance blocker. #345 is the only optional draft with direct shipped file overlap: #569/#576 edit its UI/module paths for the player strip and export but do not add exact/nearest tick jump; avoid rebasing unless scoped as a new tool feature. #338’s old build-pinned clean cutoff plus deliberate downstream refusal differs from #583’s current-build portable intake; preserve as historical QA. #381’s exact terrain-fatal witness plus negative controls differs from #569/#576’s intentionally approximate pose and input annotations; retain as a developer reference, not player proof. #375’s forced near-edge cue/clip fixture is distinct from #507’s Pulp camera acceptance and bound to an older build; do not treat it as current coverage. No draft closed, rebased or merged.

### Review follow-up (2026-12-01)

- [#618](https://github.com/truevox/BitstreamBluffs/pull/618) merged as `8015553b` under the #453 Lab lane. At main `a26d15bebf0d3c917a171240d2fd85c9430366aa`, the Ride adapter still matches tested blob `5082d2cafb87261197713ab75d082354587fe3d4`. In focused Node checks with mocked Phaser, missing/throwing scene lookup admitted three workers while no adapter and confirmed pause held at zero; a subscription started before scene registration missed the later active scene. No known production caller. Before player wiring, coordinate with the #453 lane on a focused fix: deny starts when observation is unavailable, allow proven inactivity, retain paused Ride hold, and test late registration and cleanup in unit and compiled-browser coverage. No merge or release authorization inferred.
- [#626](https://github.com/truevox/BitstreamBluffs/pull/626) merged as `faa9612e` (Maxi credit/link); source only verified. Do not equate credit with licensing, deployment, or storefront publication. [#625](https://github.com/truevox/BitstreamBluffs/pull/625) records the draft Steam survey; reconcile its soundtrack provider wording with the [earlier attribution](https://github.com/truevox/BitstreamBluffs/issues/448#issuecomment-7265576470) before submission.

- **#155 completed:** Gal's [#507](https://github.com/truevox/BitstreamBluffs/pull/507) merged `9f6c6b46` from exact source `41b40632`, with 48 green checks and intended PR deploy skip. Exact Pages deployed; [all four merged save-retention jobs](https://github.com/truevox/BitstreamBluffs/actions/runs/46505857657) passed. Owner accepted Chromebook criterion for this iteration; no physical timing measured. Separate [post-merge Pulp job](https://github.com/truevox/BitstreamBluffs/actions/runs/46505858094/job/142155782000) stopped at screenshot capture ancestry check (`708e6375` not ancestor of squash). Gal lane: recapture on retained mainline history or explicitly validate historic receipt and fresh current-source replay without weakening audit; not a deployment failure. Morgan #375 historical cue fixture, not current-device evidence.

- **#82/#84 completed:** local Game Over Ranks and distributions #487/#568; local archive search/copy and on-demand current-source terrain trait filters #489/#582. Generated clear/launch labels are geometry, not safety or successful gameplay. No public ranking or broader #60 identity.

- **#78 completed in #583 `dea4008a`:** Game Over REPORT separates explicit local `.bbreplay` export from local current-build developer re-simulation/redacted digest. No upload or public proof. Morgan #338 is a separate older pinned terrain/cutoff smoke; reassess disposition in light of shipped coverage without deleting evidence or merging blindly.

- **#58/#81 launch boundary (Nov 27):** [#58](https://github.com/truevox/BitstreamBluffs/issues/58), #40 and #440 record the owner decision that hosted Brain Bazaar is strictly post-Early Access. Do not schedule hosted ghost upload/discovery/accounts for EA. Existing #69 explicit out-of-band `.bbghost` and URL share/preview is local, unranked and distinct; reuse rather than duplicate it. #81 stays a design proposal; local comparison is not hosted friend competition. Local course identity/library #60 remains separate from later publication.

- **#119/#424 dependency:** #119 is closed as source-level acceptance via [#594](https://github.com/truevox/BitstreamBluffs/pull/594) `2a5a8c07`; compiled production restore matches contact 300/300 and hazard 280/280 and rejects malformed state. This does not close #424 (expanded player-facing coverage). v2.25.31 #438 fixed compiled stock Suspend and #457 proved same-build cold offline Resume for the initial fixture; #460 proved quota refusal/retry and graceful cleared-IDB handling. v2.25.32 #464 fixes cold Resume using the original recorded biome instead of the current profile mask; [compiled Chromium](https://github.com/truevox/BitstreamBluffs/actions/runs/46056334699) resumed masks 1/3 at original tick/run ID and consumed once. [Controlled .31 → .32 QA](https://github.com/truevox/BitstreamBluffs/actions/runs/46058111848) kept old slot bytes and required two clicks to discard; no cross-build Resume or idle-title auto-activation protection shown. v2.25.34 #470/#473 adds specific Pause denial reasons and read-only **BACKUP SAVE → DOWNLOAD SAVE** for an incompatible READY slot. [Compiled cross-release QA](https://github.com/truevox/BitstreamBluffs/actions/runs/46062087770) verified byte-identical `.bbsave` export and original slot retention; no importer, migration, or cross-build Resume. [#506 exact compiled Chromium](https://github.com/truevox/BitstreamBluffs/actions/runs/46157439495/job/141017106594) preserved the offline slot across an unclean browser process exit and resumed at tick 180 once. Not whole-device power loss. Physical Chromebook, actual disk-pressure eviction and broader modes remain Team B work. #100 shipped separately as replay-based unranked practice, not native rollback.
- **#135 dependency:** #419 merged `251200a0` (v2.25.20), private creator-local replay and blind-peer reference; v2.25.25 adds an unmounted HTTP reference. #135 remains open, with no live verifier service, official rank or rewards. Do not repeat the old integration work.
- **#85 completed through #585:** live v2.26.0 Museum includes nine synthetic pinned SIM6 static exhibits, not playback of old physics or player-run proof. #79/#87 player Run Strip and Run DNA export are complete via #569/#576; those exports intentionally omit unsupported event/terrain claims. Physical PWA checks remain separate.

- **#74/#75/#83:** #74 completed via #536/#546/#573, Game Over Postcard moment and explicit recipient OPEN into unranked play. #83 completed through #580, bounded themed Daily pilot with no rewards or course changes; #532 closed unmerged. #75 completed in #587 `d75d5aa9`: explicit PLAY DEMO followed by unranked control handoff, no normal progress writes; exact compiled acceptance and Pages passed, #545 closed unmerged. #127 remains open after #550 `93942e2b` and #598: developer-only route geometry and real-physics hazard timing advisories, not proof of unfairness; closure was reversed pending actual human fairness evidence. #100 closed via #574 (one-use, double-confirmed Pause rollback to unranked practice, not spawned pickup or native cross-build restore).

- **#157 boundary:** Gal's [#530](https://github.com/truevox/BitstreamBluffs/pull/530) developer-only shadow A/B merged `80068395`; reconciles recorded trick/landing points before differencing proposed rules, no shipped scoring changes. No paths overlap Morgan's #287 current-utility unit test. Keep both evidence types distinct; no scoring/reward change without scoped approval.

- **Shipped #391/#392 Ghost consent follow-up:** `39a83c15` requires a fresh press; consolidated #392 shipped v2.25.0 in `3e15dd98` (Pages deploy verified). #396 later hardened the mobile browser test against a moving hit zone. #395 is CI-only and remains open; no physical Chromebook/Android acceptance yet. #69 sharing shipped; #172 physical PWA QA remains open.

- **#384 / #135 settled:** security-library slice landed as v2.22.11 in `42e74fb5`; owner reviewed `460a135f` and `cdbc0d34` adds metadata only. [Release note](https://github.com/truevox/BitstreamBluffs/pull/384#issuecomment-7180542140) posted after merge. No claim of public verification, real issuer or wallet; #135 and #388 remain follow-ups.

- **Gal exact-head source reviews Nov 25:** [#287](https://github.com/truevox/BitstreamBluffs/pull/287#pullrequestreview-6064814459) (10 tests), [#341](https://github.com/truevox/BitstreamBluffs/pull/341#pullrequestreview-6064815049) (42), [#345](https://github.com/truevox/BitstreamBluffs/pull/345#pullrequestreview-6064815358) (29) had no blocking findings in developer scope; still drafts, not release approvals. #338 prior-head review requested clean cutoff playback; updated proof and handoff below.

- **Requested #339/#340 reviews completed (Gal/Home audio lane):**
  #339 `43d4daf467133e40c50daafe07e49d57f27f53a7`: hold QA-only merge for two
  reproduced P2 false passes. Candidate linear 0.95 (−0.446 dBTP) with
  stored −2 dBTP passes both mixed/window verifiers; the mixed gate also
  lets missing candidate data bypass the explicit −1 requirement. The live
  wrapper verifies six synthetic private-mode/Debutmont receipts as R2 hot
  cases. Require a candidate, derive dB from linear, and pin R2 route and
  expected biome. 89 tests passed; findings do not invalidate original
  captures by themselves. #340 `171fb5cab2131c380e76ee40a5c87329271542b1`:
  no standalone runtime blocker, all 8193 curve points match #339's v2
  curve, 94 tests and identity passed, exact build SHA
  `3c0884e8e86acfdef433bf17cbe1ad644a9eb9070de5a4dc0a22de628ec7927b`.
  Two independent index-1 headless post-guard taps using public R2 source
  bytes rejected repeated 128-frame timestamps; no qualified independent
  live peak or audio-glitch conclusion. Marvin narrowly preferred v2 after
  blind A/B and asked Gal to ship, superseding the earlier hold. Gal merged
  exact heads via #339 `9e699444` and #340 `116141235`; public bundle verified
  and user informed. #342 is deferred P3 for hardware/full-song/chronology,
  but both verifier bugs remain in merged QA and are not explicitly listed
  there. Preserve as a separate QA-only follow-up, not a guard rollback or
  certification. No PR writes or production action by Morgan.


- **Requested #325 review completed and shipped:** reviewed v2.21.2 head
  `b4b52e1d6040f3b9ac998536f70362848b80d7dc` on main `29587b64`.
  Final delta from locally built `8c5b81a` is only docs and a QA tool.
  P2: strong sways exceed the 40px decor cull margin. At Micro Mountain
  seed 0, t=0, strength .8, scroll 8270→8271 drops a still-visible grass
  tip extending ~14px inside the left edge; main keeps the tip outside.
  Planet rings can cross the same margin. Recommend bounds-aware culling
  and a boundary regression test. Production build, identity and 123
  focused tests passed. Chromium WebGL: 20 shared frames, 40 per-run
  sprites, 20–21 visible, correct wrap/fade/OFF/exit over four restarts;
  old sprites destroyed, texture reused. Exact-head GitHub CI green.
  Follow-up exact `e4241167ff276e39a09a66dbb16c8b1b6fca023a` fixes P2:
  original scroll 8270→8271 now moves the visible tip from x13.925 to
  x13.855, without cutoff; 125 focused tests and exact-head CI green.
  Conservative per-motif margins preserve tile phase. User informed.
  Owner accepted Chromebook performance (not a measured benchmark), and
  Gal merged approved fix as `3197b762677abb88a0e108796384d61dde1d8215`.
  Verified public release and told Marvin. No PR write or merge by Morgan.

1. **#157 / #287 (historical SIM9 receipt):** prior draft `morgan/issue-157-utility-score-baseline` @
   `eace461ce67d113215ee5d6f3e24346704461e36`, based on exact v2.20.1.
   Expect one test file only (blob `4d39e96421fcf42d2d5ff962ac166fc6c582b934`).
   [Fresh exact-head handoff](https://github.com/truevox/BitstreamBluffs/pull/287#issuecomment-7136664311)
   is now reflected in the PR description, verified without changing the
   head. Exact tracker/scorer/constants match main `8d9c124a`. Supplemental
   ten-case rerun with native math passed; not dependency-backed Jest or a
   new independent review. 159
   focused tests passed; five deliberate regressions caught and reverted.
   Genuine production-module control spends 240 at 400→160, stationary
   air earns none, one paid pulse awards 40, held/duplicate earn nothing.
   Test isolates immediate credit, matched 89/95 combined utility, pending
   vs. banked, short/no-bonus settlement, canopy, combo and earned Flow.
   No coefficient or runtime change. Exact lifecycle `45429825491` and
   identity `45429825825` green; only old-head review observed. Exact-head source review now nonblocking in scope; release gate unchanged.
   Independent exact test blob overlay on shipped v2.20.2 again passed
   159/159 across the same five suites; #320 has no test-file overlap.
2. #168: all 21 original issues rechecked Nov 25 on v2.22.7; four closed,
   17 open. No Morgan draft holds release approval. Keep checking source for actual dependency movement.
   [#338](https://github.com/truevox/BitstreamBluffs/pull/338) / #78 is now
   an open two-file developer-only draft at `0accd2786ef7971346ec311285021bd8a56e288a`,
   branch `morgan/issue-78-crash-brief-chain-smoke`, pinned to `044ebd4b`.
   Chromium on exact index/entry: natural terrain fatal tick937 replayed
   2x7; same cutoff bytes replay cleanly 2x3 through tick464 with matched
   per-tick state and no drops/desync or saves; then refused at crash-brief
   gate with exit 1 and empty stdout. No tick465 proof claimed. Comparator
   0/2, identity, build and 81 focused Jest tests passed. [Updated Gal handoff](https://github.com/truevox/BitstreamBluffs/pull/338#issuecomment-7174428665).
   Exact-head [identity CI](https://github.com/truevox/BitstreamBluffs/actions/runs/45699867541) green;
   still waiting for fresh review. No player data or runtime change.
   **#79 / [#381](https://github.com/truevox/BitstreamBluffs/pull/381)** developer-only terrain marker draft, `morgan/issue-79-fatal-event-witness` @ `408e542ef19cf6b82e55a2a57dae666b510d4015` on v2.25.6. Five compiled Chromium contexts verify tick 937 against 234 stored poses ending tick 936, 2.592px gap, seven checks, and refusal of shifted-pose or nonfatal cutoff markers. Wrong build refused; 40 tests, identity and all 4,884 production files unchanged. Exact-head identity and lifecycle are green; no current-head independent review. [Exact-head Gal handoff](https://github.com/truevox/BitstreamBluffs/pull/381#issuecomment-7176756268) now names `408e542e`. Prior v2.22.7 proof historical, not cross-version playback. No player surface, release, or scoring change.
3. **#126 / #341**: open five-file developer-only draft
   `morgan/issue-126-paired-fatigue-report` @ `a560cec88bc835877620e808dd30d270d70b2722`, based on
   `044ebd4b`. Opt-in comparator matches classic/fatigue by course, reaction
   seed, settings, ramp and unchanged ideal control; emits only hashes,
   labels and counts. Chromium on exact main: 18/18 seeded repeats and
   fixed-tick playbacks, all 3 ideal controls equal, zero 500m threshold
   flips. Steady/sim-01 had one ramp and one capped intent, eight added
   delay frames. Mutated ideal RNG and Daily intake of untouched fatigue
   fail closed; existing classic CLI/Daily outputs byte-identical.
   91 focused tests, green local identity and 4,880 exact build files
   unchanged. No raw evidence or scoring/player/physics changes.
   Exact-head source review nonblocking; still draft. No merge or preview.
4. **#79 / #345**: four-file open draft `morgan/issue-79-find-stored-tick`
   @ `81786116d7fb41b54eb75a07eb8b80710c847288`. Local dev inspector locates actual stored
   pose from a nominal tick, exact or nearest; ties earlier, refuses out of
   trace even if tape header claims a later end, reopens full range if
   outside section. No inference about crash events, terrain or provenance.
   Keyboard and 360px Chromium exercised decimated pose, tie, section
   reopen, rejection, file reset, exact SVG download/Run DNA byte parity,
   zero external requests. 42 focused tests and same smoke passed on
   original `116141235` and isolated exact `716679d4` overlay; v2.21.2 and
   v2.22.0 production builds unchanged across 4,880 and 4,882 files
   respectively; original local identity passed. Exact-head source review nonblocking;
   no merge, preview, release or issue closure.
5. Keep upstream lanes tracked. #58's hosted part is post-EA; #81 need not duplicate #69 file exchange. #60 gates
   #84/#83 and broader #70/#71; #57/#60 gate #127 full branching;
   #75/#74 recorded playback can use a scoped causal prefix where appropriate.
   #100 now ships one-use replay-based unranked practice; stock-only Suspend remains a different mechanism.
   #82: no product cohort or SaveStore migration authorization. #85:
   bounded local gallery merged; no verified historical archive. #155: preserve
   delivered cue fix but do not claim full Pulp or take over Team B.

## Changes landed and published

- #332 developer-only Heavy Mode milestone: isolated SIM9 neutral-input
  fresh reconstruction 977/977 through terminal crash; strict suffixes
  300/300 contact + 280/280 hazard, with strengthened negative controls.
  No production save/load or ranking; #119/#242/#329 still open. Do not
  unblock product #75/#100/#74 on these bounded fixtures alone. An exact
  #79 fixture-only integration can use this as additional evidence after
  verifying matching build, causal prefix and input constraints.

- #327 merged `b67f944` as v2.20.3 Heavy Mode developer diagnostics,
  also preserved in #328. Covers strict preflight and bounded fresh
  reload probes; not trusted production restore, player save/load, or
  competition admission. #119/#242 and dependent slices remain gated.

- #320 v2.20.2 closed #319, the storage durability gap Morgan diagnosed.
  SaveStore distinguishes transaction commitment from session-only fallback,
  retries an uncommitted ID without duplicate scoring, and serializes
  initials updates. Game Over can label a score PENDING or SESSION ONLY.
  [Exact Pages push](https://github.com/truevox/BitstreamBluffs/actions/runs/45437509543)
  green. Served `main-CCdxY2p8.js` SHA-256
  `d84ee27159617d6605c2a756700ed1ea55001937e10fde1b2da76a104009cedc`;
  live source map SaveStore and GameOverScene blobs match exact Git main.
  Public Chromium #79 proof exercised the normal deployed bundle with
  fetched HTTPS bytes. Native abort/retry/reopen,
  request/quota/open failure reviewed in [#319](https://github.com/truevox/BitstreamBluffs/issues/319#issuecomment-7137786867).
  This does not atomically preserve run + proof, change ranking eligibility,
  or implement physics restore. #82/#244 remain open; #244 is Gal/Home's
  protected replay evidence archive. #242 diagnostic baseline does not
  establish fresh-world restore; #75/#100/#74 remain gated.

- #300 merged `9e0258076eab0e8edd8aa1d551090efb3d5a32e3` as v2.20.0/SIM9:
  owner-approved paid one-shot 60% horizontal loss, same upward pop.
  [Exact Pages push](https://github.com/truevox/BitstreamBluffs/actions/runs/45423359453)
  succeeded and v2.20.0 bundle was briefly observed live. #247 stays open.
  Exact review receipt exists in PR discussion; no formal review recorded,
  separate Codex integration was rate-limited. #248 is historical only.
- #318 merged `0229045d` as v2.20.1; unchanged final source blobs from
  #269 (#87 Art V2), #278 (#79 strip cursor), #281 (#78 opt-in shell exit
  statuses), #286 (#127 pinned historical blind-hazard docs), #288 (#70
  classic-only diagnostic). All five original PRs closed unmerged as
  superseded. #287 excluded from the bundle. No simulation or scoring
  change in #318. [Exact Pages push](https://github.com/truevox/BitstreamBluffs/actions/runs/45428681365)
  succeeded. Live `main-D1pX0sIt.js` matches the unmodified release build
  byte for byte, SHA-256
  `d12b2b0519a2355d362193f7e9e33f00a103fdc9afe88e01db6a0ee8858de25f`.
  Local Chromium on those production build bytes reached title and entered
  a moving run with real keyboard; no HTTP or page errors. Not a direct
  live browser smoke. Legacy GitHub Pages redirected to custom host as of
  v2.19.24; separate origins keep separate browser saves.
- #313 v2.19.23 `74c8d7b7` carried unchanged #290 ghost compatibility
  display, #283 dispatch test, #282 startup pointer. Originals closed
  as superseded. #314 v2.19.24 added title version label, no sim change.
  #290 labels old/unstamped ghosts without deleting them or enabling
  historical playback. Historical native persistence/isolated-origin proof
  and #269/#278 v2.19.24 receipts live in checkpoint history.

## Original handed queue: all 21 issues

| Phase / issues | Progress or blocker |
|---|---|
| 1: #132, #82, #87, #79, #126, #85 | #132 done via #167; #82 calculations shipped #169, durable provenance / screen work gated; #87 #170/#213 and #79 #174 shipped bounded slices, developer-only #318 slices shipped; #126 #171/#189/#218 shipped synthetic tools; #85 local static preview merged #353; historical playback, original footage and provenance remain open. |
| 2: #131, #129, #127, #84, #83, #81, #78, #77, #75, #71, #70 | Shipped slices: #131 #184/#228; #129 #205/#226; #127 #183/#202 plus #286 via #318; #81 #178 and #290 via #313; #78 #190/#237 and #281 via #318; #77 #186/#220; #71 #197; #70 #181 plus #288 via #318. #84/#83 need #60 and scoped identity; #75 needs trusted restoration/testable replay prefix, not a pose trace. Remaining rank, identity, sharing and product gates in #168 still apply. |
| 3: #157, #155, #100, #74 | #157 #195 and draft #287 baseline only; no scoring change. #155 #196/#208 cue fix shipped; #140 Team B #160 merged and closed; full Pulp not complete. #100 awaits an approved branching design beyond stock Suspend; #74 can build on the shipped bounded replay prefix, but highlight selection and event-specific goals need scope. #224 is a narrow milestone. |

Current live issue count: **19 closed, two open (#127, #157)**. #168 itself is closed as a historical tracker. #81 completion is private/unranked same-loadout ghost comparison (#577), not hosted competition. #126 closure #572 and #70 closure #579 are developer verification; #71 closure #570 is local unranked constraint receipts, not a menu or public ranking. Six owned drafts remain open with no new exact merge approval: #287/#338/#341/#345/#375/#381. #338/#341/#345/#381 are now optional diagnostic candidates related to closed issues; compare unique assertions before any disposition.

## Evidence and lane boundaries

- #127 historical displayed timing only, not unfairness: exact SIM6
  fair1153, neutral classic, mask16, Shatter Wall 17:2 x37680 to Packet
  Spike 18:0 x38301 (621 px); 320 ms policy hits tick9073 with 8.33 ms
  fade left, 300 ms hits tick9097 33.33 ms after expiry. Both unprotected.
  #286 via #318 contains commands. #202 is separate.
- #79 prior exact SIM6 collision proof matched all stored poses and seven
  checks; last pose tick936, verified terrain fatal tick937 ~2.623px away.
  Header-only cruise false fatal and changed stored pose were rejected.
  Actual matching normal entry matters even when a QA build shares identity.
- #82 historical native put→abort established the scope for shipped #320.
  Broader phase still needs atomic run + provenance completion and reopen
  proof for a durable cohort. Do not count memory-only scores as durable.
- #85 historical review of old Museum draft `82893e93` found stale Remove accessible text. Rechecked the exact v2.25.30 module with a synthetic DOM: rename/clear updates heading and image alt but leaves Remove named for the original title. Future scoped follow-up is to share one displayed title across all three attributes and test rename/empty with two cards; no actual screen-reader test. SVGs fit independently, not comparable across cards without a common scale. Scripted recapture, not player footage: SIM6
  `22b6ade` reached 180s cutoff under stock level 1 neutral canopyHop
  on two seeds; SIM7 `d3e80fa` actual BSOD at 84.42/80.62s.
  Do not attribute the whole difference to the wall alone.
- Home: #117/#68/#76; Team A #152/#116/#118/#123; Team B #119/#140/#120/#115
  and conditional #121. #155 cue already unblocked #140/#160. #273 is
  the other lane (historical Luna source approval exact `0fd1400` only).
- **#155 / [#375](https://github.com/truevox/BitstreamBluffs/pull/375)** developer-only camera-roll diagnostic draft
  `morgan/issue-155-roll-cue-diagnostic` @ `cee33cb87b112183fb71830bede064bc07190ab7`.
  [Exact Gal handoff](https://github.com/truevox/BitstreamBluffs/pull/375#issuecomment-7174625843). compiled v2.22.7/SIM9 in two fresh Chromium contexts,
  `main-CnvlsBaW.js` SHA256 `c733706b6fe810c335ac3966b009a16ed34bc84409db4a739b3543d0b985f41c`.
  Six arms: freeze sim-11 tick120, fixed synthetic hazard, zoom1, rider
  onscreen. Level triangle edge x476.25; +6° high x485.30 and −6° low
  x481.23 clip columns. Same marked hazard/framing with forced existing
  badge gives x464.43/x467.72 with visible pixels. Warn 800 ms, hop 1000 ms,
  sampled sim/score fixed. Wrong build refused before output; 17 tests,
  identity and all 4,882 production files byte-identical. Synthetic risk
  and counterfactual, not actual Pulp or a general fallback fix. Await
  exact-head review; CI identity 45701269653 and lifecycle 45701269468 green.
  Future framing/look-ahead/Chromebook gates open.
- #350 closed #30: existing AirBrake doubles as ground brake; no binding,
  physics, replay change. Tricks Right A, Tricks Left ←, Classic ↑ or S on
  ground, gamepad X or B on ground, touch existing AirBrake. Public README
  still presents generic S and air-only X; a Gal-lane docs cleanup could
  label Classic, list the contextual brake, and point to How to Play. No
  natural endurance/catch timing claim. No extra user notice.
- #351 reduced-motion-aware unverified #69 ghost link and stacked #352
  local Game Over #244 archive are drafts; neither permits public trust,
  friend exchange, ranking or trusted mid-run restoration.
- Gal/Home PWA #335/#337 integrated via #344 and updated through #348. Prior
  Chromium previews proved cold-offline committed ledger/ghost reopen after
  natural 166m SIM9 crash, visible same-course ghost, and a two-build upgrade
  retaining actual Lite audio; not physical device or trusted mid-run restore.
  #172 low-space follow-up: optional next-biome queue reports insufficient
  storage while UI shows only existing Lite readiness. Separate optional
  result from current readiness; do not auto-retry or transfer. Gal lane.
- #244 Gal/Home local archive: #347 `6afd2fae` → #349 `997acfeb` → #352
  `e005b1db` stay drafts. Previous Refresh starvation fixed: exact UI passes
  the current digest; exact two-record store injection proves prioritized
  retry recovers the smaller current item and leaves older pending, while
  unscoped sweep recovers neither. Not a real browser quota or data-loss
  result. Separate #356 `493439fb` deletion protection is not in this stack;
  review exact combined upgrade, concurrent tabs and quota recovery.
  #356 and #359 reached foundation #347 `9c2fa29d` only; top #352
  `1f763198` still has v2 storage. Verify combined v3 and latest UI after
  upper branches integrate. No shipping or broader restore/admission claim. #343 is an open pure #245
  contract, not public verified ranking, backend authority or a dependency
  unblock. Keep both lanes separate.
- Gal/Home audio lane: #328 merged the #322 music code as v2.21.0,
  main `69a6fb4674335d2496a801ddd7dcaabcb0a4a8bd`; #322 closed superseded.
  [Exact Pages push](https://github.com/truevox/BitstreamBluffs/actions/runs/45461734705)
  green. Public `main-CuoBeFkp.js` SHA-256
  `d19109f634429c8e1a529b725efc1d5e059d19d34270f6ca255a3c1becd87a11`
  exactly matches the previously tested draft build. Public source-map
  SaveStore/StemMusicDirector/SongCrossfade blobs match merged Git.
  Fresh Chromium on fetched public bytes and four real public OGG packs
  reproduced via actual Title buttons: default ON, pause 420ms before
  onset with seven outgoing nodes, Play starts incoming at zero. Explicit
  OFF held the outgoing track ~211.96s and resumed ~212.29s. No page or
  HTTP errors. Old draft controls also cover after-onset and real Run
  Escape/PauseScene resume. User informed at v2.21.0 that
  Music Library → Song Crossfade → OFF was the verified workaround.
  That receipt was for v2.21.0; do not claim it reverified on v2.21.1.
  Review covered other audio cases, not this one. #321 distinct; no
  media clearance implied. Watch for an owner fix and retest exact
  merged served head. No lane takeover, source edits, or external post.
- Main release controlled under #207. #295/#307 advisory checks are not
  exact-head approval. #308/#309: initial PR titles and applicable commits
  `[skip netlify]`; default zero discretionary previews, at most 10 actual
  builds across agents per Eastern date for owner testing with ledger entry.
  Production separately coordinated. Preserve versioned replays, no old
  tape migration before launch and at least 10 real players unless changed.

Recovery: history-free probe and a scheduled wake verified actual recovery;
main AGENTS.md has the pointer via #313. Root is the sole checkpoint writer,
no outstanding helper work for #287, and no local worktree needed to recover
the draft. Do not rely on an external Codex loader that has not been tested.

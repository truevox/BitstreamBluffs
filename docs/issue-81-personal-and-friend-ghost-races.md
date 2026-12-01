# P1 #81 — Personal Best and Friend Ghost Races (local-first, non-contact)

**Issue:** https://github.com/truevox/BitstreamBluffs/issues/81

The three original acceptance checks are met by a composition of **existing
shipped code** and a final strict friend/local equipment-compatibility gate:

1. **Select and race compatible ghosts:** Existing #56 GhostLibrary and
   GhostFavoritesView already expose *Best*, *Latest*, and Favorite A/B/C
   for an exact seed+biome mask. On Game Over choose **G / GHOST FAV**, pin
   a Favorite and turn each course role ON or OFF. Future normal runs render
   the current-version roles alongside the live rider using cosmetic
   GhostRider traces. A shared run with multiple roles draws only once.
   **Friend**: on Game Over, deliberately choose **SHARE LINK** twice
   (or local `.bbghost` file if the bounded URL is too long). The recipient
   opens **ENTER SEED → OPEN GHOST LINK**, explicitly chooses **PREVIEW**,
   then selects **RACE GUEST**, reviews the "NO XP / SHARDS / SAVES" warning,
   and confirms **RACE GUEST** a second time. Race is visually overlaid
   by a single translucent **GUEST** GhostRider on a genuine live RunScene.
   No ghost has a Matter collider or drives the player's inputs.

2. **Compatibility is visible and fail closed for comparisons:** Imported
   `.bbghost` and `#bbghost=` tapes must pass the original #69 strict
   transport allowlist (size, digest corruption detection, original SIM,
   tick rate, physics and run mode). Version/format failures show a visible
   refusal. A local personal record with incompatible source version is
   shown as **INCOMPATIBLE** by GhostFavoritesView and is excluded from
   actual current-terrain display by GhostLibrary. A friend-vs-local
   *gap* now additionally requires the same exact original course/rules
   **AND a compatible physics loadout**, not merely the same seed: sync
   level, shield/other boosts, upgrade ranks, magnet rules, Kodiak on/off,
   Kodiak pack mode and active Kodiak version. Missing loadout metadata
   fails closed; equivalent boost order and upgrade-map entry order are
   normalized. If equipment differs, the preview explicitly says
   **LOCAL LOADOUT DIFFERS**, draws no misleading local comparator or
   numeric gap, and offers only clearly unranked guest practice. Different
   normal/daily rules similarly refuse local comparison. Incoming tapes
   with unrecognized equipment do not pass the strict import/parser gate.

3. **Explicit sharing and privacy:** Sending input actions, course seed,
   equipment and score requires TWO explicit consent presses. No upload,
   advertising identity, profile, account metadata, authenticated sender
   claim or storage on the recipient's device is implied by the URL.
   Link transport is a **fragment**, and file fallback is local-only. No
   automatic playback or import on direct-link arrival: the recipient must
   select PREVIEW, then separately agree twice to launch the unranked
   friend race. It creates no official human score, ghost-library record,
   RunRecord, Verified claim, progress, wallet or replay authority. The
   recipient cannot infer that the sender is really a particular person;
   synthetic/fabricated inputs are **UNVERIFIED** by design.

**Important scope:** The race is asynchronous and *non-contact*. It is not
network multiplayer, verified human-vs-human matchmaking, an official
leaderboard, or a physical contest between equally upgraded sleds. When
one user's equipment differs, there is still a playable **unranked
visual-only** guest challenge; a numerical equal-footing comparison is
**not** asserted. Local role display is cosmetic, not a rankings claim.

## Release proof

```sh
npm test -- --runInBand \
  tests/src/ghost-friend-compatibility.test.js \
  tests/src/ghost-link-preview.test.js \
  tests/src/ghost-guest-practice.test.js \
  tests/src/ghost-link.test.js \
  tests/src/ghost-tapes.test.js \
  tests/src/ghost-course-rows.test.js
node tools/ruleset/build-ruleset.mjs --check
node tools/ruleset/build-ruleset.mjs --check-identity
npm run build
CHROMIUM_EXECUTABLE=/usr/bin/chromium BSB_LINK_DIST=dist \
  BSB_GUEST_PRACTICE=1 node tools/test-real-ghost-link-browser.mjs
```

The compiled-Chromium test uses a genuine Game Over GhostTape from the
current RunScene; explicit original two-click share, original local BEST
comparison, a same-course *different equipment* friend link that must
show `LOCAL LOADOUT DIFFERS` and **no fake gap** with no library or RunRecord
writes, forged guest trace that remains untrusted, stale async candidate
invalidated on edit, direct recipient URL that never auto-starts, physical
recipient double-consent **RACE GUEST** into real Phaser with one visible
non-contact guest, no original or friend score/ghost records, and no page
JS errors. This does not mutate physics, SIM_REVISION, source replay,
GhostTape wire format, local saves, scoring or competitive policy.

No new issue was opened for this work. Existing #81 may be closed only
when independent exact PR-head CI passes, including the actual compiled
browser and the original source identity gate. Fresh merged-main CI and
public deployment are separate claims and should be checked explicitly.

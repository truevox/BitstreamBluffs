# P1 #84 — Searchable Seed Library: source-derived terrain tags

[Existing issue #84](https://github.com/truevox/BitstreamBluffs/issues/84). Player-facing archive search/share was already shipped by merged [PR #489](https://github.com/truevox/BitstreamBluffs/pull/489); this completes the original trait-index acceptance instead of opening new issues.

## Player use

From **PROFILE → SHARD SHOP → UPGRADES → MANAGE COURSE ARCHIVES → FIND SEED**, type a seed substring, exact decimal `@MASK`, saved `#fav` / `#favorites`, or a **recomputed source-terrain tag**. The original **COPY SELECTED SEED + MASK** action works on a filtered row, without revealing a profile or uploading data. Separate **CONFIRM DELETE** remains explicitly selected; changing a search, page, or a failed scan clears deletion/share selection. Searching alone never creates, alters, shares or removes a course.

The generated tags, all lowercase and case-insensitive on entry, are:

| Filter | Reproducibly measured from the FIRST 2,000 metres of generated course geometry |
| --- | --- |
| `#gap` | At least one actual generator gap; does not prove it can be cleared |
| `#biggap` | Actual generated gap width at least 192px (9.6m), not a difficulty verdict |
| `#hazard` | At least one original generated hazard |
| `#busy` | At least 14 hazards over the fixed 2km window (geometry density only) |
| `#clear` | At least one continuous 6000px (300m) *horizontal interval without generated hazard objects*; not a rideable/safe line |
| `#launch` | Original generated flight launch descriptor, whether or not a landing was found |
| `#trick` | At least two source-generated launch opportunities with projected landings and air time >=0.9s; a **geometry trick-playground candidate only**, not proven human-airtime/trick success |
| `#hazard:packetspike` | One actual named original hazard family (example); use any original generated def ID, lowercase |
| `#biome:pyramid-peak` | Actual original chunk biome assignment (example), not inferred from selected mask bits |

There are **no user-authored or guessed gameplay tags** and no claim of fair/human-playable routes. All tags are recreated with the production `TerrainGenerator`, the precise original stored seed+biome mask and the installed chunk/hazard/powerup/terrain-mod/biome content. The chosen 2 km limit is explicit and reproducible; nothing is assumed about the rest of an infinite procedural mountain. Simulation identity is current compiled `SIM_REVISION` (9 at implementation), not cross-version historical physics support. This is **geometry observation, not a Matter physics rollout or Verified run**. For physical reachability or player reaction windows consult the distinct #127/#70 engineering efforts, which are not absorbed or silently closed here.

## Safety and low-power performance

- Trait indexing happens **only after an explicit `#...` terrain search**, not at Title boot, run start, Profile open, every frame or in the background. One archive yields each browser event-loop turn to avoid a single long synchronous 100+ seed scan. The per-course builder stops after reaching 2km or a hard 64-chunk ceiling and fails closed if the scan is incomplete.
- Observations live only in an ephemeral `Map` inside the ShopView; they are discarded when the user changes search, navigates away, deletes a course or destroys the view. Cross-tab storage refresh invalidates the index. The results appear **only after all saved canonical courses have been successfully observed**; a bad source/legacy incompatible mask/content set produces an explicit unavailable status, not a false no-hazards or misleading partial list.
- Source `courseKey(seed,biomeMask)` is checked before any index entry; archive search deduplicates by that same canonical key and preserves existing local course order. The index is read-only; it does **not** create IndexedDB objects, save generated traits, derive profile/ghost/TAS authority, mutate terrain, score, loot or ruleset, or change media/physics.
- Exact seed+mask copied to the clipboard is still the original local course key, not a newly inferred or normalized course. Empty query and existing seed/mask/favorite filters stay intact.

## Repeatable release proof

```sh
npm test -- --runInBand \
  tests/src/course-terrain-traits.test.js \
  tests/src/course-archive-search.test.js \
  tests/src/course-archive-search-ui.test.js \
  tests/src/course-archive-capacity.test.js \
  tests/src/ghost-course-rows.test.js \
  tests/src/terrain-golden-mask0.test.js \
  tests/src/terrain-preflight.test.js
node tools/ruleset/build-ruleset.mjs --check
node tools/ruleset/build-ruleset.mjs --check-identity
npm run build
BSB84_PRODUCTION=1 CHROMIUM_EXECUTABLE=/usr/bin/chromium \
  node tools/qa/issue84-archive-search-browser.mjs
```

The production Chromium test opens actual Title → Profile → Shop → archive view in the compiled game; a read-only detached three-course library fixture avoids modifying anyone's saved data. It uses real DOM search entry and player pointer row/SHARE clicks. Original substring and favorite search, exact clipboard bytes, `#gap`, specific source biome/hazard families, no `#biggap` and absence of a stale delete confirmation are asserted against independent original-generator source data; **zero HTTP mutations or JS errors**. The source-specific Jest tests repeat the first-2km computation, reorder content definition objects, prove deterministic byte-identical observations, check identity/duplicate protections and cancel a mid-scan request before it can revive an obsolete selection. Independently pinned production source and identity gates are required before closure.

**Ticket boundary:** P1 #84 covers reproducible indexing, filtering, copying and canonical identity. It does not automatically curate the official Daily (#70/#83), certify human fairness (#127), evaluate ghost policies, offer offline infinite-terrain indexing, or create online/social sharing.

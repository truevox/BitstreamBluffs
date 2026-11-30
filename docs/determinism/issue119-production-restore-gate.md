# P0 #119: production RunScene restore API — contact and hazard parity

This is a **developer-only exact-source build test**, not player-facing Save/Load, a
trusted imported file, a verified leaderboard claim, or wider Suspend admission.
It supplements the older diagnostic Heavy Mode proof with an independent call to
the actual `createRunSceneRestoreKit(Phaser).capture/restore` operational interface.

## Reproduction

From a clean checkout with locked dependencies and Playwright Chromium installed:

```sh
npm run gate:heavy -- --production-runtime
```

The top-level gate checks source/build identity, builds into a private temporary
directory, binds preview only on numeric loopback, uses a fresh receipt file and
does not permit `ONLY`/`EXACT_ONLY` filters, cached results, supplied remote URLs,
or relaxed restore flags. The existing `npm run gate:heavy` diagnostic baseline
remains a separate check. Both execute in the Heavy savestate GitHub workflow.

The production-mode fixture still uses the same exact bundled Phaser 3.90/Matter
implementation. Two independent Chromium browser contexts create new Phaser
games and new Matter worlds for each case. The original run advances to a
snapshot tick; `createRunSceneRestoreKit` captures an authoritative full snapshot,
which is transferred through JSON to a held-at-tick-zero fresh destination and
restored by the production API. Source and destination then advance using the
**same tick-indexed controller tape**, and every tick is compared across the
whole causal subsystem digest, sled state, score, tick and recorder history.

The source fixtures are intentionally explicit about nonstock QA interventions:
the contact case enables scramble and real terrain collisions; the hazard case
starts at a pinned distant generated chunk with timed moving hazards, shields and
Kodiaks. These QA interventions are not described as stock-human play or
as evidence that #424's suspended player-save admission supports those modes.

The strict gate requires positive fixture witnesses (non-sensor active contact
pairs at the contact boundary; real hazard-hit records at the hazard boundary).
A zero-contact or zero-hit fixture is a **failure**, even if the digests otherwise
match. Neither test silently accepts early crashes or missing final recorder
coverage.

## Malformed and incomplete snapshot refusal

Before accepting a positive result, each source fixture runs five independent
recorder-prefix corruption cases and eighteen independent full-Matter preflight
corruptions through the **same production restore API**. Every case must fail
visibly, and the held destination's causal digest and recorder prefix must
remain unchanged. A separate deliberately malformed but superficially
preflight-compatible geometry case is attempted in a third disposable context;
even a late failure must discard that candidate, leaving source and original
destination unchanged. Incomplete snapshots never authorize partial resumes.

Coverage of the corruption harness is checked by count **and** exact expected
error family; the gate cannot become green by omitting controls or substituting
a diagnostic-only restore call. The final repaired GhostRecorder prefix must be
independently admissible and its finished tape must match the uninterrupted run.

## Boundaries and follow-ups

This proves a particular full-snapshot codec and runtime's parity for these
contact/hazard fixtures, **not** every possible generated encounter, arbitrary
user file, cross-version state migration, normal-play infinite survival or
physical-device resilience. #424 remains the separate production player
Suspend/Resume release and OS eviction / Chromebook / upgraded-loadout work.
No SIM_REVISION, scoring, physics, save eligibility, player version, verified
result, shred/shard economy, or gameplay UI changes are part of this gate.

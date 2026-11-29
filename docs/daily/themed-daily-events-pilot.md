# P1 #83 — Themed Daily Events: initial five-date personal-goal pilot

**Status: conservative player-facing P1 pilot, not a new official Daily competition, reward, course curation algorithm, or future commitment.** This is a Gal Friday implementation slice of a 2026-11-21 *research suggestion*, not evidence Marvin approved a monetized/rewarded event schedule. The Steam/commercial launch priority is player return rate without sacrificing deterministic replay trust.

## Current behavior

On five frozen, explicitly listed UTC dates, the ordinary Daily gets a **named optional personal goal**. It appears in the Title cabinet card and the Daily modes modal, and the real Game Over ledger title bar says `EVENT NAME CLEAR` or `EVENT NAME RETRY` based solely on that run's already-recorded statistics. Both Daily Classic and Daily Draft remain selectable and continue using the exact same seeded terrain/physics/board identity as before. **No event-specific points, Data Shards, XP, paid feature, reward, leaderboard rank, extra run slot or official verification is granted.** Failing or completing an event never changes the Daily score or streak.

| UTC date | Event | Optional goal | Existing Daily rule | Existing biome mask |
|---|---|---|---|---:|
| 2026-11-30 | TRICK TRIO | Three distinct recorded trick types | slickLines | 8 |
| 2026-12-03 | CLOSE CALL | Two recorded near misses | stiffNeck | 0 |
| 2026-12-06 | LONG HAUL | 250 recorded metres | heavyPackets | 128 |
| 2026-12-09 | HANG TIME | 1.4 seconds maximum airtime | stickyBits | 0 |
| 2026-12-12 | COMBO LAB | 3× best recorded combo | turboTuck | 1 |

The catalog is versioned and editorially append-only. Historical dates **before 2026-11-30** and all unscheduled dates display exactly the original Daily Patch and are not retroactively labelled as events. An event never supplies a new terrain seed: `daily-YYYY-MM-DD` stays the canonical course seed. `DailyPatch.getDailyInfo`, `biomeMaskForDate`, scoring, RunRecord hash, replay tape and Ranking are unmodified. Old archived courses can still be replayed using their original Daily seed, rule and mask. This lets local players practice an event's old seed without it being treated as an official event clear.

## Safety and fallback

- `src/systems/DailyEvents.js` validates each catalog row against the **original day's** canonical `DailyPatch.infoForDateKey`. Mismatched rule, mask, bad event id, illegal goal wording/target or duplicated scheduled dates returns **no event**, while preserving the base Daily unchanged. No generic user-provided event metadata is accepted as executable gameplay.
- The catalog labels are purely human-readable goals; there is **no new input constraint** such as one-button controls. Those could change gameplay legality and need separate versioned ruleset/replay decisions. This pilot does not satisfy a fully curated seed/physics-verified gauntlet factory; that dependency remains #70/#83 future work.
- Goal evaluation is side-effect-free and based only on already-recorded `tricks`, `nearMisses`, `distanceM`, `maxAirtimeMs` and `bestCombo`. Imported, typed/practice, tool-assisted, ghost or TAS records cannot show a local `CLEAR`; malformed/NaN/negative stats return an unverified state, never a success.
- The official Daily identity stays `dailyOfficial`, exact date-derived `dailyRuleId` and `biomeMask`; Daily Draft remains equal-budget and on its own board. This is an **informational local personal milestone**, not a server-trusted claim of human play, a receipt, a ranked score or a shard transaction.
- All five event entries are explicit and finite. **No fabricated recurring "event" after December 12**, no promise of infinite daily curation, and no hidden reliance on network. New dates require an append-only reviewed catalog addition, suitable actual course selection and player response measurements.

## Test gates

```bash
npm ci
npm test -- --runInBand tests/src/daily-themed-events.test.js tests/src/daily-official.test.js tests/src/daily.test.js tests/src/daily-hud-label.test.js
npm run build
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/daily-themed-events-browser-smoke.mjs
```

Chromium UI gate pins only the `new Date()` constructor (not `Date.now`, which must continue advancing for the game clock), opens a **fresh isolated browser context**, confirms Nov 30 Title + modal event strings and official Daily Classic live seed/mask/rule, produces an actual fatal run then asserts **truthful** `TRICK TRIO RETRY` in the real Game Over ledger, and separately checks Nov 29 still renders the normal Daily Patch. No persistent user profile is accessed.

## Remaining acceptance for closing #83

- Confirm actual curator-approved selected seeds and specialty *physical constraints* via #70, including real physics and honest replays. Nothing in this first pilot changes course generation or enforces variant controls.
- Evaluate real players' Daily return rate/goal difficulty and verify goals against exact observed recordings. No instrumentation tracking identifiers is added by this slice.
- Obtain product owner approval for whether these optional goals become a permanent event calendar, whether rewards exist, and whether an alternative event mode needs a separate ranked ruleset and archive identity. Never silently add them to the official human leaderboard.

**Release policy:** This work is reviewable as a non-authoritative UI/optional-goal pilot; keep #83 open for verified curation and product decisions. Independent exact-head source review and GitHub CI are mandatory before merging; no automatic deployment or version bump.

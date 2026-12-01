# Speed & Style pass (v2.28.0): decision record

Shipped to `main` 2026-12-01: `449664db` (feature), `0fb49af1` (Suspend hotfix),
`ffd492ff` (SIM9 gates historical). Development history is on branch
`cc-friday/youthful-pasteur-reuile`. Changelog: v2.28.0.

Every entry below says **who decided**. **Owner** means Marvin said it explicitly in
the session. **Lead** means CC Friday made the call while carrying out an owner
request. A lead call is a default, not a locked decision: change it whenever the
owner wants.

## Owner decisions

1. **Make upgrades, speed and tricks more fun** (owner request). Implementation
   (lead): the VELOCITY BONUS, the speed-tier HUD, the AFTERBURNER and FLOW KEEPER
   tracks, milestone goals in the shop, and the items below.
2. **Gate the unlimited upgrades behind a few ranks of a logically earlier upgrade**
   (owner). Implementation: a child track unlocks at **parent rank 3**
   (`UPGRADE_PREREQ_RANK`), and that is the only gate. The tree shape (lead, with
   item 3 from the owner):

   ```
   RACE SPEED ──┬─▶ AFTERBURNER
                └─▶ BSOD HEAD START
   HOP HEIGHT ──┬─▶ FLIP CONTROL ──┬─▶ AIRBRAKE LIFT ─▶ PARACHUTE FUEL
                │                  └─▶ FLOW KEEPER ─▶ STYLE DIVIDEND
                └─▶ DIVEBOMB POWER
   MAGNET MAGNITUDE ─┬─▶ MAGNET MEASURE
                     └─▶ MYRIAD MAGNETS
   ```
3. **PARACHUTE FUEL goes "at least 2, maybe 3 tiers back"** (owner). It sits three
   tiers deep: HOP → FLIP → AIRBRAKE → CHUTE.
4. **"Nobody that cares has stats or dailydrafts they care about. Do it right: make
   daily consistent with the base"** (owner). Consequences:
   - There is **one tree rule everywhere**. `treeRanks()` is used by shop purchases,
     run loadouts and Daily Draft. Ranks the tree does not allow are never applied.
     There are **no legacy compatibility shims** for old saves, Draft builds or
     boards before launch.
   - **Daily Draft rules v3:** all 12 sled tracks under the same tree. A locked track
     cannot take ranks, and lowering a parent below R3 clears its dependants. The
     budget stays 1,200 (lead). This supersedes the track list and version in
     `DAILY-DRAFT-EQUAL-BUDGET-20261118.md`.
5. **A rank-5 perk on every track** ("Do it", owner). Each track's R5 perk adds
   **new behaviour**, not a bigger number. The perk list and tuning are lead calls:
   SLIPSTREAM, DOUBLE HOP, STICK IT, KICKFLIP, THERMAL, METEOR, ADRENALINE,
   NITRO TAIL, SOFT LANDING, FLOW FEED, AFTERGLOW and LODESTONE. The canopy R12
   BLUFF REFILL stays hidden.
6. **DOUBLE HOP is a rank-5 perk, never its own track: "it will be WAY too op"**
   (owner). Its constraints are lead calls:
   - It sits at HOP HEIGHT R5, gives one air hop per flight at 65% strength, and
     works only past coyote time, after the apex, and with the chute closed.
   - It **shares the AirBrake kick's once-per-flight latch** (`airBrakeKickUsed`),
     so each flight gets hop *or* kick, never both. Both re-arm on genuine terrain
     contact.
7. **Push to main** (owner). The release step (lead, following repo rules):
   `LAST_RELEASED_SIM_REVISION = 10`, so **SIM_REVISION 10 is released**. Any further
   causal behaviour change needs SIM_REVISION 11.
8. **SIM9 evidence gates: "historical now, re-approve later"** (owner).
   - The AirBrake 24-seed closure (#247), the BSOD long-horizon closure (#128) and
     the Phase 0 frozen-champion receipt keep verifying their pinned SIM9 evidence,
     but no longer compare it to live code.
   - A fresh Phase 0 evaluation still refuses on a revision mismatch.
   - The BSOD live recapture runs only while SIM_REVISION is 9. Otherwise CI posts
     an explicit notice.
   - Re-approval under revision 10 is tracked in #627.

## Lead calls worth reviewing

- **STYLE DIVIDEND is economy-only and the one Draft exception.** Banked trick points
  pay Data Shards when a run is credited.
  - It never enters a run loadout or replay, so it never marks a run as modded and
    needs no UPGRADE MODE.
  - It is **excluded from Daily Draft**: free Draft credits must not buy real-shard
    income. Draft stays "build a sled", which is otherwise consistent with item 4.
- **Provisional tuning, to retune after human play:**
  - VELOCITY BONUS tiers are 490 / 620 / 780 px/s horizontal speed for ×1.15 / ×1.3 /
    ×1.5, calibrated from 110 bot trick events to about 35% / 12% / 3%.
  - The STYLE DIVIDEND cap is 18 shards per 1000 trick points, which is about +50%
    shards at R10 on the repo's 4,200-point / 70-shard solid-run fixture.
- **Speed HUD tiers use horizontal speed**, matching scoring, so a steep fall cannot
  shout BLAZING. Only BLAZING and LUDICROUS get a callout, with a 4 s cooldown.
- **THERMAL refuels mid-air.** Touchdown already refills the canopy, so the perk
  refunds 25% of a tank per rotation trick while the chute is closed. That is about
  650 ms of flight for about 220 ms of chute, so it never produces net air time.
- **Magnet perks avoid new saved state.** FLOW FEED replaced VACUUM, because pulling
  pickups would have meant moving Matter bodies. LODESTONE's granted magnet is not
  counted as a mission pickup.
- **Playtest watch:**
  - Hop-or-kick may feel harsh during BSOD escapes.
  - On jagged terrain, the landing forecast can occasionally hold a late hop press
    for the normal landing hop instead of letting it fire as a DOUBLE HOP.

## Incident: Suspend refused on main (about 20 minutes live)

- **What happened:** DOUBLE HOP added `doubleHopFrac` to `PhysicsTuner.getEffective()`.
  The savestate `currentPhys` schema whitelists fields exactly, so every stock Suspend
  was refused in the compiled build. Jest stayed green because its fixtures were built
  from the schema.
- **Fixed:** in `0fb49af1`. No saves were lost; Suspend refused to save, and the run
  carried on.
- **Guard:** `tests/src/savestate-phys-fields.test.js` compares the **live** tuner
  output, with every perk on, against the schema.
- **Process rule:** before pushing any causal or physics change to `main`, run the
  compiled browser QA for Suspend and restore (`tools/savestate-experiment/*`), not just
  Jest. Also grep `tools/` and `.github/workflows/` for hard-coded `simRevision` pins,
  which Jest never runs.

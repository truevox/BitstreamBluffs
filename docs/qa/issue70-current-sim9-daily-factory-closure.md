# P1 #70 — Source-verified offline Daily factory and reproducible real-physics shortlist

**Closure of the existing three-item issue contract only.** This is **offline
candidate screening**, never a new official Daily publication, schedule,
leaderboard score, authenticated human run, fairness guarantee or new biome
unlock. The original #70 brainstorming mentioned a fully automated Daily
factory; the implemented first acceptance is the requested reproducible,
source-verified *shortlist* with multiple physical riding policies and varied
synthetic reaction timing. The owner has NOT approved letting this tool choose
which official Daily players see.

## Implementation already on `main`

[PR #181](https://github.com/truevox/BitstreamBluffs/pull/181) introduced the
strict offline `tools/sim/shortlist-daily.mjs` reader of complete verified
Human-Noise panels; [P1 #126](https://github.com/truevox/BitstreamBluffs/issues/126)
then added current-SIM9 real-browser repeat/playback verification for those
panels. This #70 closure adds independent **native Matter** policy trials and
source-bounded real procedural geometry evidence. It neither edits nor schedules
`DailyPatch`, player runs, GhostTape format, rankings or course seed policies.

## Fresh current-SIM9 physical evidence

Original baseline checkout `1b5dbfd123783a00eaf449d659bed60b3cb16baa`
(v2.25.38, SIM9); every result originated from that source in fresh local
Chromium, with no game physics modifications, fake movements, saved runs,
manual terrain edits, invulnerability, or fabricated hazard positions. The
**dedicated exact-HEAD** GitHub CI workflow re-executes the same native tests
against the merged-candidate source, not just old JSON artifacts.

- A three-course × three named reaction profile (**ideal / steady /
  distracted**) panel under the real fixed-tick `hop` policy at 500 m / 25
  simulated seconds, original seed label `bb-noise-1`, biome mask 0, no Daily
  rule modifier: **9/9 seeded repeats and 9/9 captured fixed-tick input
  playbacks matched the nine native original trials**. Source panel SHA-256:
  `9402f8de1456ed2e1ec22605301dfc231669cc29a14817b3806ec2e52747d2ae`.
- The existing strict offline shortlist tool ran twice on identical raw bytes
  and produced **byte-identical** candidate JSON (SHA-256
  `bc19a5e390a1bbfa24b7f2613aac5ede86a5b55eab7d0ded150b6e40a7da6597`).
  Its only candidate was `sim-01`: ideal **passed**, steady **passed**, and
  distracted **crashed** before the threshold. `sim-02` and `sim-03` were
  explicitly retained as unselected controls.
- Native physics, **two additional independent riding policies** on all
  three exact same courses: `handsOff` and `flip`, two repeated physics runs
  each, **12/12 source-locked reproducible**. Unlike the generation-only
  terrain pass, these physically executed the game and terminated naturally.
- A separate current-source `terrain` generation pass produced **actual
  procedural hazard bands** from the generator for those same three seeds.
  This geometry analysis is not a physical ride and is never misreported as
  one. First 500m band:

| Course | Generated hazards | Fatal-on-hit hazards | Launch lips | Bridges | Native handsOff | Native flip |
| --- | ---: | ---: | ---: | ---: | --- | --- |
| `sim-01` **candidate** | 3 | 1 | 3 | 0 | hazard crash at 312.4 m | passed 500.0 m |
| `sim-02` control | 4 | 2 | 3 | 0 | hazard crash at 186.1 m | hazard crash at 186.2 m |
| `sim-03` control | 4 | 2 | 2 | 1 | hazard crash at 342.8 m | passed 500.3 m |

The contrast shows that different riding policies change which terrain
survives and that the candidate is interesting for further testing. It does
**not** prove fairness, skill distribution or optimal course balance.

## Original acceptance checks

- [x] **Offline reproducible shortlist with evidence:** original strict #181
  reader, byte-identical output, source SHA-256, full input-repeat and playback
  records, and current physical-policy/terrain evidence in one locally verified
  report. Failed/partial or unverified input panels fail closed.
- [x] **At least one candidate verified on real physics:** `sim-01` reached
  500 m with two distinct policies (`hop/ideal` and `flip`), repeated under
  the actual 120 Hz fixed-tick native RunScene + Matter harness. The
  less-precise `distracted` input and `handsOff` policy failed naturally.
- [x] **Existing Daily rules stay deterministic:** original `DailyPatch` source
  unchanged; current 110/110 focused tests across ordinary Daily, Official
  Daily, post-cutover biome rotation, shortlist and seeded bots pass. The
  offline closure checker asserts exact existing eight-rule order and the
  2026-11-17 cutover, then checks identical rule, mask, seed and stored-day
  history at both UTC boundaries for a pre-cutover, cutover, current and future
  day. Examples: November 16, 2026 `airDancer`/mask 0; November 17
  `stiffNeck`/mask 32; November 30 `slickLines`/mask 8. Additionally,
  a **real current-SIM9 Matter run** on `daily-2026-11-30`, **biome mask 8**
  and **actual `slickLines` rule modifiers** was executed twice with the
  hands-off policy: both naturally crashed at **204.1 m** with exact native
  pose/terminal agreement. This is a synthetic practice test under a real
  Daily configuration, NOT an authenticated official Daily player result.

## Reproduce from scratch

From the checkout under test, with `npm ci` and Chromium installed:

```sh
mkdir -p /tmp/bsb70
node tools/sim/run.mjs --noiseProfiles ideal,steady,distracted \
  --seeds sim-01,sim-02,sim-03 --biomeMask 0 --rule none \
  --maxM 500 --maxSec 25 --noiseSeed bb-noise-1 --verify \
  --out /tmp/bsb70/panel.json
node tools/sim/shortlist-daily.mjs --panel /tmp/bsb70/panel.json \
  --build "$(git rev-parse HEAD)" > /tmp/bsb70/shortlist.json
node tools/sim/run.mjs --policy terrain --seeds sim-01,sim-02,sim-03 \
  --biomeMask 0 --maxM 500 --workers 2 --out /tmp/bsb70/terrain.json
for policy in handsOff flip; do
  node tools/sim/run.mjs --policy "$policy" --seeds sim-01,sim-02,sim-03 \
    --biomeMask 0 --rule none --maxM 500 --maxSec 25 --verify --workers 2 \
    --out "/tmp/bsb70/${policy}.json"
done
node tools/sim/run.mjs --policy handsOff --seeds daily-2026-11-30 \
  --biomeMask 8 --rule slickLines --maxM 500 --maxSec 25 --verify \
  --workers 2 --out /tmp/bsb70/actualDaily.json
node tools/sim/verify-daily-factory-closure.mjs \
  /tmp/bsb70/panel.json /tmp/bsb70/terrain.json \
  /tmp/bsb70/handsOff.json /tmp/bsb70/flip.json \
  /tmp/bsb70/actualDaily.json
```

The verifier requires complete native repeated measurements for both extra
policies, a nonempty genuinely verified shortlist, source-labeled input hashes,
real generated hazard bands, frozen UTC Daily history, and a second
source-locked physical replay of the actual UTC Daily's modifier and mask.
The CI gate also intentionally tampers with one physical replay result and one
replay-verification flag. Both altered receipts MUST be rejected with nonzero
exit status and **no success output**; a caller's assertions alone are never
accepted as physics proof. Results include only
course seed identifiers, modeled profile outcomes, coarse geometry bands and
rule/mask snapshots. **Do not import the result as an official Daily or human
ranked score.** Source SHA and caller-asserted Git commit are not cryptographic
proof of who played: provenance is provided by the fresh, exact-HEAD CI runner,
not by trusting arbitrary imported JSON. No raw input rows, scores, user
accounts or privately saved GhostTapes are committed. All data stays local to
the disposable CI runner. Future curations can evaluate more seeds and
biomes, but no new tracking issue is needed to close these existing criteria.

[skip netlify]

# DESIGN.md — Bitstream Bluffs design system

> **Read this before building or changing any screen.** It writes down the design system that
> already exists in `src/ui/` and the decisions from the Nov 26–27, 2026 CEO and design reviews.
> **The code is the source of truth.** If this file and the code disagree, the code wins, and the
> file gets fixed in the same PR.
>
> Last updated from `main` @ `5d31860` (Nov 27, 2026, after the design review outside-voice round). Suggested line for `AGENTS.md`:
> *"Before building or changing any screen, read `DESIGN.md`."*

---

## 1. Identity

A **synthwave arcade cabinet**: a downhill neon trick race, played on a CRT. Chrome wordmark, a
striped sun, layered neon ridgelines, a perspective grid floor, scanlines, and a 5×7 pixel font.

Principles:

- **Amplify the relationship, hide the machinery.** Every interface should amplify the player's
  relationship with the game, the slopes, or their riders. If an interface mainly exposes the machinery
  underneath (hyperparameters, algorithm names, raw stats), it belongs in Advanced.
- **One cabinet, one voice.** Every screen, including the Evolution Lab, uses this visual language.
  Nothing looks like a different product with a neon coat of paint.
- **Crisp pixels.** Native 480×270 grid, integer text scales, pixel-exact strokes. No blur shaders.
- **Colour comes from the palette, never from the art.** That keeps accessibility and themes working.
- **The retry loop is sacred.** Nothing interrupts a run or delays an instant retry.
- **Every screen works with keyboard, gamepad, mouse and touch.**

## 2. Canvas and scaling

| Thing | Value | Where |
|---|---|---|
| Logical canvas | **480 × 270** | `GAME_WIDTH`, `GAME_HEIGHT` in `src/constants.js` |
| Rendering | `pixelArt: true`, `roundPixels: true` | `src/main.js` |
| Scaling | `Phaser.Scale.FIT`, `CENTER_BOTH` (letterboxed) | `src/main.js` |
| Coordinates | Always native 480×270 px | all layout modules |

Design and lay out at native size. A mockup at 2× is 960×540, at 4× is 1920×1080.

## 3. Colour

### 3.1 Palette keys

Only these keys exist (`PALETTE_KEYS` in `src/constants.js`; values in `src/data/palettes.json`):

| Key | Default | Colour-blind |
|---|---|---|
| `bg` | `#05060f` | `#05060f` |
| `bgAlt` | `#0c1024` | `#0c1024` |
| `cyan` | `#00f0ff` | `#56b4e9` |
| `magenta` | `#ff2bd6` | `#cc79a7` |
| `lime` | `#9dff3a` | `#f0e442` |
| `amber` | `#ffb000` | `#e69f00` |
| `text` | `#d8f6ff` | `#f2f2f2` |
| `danger` | `#ff3b3b` | `#d55e00` |

### 3.2 Rules (enforced in code)

1. **Use palette keys, never raw hex**, in game code (`ARCHITECTURE.md` §UI). Resolve through
   `Theme` (`theme.color(key)`, `theme.css[key]`) and paint inside `theme.bind(fn)` so a palette or
   theme change repaints live.
2. **`danger` is never recoloured**, by a biome (`withBiomePalette` skips it) or by an equipped UI
   theme (`Cosmetics.themedUiPalette`). Hazards must always read as hazards.
3. **The colour-blind palette wins.** It refuses equipped UI themes, and biome overrides merge on top
   of it key by key, so a biome can never undo an accessibility setting.
4. **Biome palettes are partial.** A biome only overrides the keys it wants to move.
5. **Authored art is white or greyscale** and gets its colour from `tint` (`MenuArt.js` rule 1). Never
   bake an accent colour into an asset.
6. **Art is optional.** A missing or broken asset returns `null` and the caller draws its procedural
   fallback (`MenuArt.js` rule 2).

### 3.3 Accent roles (proposed convention, not yet enforced)

Current code uses the accents roughly like this. Adopt it for new screens so meaning stays consistent:

| Key | Role |
|---|---|
| `cyan` | UI chrome and primary structure: panel borders, terrain lines, neutral controls |
| `magenta` | Brand and headline moments: titles, the daily patch name, emphasis |
| `lime` | Positive, active and "go": selected/primary action, success, training progress |
| `amber` | Rewards, currency and time: Shards and Bits, timers, rented and expiring things |
| `danger` | Hazards, crashes and destructive actions only |
| `text` | Body copy |

**Colour is never the only signal.** Any state shown by colour (rented, locked, stale, error) also
gets an icon or a word, so it survives the colour-blind palette.

### 3.4 Biome ground styles and skies

- `src/entities/GroundStyles.js` holds a frozen per-biome table drawn by `TerrainMesh._drawChunk`: contour pattern, grid motif and edge decoration. It is draw-only, uses palette keys only, and places decoration with a deterministic x-hash (never RNG). Decoration alpha stays at or below 0.6 and stays under the edge stroke.
- Arcade bridge chunks keep the original look. Telegraphs (fill, zone tints, edge, markers, gaps, pads) never vary by biome.
- `SKY_PRESETS` in `src/entities/Background.js` sets, per motif, the band alpha, star count and sun style (`striped`, `none`, `moon` or `glow`). The default is the original sky.
- New biome art must follow §3.2.

## 4. Typography

- **Font:** runtime-generated 5×7 bitmap font, no image assets (`src/ui/PixelFont.js`).
  - `bb`: crisp white glyphs, tinted with palette colours.
  - `bbo`: the same glyphs dilated by 1 px, drawn behind `bb` as a dark outline or a coloured glow.
  - Proportional, 1 px letter spacing, `FONT_LINE_H = 9` font px.
- **Integer scales only**, so pixels stay square:

| Scale | Use |
|---|---|
| 1 | Body, labels, hints. **The minimum.** Nothing smaller. |
| 2 | Section headings, rule names, emphasised values |
| 3–4 | Hero moments (big banners, "PRESS START") |

- **Measure, don't guess:** `measureText`, `ellipsize`, `wrapText(str, maxPx, maxLines)`.
- **Limited glyph set:** printable ASCII plus `← → ↑ ↓ ▶ ▲ ▼ ■ ✓`. Check with `hasGlyph(ch)`.
  **No** em dashes, middle dots, ellipsis characters, curly quotes, ×, −, ♪ or emoji in game text. Use
  `-`, `..` (what `ellipsize` does), `x` and ASCII quotes. Pixel icons (lock, shard, tick) live in
  `ViewChrome.js` as glyph patterns.
- `NeonText` (`src/ui/Neon.js`) is the standard text object: crisp text with an outline or glow,
  anchored with `anchor` and `vAnchor`.

### Voice and terminology (release polish, #635)

Player text is ALL CAPS, short, friendly and actionable. No internal jargon, raw error codes or developer vocabulary
outside developer-only screens (Music Lab, stem mixer, score inspector, takeover tools, evidence archive). Enforced by
`tests/src/ui-strings-lint.test.js` (glyph support + a jargon denylist; the dev-only files are listed there).
`NeonText` also runs `normalizeGlyphs` (`PixelFont.js`) so a stray em dash, bullet, curly quote, ellipsis or x-sign
degrades to `-`, `*`, `'`/`"`, `..`, `x` instead of drawing `?`.

- **Hints:** `KEY / PAD ACTION`, items separated by two spaces: `ENTER / A CONFIRM  ESC / B BACK`. Build them with
  `hintRow([...])` (`src/ui/HintGrammar.js`, re-exported by `ViewChrome.js`). Confirm-again prompts are device
  neutral: `PRESS AGAIN TO CONFIRM` (`PRESS_AGAIN`), never "CLICK AGAIN".
- **Errors:** never show a code. Map codes to a sentence (`systems/savestate/suspendText.js`) and log the code to the
  console. Say what happened and what is safe ("ORIGINAL SAVE UNCHANGED").
- **Button labels:** `KEY LABEL` for hotkey chips (`R REPORT`, `G GHOSTS`, `M MONTAGE`, `L LOCAL RANKS`), no pad pairs
  or slashes inside a label.

| Old / internal | Player term | Notes |
|---|---|---|
| PASCAL'S LEDGER (pause title) | PAUSED | |
| LEDGER | LEDGER | Kept only as the leaderboard panel's name on Game Over |
| LEDGER HASH | RUN ID | Game Over report row |
| HASHED BACKUP | BACKUP COPY | The crash-absorbing pickup; internal id stays `hashedBackup` |
| SUSPEND OFF: INVALID RUN TICK etc. | CAN'T SUSPEND ... | One sentence per reason code |
| RESUME / BACKUP REFUSED: code | COULDN'T RESUME / COPY THE SAVE | Code goes to the console |
| RULESET / TAPE VERIFICATION | UPDATE THE GAME AND TRY AGAIN | Attract demo failure |
| SIMULATION UNCHANGED | GAMEPLAY UNCHANGED | |
| TICKS | FRAMES | Ghost guest preview |
| Shards | SHARDS | The currency; always plural, ALL CAPS |
| Bits | BITS | Run pickups; not interchangeable with SHARDS |

## 5. Components (use these, don't re-invent)

| Component | File | Notes |
|---|---|---|
| `Panel` | `Panel.js` | Dark glass, double neon border with falling-alpha "glow", angled title tab, breathing corner brackets. **Geometry contract:** (x, y) is the top-left, body is exactly w×h, title at (8, 4), content starts below y 16, glow paints at most 2 px outside. |
| `Button` | `Button.js` | Pointer and touch. Hit zone is exactly w×h. Hover glow, press flash. Keyboard and gamepad reach the same action through scene hotkeys, and the host calls `flash()` so they see the same feedback. `fitScale: 2` picks the largest integer label scale that fits (re-chosen on `setLabel` / `resize`). |
| `MenuList` | `MenuList.js` | Keyboard, gamepad, mouse and touch. Item kinds: `action`, `choice`, `slider`, `static`. Per item: `sub`, `color`, `disabled`, `badge`, `tint`, `heading`, `alpha` (static), `scale` / `valueScale`. Animated gliding cursor. `visibleRows` makes a one-column list longer than that a scrolling window (phones): it follows the selection, scrolls by drag or wheel, shows a 3 px scroll bar, and a tap selects on release so a drag never buys or toggles. `valueScale` draws value / sub text at that scale. Pure geometry in `MenuGeometry.js` (`menuWindowTop`, `menuScrollbar`, `fitMenuRow`). |
| `MenuInput` | `MenuInput.js` | Normalises all devices to `up/down/left/right/confirm/cancel/alt/...`, dedupes within 60 ms, supports raw text entry and opt-in `retry`. |
| `View` | `View.js` | Base modal: centred panel plus BACK. Opens with a CRT zip, closes with a ghost frame. Host owns the dim layer. `compactBack: true` opts a view into the phone footer (`viewFrame`): on the compact touch profile the panel grows 16 px, BACK is 96x32 at scale 2, `compactFooter()` gives footer buttons the same 32 px row, and keycap hints are dropped. |
| `ViewChrome` | `ViewChrome.js` | Keycap hint rows, section headers, rules, glow progress bars, focus rings, state chips, staggered reveal, pixel glyphs. |
| `Scanlines` | `Scanlines.js` | Scanline and vignette overlay, CRT roll (menus only), one-time power-on intro. |
| `Backdrop` / `MenuArt` | `Backdrop.js`, `MenuArt.js` | Sun, layered mountains, logo, rider. Tinted art with procedural fallbacks. |
| `DomTextBox` | `DomTextBox.js` | Real text input when typing is needed (keeps typed keys away from the input router). |

### 5.1 In-run trick HUD (stamp, AT RISK pot, rotation counter, flow hot-bar)

Goal: mid-air the player always sees what is at stake, and every landing gets a punchy verdict. Source: `src/scenes/UIScene.js`;
pure logic (words, sizes, pulse, timelines) in `src/ui/TrickHud.js`; rectangles in `src/ui/HudLayout.js` (`RIGHT_COLUMN`, `TRICK_SLOT`).
All of it is presentation: it reads event payloads (and, read-only, the tracker's rotation accumulators) and never writes to the sim.

| Component | What it shows | Spec |
|---|---|---|
| **Rotation counter** | Live count of the current spin while airborne: `BACK 1.5`, `FRONT 0.5`, `SPIN 2.0`, `CORK 1.0`. Hidden below a quarter turn, hidden on landing. | Scale 2, centre, glow, `TRICK_SLOT.air` (y 44, centre stack). Cyan, amber once a full turn is credited, lime plus a tick (`✓`) while inside the 20 degree "stop here" window of a whole turn. Decimals, not fractions (no `½` glyph). Falls back to completed turns from `EVT.TRICK` when the tracker is not readable. |
| **Landing stamp** | `PERFECT!` (lime), `CLEAN` (cyan, grade good), `SLOPPY` (amber). Under it, when tricks banked: the chain (`BACKFLIP ▶ HELI ▶ CORKSCREW`, from `comboName` with ` + ` swapped for the `▶` glyph) and `+N` (`xM` when the combo multiplier is above 1). A crash gets no stamp; the crash banner owns it. | Centre, `TRICK_SLOT.stamp` (y 44), stacked by `stackY` under BOOST and above the trick popups, so it never covers the sled (which sits in the left third) or the fixed rows. Title scale is an integer 2 to 4 on a log scale of banked points (under 200 small, 2000 and up big; a perfect is never under 3). Chain scale 2 (title 3+) or 1. Every line is at most `POPUP_MAX_W` (440 px), ellipsized if longer. Motion: scale-pop from 0.55 to 1.18 to 1 over 350 ms, detail lines land at about 90 ms, hold to 600 ms, fade out by 900 ms. Reduce motion: no pop, 500 ms hold, gone by 750 ms. |
| **AT RISK pot** | `AT RISK +N`: pending points x combo multiplier x flow, i.e. what a clean landing would bank. | Top-right, frame `RIGHT_COLUMN.pot` (y 41, 20 px high, right edge 472). Label scale 1, number scale 2. The word `AT RISK` carries the meaning, colour is amber (magenta from about 1,000 points). Intensity is log scale 0 at 100 points to 1 at 10,000: pulse rate 1.1 to 4.3 Hz, deeper alpha swing, 1 px frame becoming 2 px at intensity 0.6, glow rings from 0.35 and 0.7. Hidden when nothing is pending, so it disappears on landing. Reduce motion: steady frame, no pulse. |
| **LINE pot row** (hook) | `LINE +N xM` with a bank-timer ring (radius 4, drains clockwise, danger colour under 25%). | `RIGHT_COLUMN.line` (y 90), scale 1. Drawn only when a HUD payload carries `linePot` (and optionally `lineMul`, `lineBankFrac`). The row never moves the rows above it. |
| **OVERCLOCK pips** (hook) | The word `OVERCLOCK` and three 6 px pips, filled up to the tier. | `RIGHT_COLUMN.overclock` (y 103). Drawn only when `overclockTier` is 1 to 3; undefined or 0 hides it. |
| **Flow hot-bar** | `FLOW x2.00` and a 64 x 5 px framed, quarter-notched gauge draining with the flow timeout. | Top-right, text at y 66, bar at y 78. Colour steps at 1.5 / 2 / 2.5 (cyan, lime, amber, magenta). Glow rings (1 px, pulsing) appear at x2, x2.5 and x3. A gain flashes the bar white for 260 ms. Under 25% timeout the bar blinks danger. FLOW LOST: the bar cracks along a fixed zig-zag, halves slump apart, flickers out over 650 ms in danger colour, next to the existing `FLOW LOST` text. Reduce motion: steady glow, no blink, the crack holds then drops. |

Rules for this group:

- Optional sim fields (`linePot`, `lineMul`, `lineBankFrac`, `overclockTier`) are read from any HUD payload (`COMBO_CHANGED`, `SCORE_CHANGED`, `HUD_SPEED_EVENT`, `LANDING`) by `mergeExtras`. Absent keeps the last value, `null` clears. The HUD never invents them and never derives a line total itself.
- The right column rows are fixed (a stable column reads faster mid-trick) and listed in `_fixedRects`, so the centre stack routes around them. It is disjoint from the touch thumb pads, which float in the lower half of the screen; the tests assert the column ends above y 135.
- Respects the existing settings: `reduceMotion` (via `isReducedMotion`) and the palette (colour-blind palette keys; the verdicts are words, never colour alone). There is no HUD scale, minimal-HUD or high-contrast setting in the code today, so none is read.
- Glyph check: only `▶` and `✓` are used beyond ASCII (both pass `hasGlyph`). `½`, `▸`, `×` and `·` do not exist in the pixel font.

### 5.2 Run minimap and boosts chips (v2.35.0)

Source: `src/ui/RunMinimap.js` (pure helpers plus the painter), rectangles in `src/ui/HudLayout.js` (`BOTTOM_LEFT_BANDS`, `BOOSTS_ROW`).
Presentation only: both read run state and never write to the sim.

| Component | What it shows | Spec |
|---|---|---|
| **Run minimap** | The real terrain from 160 px behind to 800-1400 px ahead (`minimapAheadPx`, about 2.5 screens). On it: gaps (line cut, danger ticks), launch lips (lime `^`), crash hazards (danger triangle 9 x 7), brace hazards (amber 4 px square), air hazards (diamond at their height), Kodiak bears (amber dot, danger while lunging), the BSOD wall once it is inside the chart (danger block from the left), and the rider (white dot). Airborne: a faint trail of the jump so far, a dotted ballistic arc to the forecast touchdown and an `x` there, lime, or danger when the touchdown is on a crash hazard or in a gap. Hit, shattered and ward-muted hazards are left off. | Bottom-left, `BOTTOM_LEFT_BANDS.minimap` 152 x 68 at (8, 194), alone in that corner. Header row y+3, scale 1: `BSOD 412M` left (cyan; amber inside the wall's 3,400 px danger range; danger with `!! ` under 1,200 px, blinking), `AIR 3.5M` right (lime) while airborne. BSOD gauge y+12, 2 px: fills from the left as the wall closes (empty at 6,000 px, full at contact), a 1 px rider tick at its right end. Chart y+17 to y+h-4. The frame takes the gauge colour once the wall is near. Redrawn at 25 Hz. The vertical range grows at once to fit the rider and the arc and eases back (`minimapRange`). Reduce motion: no blinking. Touch buttons slide it just right of them when it stays near the left edge (a phone thumb pad), else lift it above them (`bottomLeftStack`); the rider, banners and the song billboard only dim it (alpha 0.28). |
| **Boosts chips** | One chip per active power-up / Glitch Mod: a 20 px framed icon, a 3 px drain bar under it for timed boosts, and a scale-1 label right of it (`12.5S`, `x2`, or the mod name). | Top-left, `BOOSTS_ROW` from (8, 53), under the score / distance / speed rows, or 3 px under the shard row when it shows. Chip width is measured from its label (`boostChipWidth`; timers reserve `00.0S` so the row does not shuffle); chips flow left to right 8 px apart and wrap at 168 px (`boostsLayout`). The touch overlay never uses the top corners. They never move a banner: the rider, a centre banner or the strip crossing them dims them to alpha 0.35. |

## 6. Layout

- **Every rectangle comes from a layout module** (`MissionsLayout`, `ProfileLayout`, `ShopLayout`,
  `HudLayout`, `HowToPlayLayout`, `AchievementsLayout`, ...), never from numbers scattered in a scene.
- **Bands are asserted pairwise-disjoint in tests** (for example `tests/src/missionslayout.test.js`).
  A new screen gets its own layout module and overlap tests in the same PR.
- **Row counts are computed, not assumed:** `titleMenuGeometry` (`src/ui/TitleLayout.js`) derives the Title menu from its row
  count and reports `fits`; the scene warns if it does not. Tests cover the worst case (save present, Lab unlocked).
- **Spec at 1x before code.** Every new or redesigned screen gets a native 480x270 layout spec first:
  exact rectangles, text scale per string, maximum character counts and truncation rules, and the
  pixel size of every non-text graphic (sprite, primitive or glyph).
- **Title hierarchy (final, #494; spec `docs/ui/issue-494-title-hierarchy-final.md`, geometry `TitleLayout.js` + `TitleMoreLayout.js`).**
  One primary action, nothing competing:
  - Under the logo: a tagline (y 96) and ONE status line (y 108): `LV n TITLE  BEST m M`. Tapping it opens the profile.
  - Menu panel x 8-216 from y 170, 2x labels at a 16 px pitch: START RUN (lime, primary), DAILY RUN, AI LAB (only after the
    first manual run and only when the Lab scene exists; a lime `NEW` tag until first opened), SHOP, MORE. Four rows by
    default, five at most (`MAX_MENU_ROWS`); a sixth does not fit, so a new row must replace one or go under MORE.
  - RESUME SAVE sits directly above START RUN (y 152-168). An incompatible old save uses the same spot for BACKUP SAVE and
    CLEAR OLD SAVE side by side. Hotkeys R, B, D are unchanged.
  - The TODAY card (x 316-472, y 120-250) is the one place the daily challenge is shown: rule, goal, NEXT PATCH countdown,
    streak or today's best, and three mission pips plus the first open mission (tap or X to reroll). Tapping the card above
    the missions opens Daily; DAILY RUN is the only launch row.
  - MORE (`TitleMoreView`, its own layout module) holds ENTER SEED / GHOST LINK, LEADERBOARD, PROFILE, POSTCARD (O),
    HOW TO PLAY (H), SETTINGS and BAD PHYSICS (the public Museum of Bad Physics, M, opens in a new tab). Sub-screens opened
    from MORE return to MORE on back, with the cursor on the row they were opened from (opening MORE from the Title menu
    starts on the first row). Every item works by keyboard, pad, mouse and touch; every old hotkey still works.
  - The Title control-hint row hides while any view is open (it read faintly through the dim under the view's own controls).
  - The centre column x 216-316, y 118-258 stays empty so the sun, ranges and rider read. PRESS START and PLAY DEMO exist
    only in true idle attract mode (y 118-148). Logo y 2-94, jukebox top-right, control hint y 258-266 are unchanged.
  - `MissionsLayout`'s older `TITLE_BANDS`/`TITLE_CARD`/`titleMenuLayout` remain only for the logo, jukebox and hint bands
    and legacy tests; the Title no longer reads the rest.

## 7. Motion

- All shared transitions live in `Motion.js` (easing, open/close, scene transitions).
- **Reduce motion:** setting `reduceMotion` = `auto | on | off`. `auto` follows
  `prefers-reduced-motion: reduce`, re-read live. When reduced, every transition collapses to a
  `REDUCED_MS` (120 ms) fade, and callers **skip shake, glitch, warp and parallax**.
- Helpers degrade gracefully (jump to the end state) when tweens are missing, so a transition can
  never strand a view half-open.
- Use `motionMs(ms, reduced)` instead of hard-coding durations.

## 8. Input

- **Four input methods for every screen:** keyboard, gamepad, mouse, touch. Pointer goes through
  `Button` and `MenuList`. Keyboard and gamepad go through `MenuInput` actions and scene hotkeys.
- Every pointer action has a keyboard and gamepad route, and the reverse.
- The control-hint row tells players the keys (`↑↓ SELECT  ENTER / A CONFIRM ...`).

## 9. Accessibility and screen sizes

Built in today: colour-blind palette, reduce motion (including the OS setting), the `danger`
invariant, and the four input methods. Phone landscape (compact Title, MORE, Game Over, Settings, the jukebox, and the
phone footer on the Game Over tools, Profile, Shop, Titles and Achievements) and the portrait rotate screen are built (#496,
spec `docs/ui/issue-496-phone-touch.md`, selection `src/ui/TouchProfile.js`). On phones the Settings rows, every Shop page,
Titles and the Profile signatures (their own SIGNATURES screen) are scrolling lists of 32 px rows, at scale 2 wherever the
row's words fit (`fitMenuRow` steps down to scale 1 rather than overlap). Achievements is one scrolling list on phones (no
key-only pager) and the course-archive search box sits at the top, clear of the on-screen keyboard, with 32 px targets.
Every other Title sub-screen (Seed, Ghost Link, Leaderboard, Postcard, How To Play, Mission reroll, Daily and its Draft
editor and board, Past Attempts, Manage Music, Music Library), Pause (jukebox strip) and the Game Over replay report
use the phone footer or 32 px rows too; `tools/qa/phone-tap-audit.mjs` opens each in the real game at 667x375 touch and
fails on any interactive object under 32x32. Phones show touch hints, never keycaps.
Decided in the Nov 27 design review (6A):

- **Reference devices:** phone landscape (about 667×375 CSS px) and a Kompanio Chromebook
  (1366×768). Every screen must read on both.
- **Minimum text:** scale 1 is the floor. No information is drawn smaller.
- **Touch targets:** at least about 44 CSS px on the phone reference, which is about **32 native px**
  per touch action at that scale. Enlarging hit zones around tightly packed rows only makes them
  overlap, so touch devices get a **separate compact layout** (fewer, larger actions; secondary views),
  not a padded desktop layout. Trigger it by input and device (coarse pointer, small viewport), never by
  canvas size.
- **Decision-critical text on phones uses scale 2.** Scale 1 is for supplementary information.
- **Portrait:** an on-brand "rotate your device" screen, not a squashed game.
- **Never colour alone** (see §3.3).

## 10. Evolution Lab and Autopilot vocabulary (design review 4A)

The Lab speaks the cabinet's language, **not** a machine-learning dashboard:

| Concept | How it's drawn |
|---|---|
| Generations | Neon **ghost trails** of recent champions down the slope |
| Fitness | An arcade **score bar** with high-score ticks and a `NEW BEST` flash |
| Sim-Slots | A row of **mini cabinets**, each with a tiny rider. Rented = amber with a timer. Locked = static. |
| Lineage | A **family tree** of pixel-portrait cards with names (Gen 1 "faceplant" ... champion) |
| Charts, sliders, hyperparameters | Behind an **ADVANCED** panel, never the main view |

Layout and flow rules (design review plus outside-voice round):

- **Spectacle first.** The live training view takes most of the Lab screen (roughly 60-70%). Rider
  identity and score share one compact overlay. Lineage lives on the rider detail screen. Slot
  management is its own secondary screen. Limit ghost trails: one prominent rider plus a few fading
  trails.
- **One contextual main action** that reflects state (for example "PUT RIDER TO WORK (+0.17 KM)" when
  the trainee beats the working rider, "PAUSED - RESUME" when stopped), plus MAKE A REEL.
- **Timers stay quiet.** The 12-hour unattended-training limit is a safety pause: no countdown in the
  main view; it appears only when it triggers ("cabinet cooling down - resume"). Rented-slot timers
  live on the slot screen, which also states that slots are paid with Bits earned in play. The
  mechanics (12-hour limit, Bits-paid rentals and boosts) are unchanged.
- **Show provenance only when it is measured.** Never display a split like "NEAT 82% / tapes 18%"
  unless the trainer emits that number; otherwise show honest counts ("212 GENS, 4 OF YOUR TAPES").
- **The guided first run must be reliable and honest:** a tested intro course and starting population,
  a bounded time budget, celebration of whatever real milestone happens (lasting longer, clearing the
  first gap, landing), real progress kept if no milestone arrives, and never a faked result. Say "YOU
  TAUGHT THAT" only when the player's tape actually contributed; otherwise celebrate evolution.
- **The claim moment is a celebration, not a sale:** optional name, look, PUT RIDER TO WORK, MAKE A
  REEL. No unlock pitch on this screen or anywhere in the guided run.
- **Naming works on every input.** Keyboard and touch use a real text input (`DomTextBox`); gamepad gets
  an on-screen keyboard or a "random name" option, and accepting the default name is always allowed.
- **"Teach it" on Game Over appears only when it matters:** after the first manual run, then only when
  the run beat the rider or did something the rider cannot do yet.
- **The return report is one short recap** with a visual before/after, Bits credited automatically
  (the button acknowledges, it doesn't collect), and one CONTINUE. Report only what really ran:
  training happens only while the game is open, offline Autopilot earnings are modeled from real runs,
  and the two are never blurred together.

Beginner-facing vocabulary (technical terms stay available in Advanced):

| Internal term | Player-facing |
|---|---|
| Sim-Slot | Training Slot |
| Governor | Training Speed (in settings) |
| Fitness | Performance / Best Run |
| Champion | Best Rider |
| Deploy to Autopilot | Put Rider to Work |
| Advanced parameters | Advanced Training |
| Rented 9H | 9H REMAINING |

Mockups on the design canvas (approved as mockups, not final art; drawn before the outside-voice round,
so where they disagree with the rules above, the rules win): Lab main, guided run and claim, return
report, crash and Game Over, revised title.

### Required states for new Lab and Autopilot screens

Loading, empty, error, success and partial are all designed. Highlights:

- **Empty never means blank.** The first Lab visit is the guided run.
- **Errors are loud and recoverable:** a crashed worker resumes from its checkpoint with a toast,
  and a failed brain save shows a red panel with retry and the reason.
- **Partial states are honest:** "training at 40% to keep your game smooth", a "re-evaluate" badge
  after a physics revision, offline earnings "at baseline until 20 real runs".

## 11. Monetization UI rules (CEO and design review decisions)

- **Free web:** sled and Autopilot, supported by **opt-in rewarded ads only**. Premium (Steam, unlock,
  honor button, schools): no ads, full Lab, offline Autopilot earnings, and **double Shards by
  default**, so paying never means slower progress than watching ads.
- **Where the Lab runs:** the Steam app (Electron) and Chromium browsers (Chrome, Edge, ChromeOS).
  Firefox and Safari show a calm "THE LAB NEEDS CHROME OR THE STEAM APP" with no sales pitch;
  sledding and Autopilot work everywhere. The free guided Lab run is offered on Chromium only.
- **Ads are never mid-run, never stacked, never a nag, never a pop-up, and never delay RETRY.**
- **Crash rewind:** a pickup arms it. Premium rewinds work immediately. A free player who wants the
  rewind watches an ad; RETRY stays available the whole time and declining costs nothing. If the ad
  fails to load, the rewind is granted anyway. Explain the rewind when it is collected, not first at
  the crash.
- **Double Shards** is offered only when an ad is actually ready; with no ad, the offer is not shown.
- **Ads may help a player's result** (a rewind counts in ranked play). This is a deliberate decision:
  anyone can watch an ad, and the game never penalizes a failed ad load.
- **The Steam pitch** appears only after a real ceiling, at most weekly, in one place, and **always
  next to the honor button** ("Can't afford it? Unlock free"). Never in the first session, the guided
  run, the claim moment, rides or Game Over.
- **Privacy UI (once ads exist):** a neutral birth-year screen (no hint of the "right" answer), with
  the child-treatment ad setup for under-13s and a certified consent banner for EU/UK visitors.

## 12. New-screen checklist

- [ ] A 1x layout spec exists (rectangles, text scales, max characters, graphic sizes).
- [ ] Native 480×270 layout in a layout module, with overlap tests.
- [ ] Colours from palette keys through `Theme.bind`. Correct under the colour-blind palette and
      every equipped theme. `danger` only for danger.
- [ ] Text at integer scales, scale 1 minimum, only glyphs that pass `hasGlyph`.
- [ ] Built from `Panel`, `Button`, `MenuList`, `View` and `ViewChrome` where they fit.
- [ ] Keyboard, gamepad, mouse and touch all work. Control hint updated.
- [ ] Reduce motion respected (`motionMs`, no shake, glitch, warp or parallax when reduced).
- [ ] Loading, empty, error, success and partial states designed.
- [ ] Readable on the phone-landscape and Chromebook references. Touch hit zones big enough.
- [ ] State never shown by colour alone.
- [ ] Automated checks pass: only glyphs that pass `hasGlyph`, integer text scales only, no
      overlapping tap zones on the desktop or compact touch layout. (Checks to be added; see §13.)

## 13. Known gaps and tensions

- **The title's centre column.** `MissionsLayout` says the centre column (x 216–316) stays free so the
  sun, mountains, rider and vanishing point read. But it now holds up to five chips: `BACKUP SAVE`
  (y 168), `R RESUME SAVE` (y 186), `M MUSEUM` (y 204), the postcard chip (y 222), and `HOW TO PLAY` (y 240).
  Design review decision 1A (title hierarchy cleanup) resolves this, for example by folding the save
  chips into the TODAY card and the rest into a MORE row.
- **Title hierarchy (1A):** decided, not built. One primary action, one TODAY card, PRESS START only
  in true attract mode, and the `ENTER SEED` / sub-label overlap fixed.
- **Game Over:** reviewed and rebuilt in #495 (see "Game Over hierarchy" below). The in-run trick HUD has a spec (section 5.1) but has not had a design review.
- **Not yet designed:** the Autopilot screen, the age screen and the honor-button panel.
- **Lab engine vs. Lab UI:** the Lab's engine side is landing (real Web Worker bootstrap #134, local
  checkpoint storage #451, play-aware admission governor #453), but none of the Lab screens in §10
  exist yet. Build them to §10 and §12.
- **Accent roles (§3.3)** are a proposed convention, not enforced in code. Both outside reviewers asked
  for enforcement through shared components.
- **Automated UI checks** (glyph set, integer scales, overlapping tap zones) are decided but not built.
- **Autopilot needs a real design** centered on watching and managing riders (live race, recent
  accomplishments, racing against them), not just collecting Bits.

## Pulp camera (P1 #155)

Settings > **PULP** offers **99% LESS**, **ORIGINAL** (default), and **100% PULP**.
The Original camera keeps its old presentation path, plus ground framing (v2.34.3): while airborne it raises the rider
toward screen y 56 and caps the zoom (down to 0.40) so the landing ground stays at or above screen y 206, then eases
back after touchdown (`GROUND_FRAME` in `src/systems/CameraZoom.js`).
99% Less is a steady, readable rider-centred 1x view without shake, zoom
kicks, sway, or roll. Reduce Motion (including an OS request under AUTO)
forces 99% Less and shows **LOCKED: LESS**, while preserving the user's saved
Pulp choice to restore when reduced motion is disabled.

100% Pulp uses a deterministic 2D drone-camera *intent*: signed focus,
look-ahead, zoom, and small roll, based only on the authoritative run seed,
simulation tick and sled/hazard/BSOD snapshots. It never reads rendered view
bounds into simulation decisions, never advances simulation RNG, and never
changes ground-hazard warn/hop cues. The same intent can be projected by a
future 3D renderer, but this phase does **not** install a 3D engine. Camera
bounds and look-ahead have conservative playability floors; subtitles, HUD,
menu and pause panels retain their native 480x270 screen-space alignment.

## Run Glitch Mod draft (`ModDraftScene`, Marvin, 2026-12-02)

A pick-1-of-3 overlay between the menus and the run: Title START RUN / seed runs, Game Over RETRY and NEW SEED. Shown only when
UPGRADE MODE is on and the run is not the official Daily, Daily Draft, BSOD Gym, a replay / ghost / takeover / guest practice
(`GlitchMods.glitchDraftEligible`, `ModDraftLayout.startRunOrDraft`); otherwise the menu goes straight to the run, no overlay.

- **Layout (480x270, `ui/ModDraftLayout.js`).** Title `PICK A GLITCH` (magenta, scale 2), one note line, three 146 x 112 cards side by side
  (8 px gap, top y 52), a 132 x 32 NO MOD button under them (y 180, label scale 2), a keycap legend at y 238. Card = colour bar (the mod's palette key), number
  badge (scale 2), name (scale 2, wrapped to at most 2 lines), description (scale 1, at most 3 lines), `SPACE` on the highlighted card.
  Highlight = card lifted 6 px with a glow ring and a full-alpha frame; the others sit at 62% alpha. Reduced motion: no lift animation or pulse.
- **Input.** `1 2 3`; left / right + Space / Enter; pad d-pad / stick + A; tap or click a card (the whole card is the hit area, 146 x 118);
  Esc / pad B / the NO MOD button = stock sled. A 3 s ring (top right) picks the highlighted card; moving the highlight keeps at least 1.5 s on it.
  Input is ignored for the first 140 ms so the retry keypress cannot pick a card.
- **Retry loop.** The cards are a pure function of the seed (`draftCards(seed)`, never a sim RNG stream), so a retry offers the same three and the
  card picked last time for that seed is pre-highlighted: Game Over Space -> Space -> ride.
- **In the run / on Game Over.** The active mod is a HUD chip in the top-left boosts chips (icon + its name, no timer; `UIScene._showGlitchMod`) and a
  `GLITCH MOD` row in the Game Over run report. A modded run is OPEN-board only (`Ranking`), hashed by ledger v3 (`record.glitchMod`).
- Colours are palette keys only (never `danger`); text is ASCII upper case from the pixel font.

## Boards, SHOP and the Game Over nudge (Marvin, 2026-12-02)

- **Two leaderboards, OPEN and PURE.** OPEN = every ordinary run (permanent upgrades, boosts, later Glitch Mods);
  PURE = stock sled only. A pure run is on both. Tab switch in the Title LEADERBOARD view (the tab button names the
  board it switches TO, a note line names the board on screen; left = OPEN, right = PURE, N / pad X toggles) and on
  Game Over (button in the LEDGER title band; left / right keys). Ranking.js decides; views never test `modded`.
- **UPGRADE MODE is ON by default** and still lives in PROFILE -> SHARD SHOP -> PERMANENT UPGRADES. A bought rank is
  felt on the next run; the run is then OPEN-only. The official Daily stays pure.
- **One contextual shop offer on Game Over (single slot).** The reserved offer slot (`GameOverLayout.OFFER`, the strip
  between RETRY and the XP band) carries either the autoprompt popup (which hides the slot), or the SHOP hint, or the
  upgrade nudge (`NEXT: <TRACK> R<n> - <cost> SHARDS`, or `<n> SHARDS TO <TRACK> R<n>` within 50%), never two, and
  always with its key (`B / LB SHOP`). The nudge replaces the SHOP hint, is hidden during initials entry and while the
  shop is open, and is never modal: Space / Enter / A retry is unchanged. The control-hint line is not compacted.

## Game Over hierarchy (#495, owner decisions 2026-11-27, built in the release polish pass)

Reading order: WHAT HAPPENED (CRASHED + the crash-cause line), HOW YOU DID (score + 5 key stats), WHAT TO DO (RETRY). The
1x spec with every rectangle is `docs/ui/issue-495-gameover-hierarchy.md`; `src/ui/GameOverLayout.js` owns the numbers and
`tests/src/gameover-layout.test.js` asserts them pairwise disjoint in every state.

- **RETRY is the dominant action.** 232 x 28, scale-2 label, the bright primary face; NEW SEED and TITLE are 106 px, scale 1.
  Space / Enter / pad A / tap retry from EVERY state: initials entry (Space saves, then retries; the button reads
  SAVE + RETRY), the offer slot, the DETAILS tab, every modal and the open shop (pad RB / Space). Nothing waits on an animation.
- **The crash cause is promoted.** Directly under the headline at scale 2 ("ERASED BY THE BSOD AT 63 M"). Only a cause too
  long for 452 px drops to scale 1. The headline is scale 3; the daily rule / event line is one quiet line under the cause.
- **One control-hint line.** `SPACE / ENTER / A / TAP RETRY  N / X NEW SEED  ESC TITLE` at the bottom (the entry has its own
  version). No per-button key hints, no corner hints. Secondary tools carry their key in their own label.
- **RUN REPORT has two tabs.** SUMMARY (default): the score, the seed-best line and 5 key stats (DISTANCE, TRICKS, BEST COMBO,
  SHARDS or BEST AIR, RUN TIME; GLITCH MOD takes a slot when a mod was ridden). DETAILS (button in the title band, Up / Down):
  the full stat list, RUN ID, SHARE SEED + COPY, and R REPORT (local evidence export). RUN ID and the share seed never sit on
  the default view. Every hotkey works from either tab.
- **MORE strip.** Postcard, montage, ghosts, local ranks, crash coach and takeover are ONE row of "KEY NAME" buttons (H, M, G, L,
  C, T) between the panels and RETRY. A button exists only when its tool does. The strip hides while typing initials, where those
  keys are letters.
- **One contextual offer slot.** Exactly one offer ever shows (see the shop-offer rule above); a future Teach-it or double-Shards
  offer takes the same slot and the same precedence rules, never a second one. NEXT UNLOCK ("73 XP TO LVL 2: CYAN TRAIL") is
  progression, not an offer: it lives in the XP / Sync band, right aligned.
- **XP / Sync band.** One text row (+XP, SYNC LEVEL, rewards or next unlock) and a full-width 2 px bar; nothing else shares it.
- **Missions are ALL CAPS and consistent.** Title left (never ellipsized: the widest real title is 138 px, the cell is 138), one
  right cell that is the progress bar while active and the payout ("+60 XP +4") once complete.
- **LEDGER shows five rows**, the top of the board or, for a run that ranks lower, the window around it with its true ranks.
  The full top 10 stays on the Title LEADERBOARD view and in L LOCAL RANKS.
- **Jukebox mini player stays top right.** A title wider than the strip scrolls like a cabinet ticker: it holds on the start,
  scrolls one character at a time until the tail is in view, holds on the tail, then snaps back (never a wrap-around seam;
  static ".." under reduced motion). The mode prefix is counted so nothing runs past the edge.
- **Phone jukebox (Title and Game Over).** The strip is one 32 px tap target (song name plus a `▼`); it opens a JUKEBOX panel
  with NOW / NEXT and four 52x32 keys (`<<`, play / pause, `>>`, BACK) at scale 2 (`JukeboxLayout.js`). On Game Over the strip
  sits at y 3 so it ends above the compact cause line.
- **Backdrop-ready.** Both panels are dark-glass `Panel`s (fill alpha .9, nothing opaque behind them), so a full-screen crash
  snapshot behind the screen shows around them.
- **Never:** two offers, a hint repeated in three places, stats and identifiers (RUN ID, seed) competing with the score.

## Settings, Pause and the safety net (release polish #635, 2026-12-03)

- **Settings** (`src/ui/SettingsView.js`, geometry `SettingsLayout.js`) is tabbed: GAME, VIDEO, AUDIO, CONTROLS,
  ACCESSIBILITY, DATA (Q / E switch tabs). Every row has a one-line description. New rows: FULLSCREEN,
  SCALING (FIT WINDOW / PIXEL-PERFECT), SHAKE INTENSITY (0-100% in 25% steps; replaces the on/off toggle, old saves map
  `screenShake:false` to 0), PAUSE WHEN UNFOCUSED, KEYBOARD REMAP (key -> pad-button layer only, `KeyBindings.js`, with
  conflict detection and per-action reset), ABOUT / CREDITS, PRIVACY, ANALYTICS (ON / OFF; ANALYTICS ID row shows the
  anonymous id while on), EXPORT SAVE, IMPORT SAVE (file
  picker, confirm dialog with level / bank / runs, backup first, then reload), RESET SETTINGS (keeps progress) and
  DELETE ALL DATA (offers EXPORT FIRST, then a hold-to-delete button; erases only the game's own exact keys and
  databases, never another game's on a shared origin). WIND and SLED WIND are one slider. Developer tools
  (MUSIC LAB, KODIAK PACKS, MUSEUM tools) sit in a hidden DEVELOPER tab (tap the version 7 times, or `?dev=1`).
- **Destructive actions are confirmed** with `SettingsDialog`, focus on the safe choice, Esc / pad B cancels. Pause RESTART
  and QUIT TO TITLE ask first; on an Official Daily the copy is stronger (`GIVE UP DAILY ATTEMPT?`, danger colour).
- **Auto-pause** (`src/systems/AutoPause.js`): a live, player-controlled run opens the normal Pause when the tab is hidden or
  the window blurs (setting PAUSE WHEN UNFOCUSED, default on), when the pad that was last used disconnects, or when a phone
  rotates to portrait (always). It is the same presentation pause as Esc; it never changes a tick.
- **Transitions:** menu-to-menu exits and the end-of-run hand-off use `sceneTransition` (`Motion.js`), never a hard cut.
  The run hand-off wipe is 220 ms and drawn by the HUD scene, so crash-to-Game-Over stays inside its budget. Retry,
  abort/error exits and boot keep hard cuts on purpose (speed and safety).
- **Safety net** (`src/platform/crashGuard.js`, `webglSupport.js`): an uncaught error shows an on-brand crash screen with a
  copyable report, version and RELOAD, never a blank canvas; no WebGL shows a styled explanation; a profile that cannot be
  read is quarantined under a backup key instead of overwritten, and the player is told; memory-only storage shows a
  persistent `PROGRESS NOT SAVED` chip (`StorageNotice.js`); a save from a NEWER build is kept aside untouched, the store
  goes read-only and the chip reads `SAVE FROM A NEWER VERSION - PROGRESS NOT SAVED`. Analytics has no Title card; it is
  described on the PRIVACY page and switched in Settings > DATA. Boot shows an inline palette splash and a
  Preload progress bar.
- **About** (`AboutView.js`): credits (game, music by Maxi), stable version, `ALL RIGHTS RESERVED.` (no LICENSE file yet; the
  owner decides), and the privacy note. The version is always shown in a corner of Settings and About.

## Screen effects (cosmetic pass #636, 2026-12-03)

- **One switchboard.** Every decorative effect reads `src/systems/EffectsLevel.js`, never the raw settings:
  - `effects`: `auto` (default), `full`, `reduced` or `off`. `auto` is `full` with a GPU and `reduced` on a software renderer (`setSoftwareRenderer` at boot from the WebGL renderer string).
  - `flashes`: `on` or `reduced`.
  - Reduce Motion caps `full` at `reduced`, and `off` is always flat.
  - Scale amplitudes, counts and alpha by `effectsScale` (1, 0.5 or 0).
  - Gate jitter, tears and strobing on `effectsFull`.
  - Gate inversion, white strobes and anything above 3 Hz on `allowHardFlash`.
  - Multiply full-screen flash alpha by `flashAlphaMul`.
- **One CRT tube.** The shared post pipeline (`GlitchPipeline`, `glitch.frag`) owns curvature, scanlines and the phosphor mask on Title, Run and Game Over. Never add a second scanline overlay on a scene that has the tube (`hasTube`).
- **Threat reads in steps, not smears.** The RGB split stays on whole texels (at most 2), and vignette pulses are stepped. Text over the threat layer must stay readable at full threat.
- **Presentation only.** Visual randomness comes from forked visual RNG streams, never `Math.random` or the run stream. New draw modules go in PRESENTATION_FILES and NON_CAUSAL_MODULES. A cosmetic change never moves the rulesetId.
- **Performance budget.** New effects stay within +10% frame time of the previous release on a real GPU, and AUTO keeps a software renderer within it too (REDUCED). Measure with `tools/qa/frame-probe.mjs` on a quiet machine (`--ab` interleaves variants so load drift cancels). Results for this pass are in `docs/evidence/cosmetic-636/frame-probe*.json`.

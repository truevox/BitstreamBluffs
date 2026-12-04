# Issue #496: phone and touch (compact layouts, rotate screen)

Reference device: phone landscape, about 667x375 CSS px, so 1 native px (of the 480x270 canvas) is 1.39 CSS px.
Rule (DESIGN.md section 9): every tappable rect is at least **32 native px wide and tall** (about 44 CSS px); decision
text (primary buttons) is scale 2; nothing is hover-only. Selection: `useCompactLayout(scene)` in `src/ui/TouchProfile.js`
= touch input (coarse pointer, or TOUCH BUTTONS = ON, never OFF) AND the short viewport side is at most 540 CSS px.
Desktop, tablets and Chromebooks keep the default geometry byte-for-byte (`tests/src/touch-compact-layout.test.js`
compares it with `tests/src/fixtures/desktop-layout-baseline.json`, dumped by `tools/dump-layout-baseline.mjs`).

## Title (`TitleLayout.compactTitleLayout`)
- Menu: TWO columns of 32 px cells, column-major, scale 2, bottom-anchored (panel x 8, w 264, ends y 254):
  `START RUN / DAILY RUN [/ AI LAB] | SHOP / MORE`.
- Save chips (RESUME, or BACKUP + CLEAR) are 32 px tall directly above the menu.
- The status line under the logo is text only (PROFILE is one tap away under MORE). PLAY DEMO is 140x32 at scale 2.
- TODAY card unchanged (its daily and missions zones already exceed 32 px).
- MORE (`TitleMoreLayout.moreLayout(n, {compact:true})`): two columns of 32 px rows in a 440 px panel, BACK 96x32 at
  scale 2; sub-labels are fitted to the column (`fitMoreSub`: hotkey letters dropped, long tags shortened).

## Game Over (`GameOverLayout.compactGameOverLayout`)
- Header lifted: headline y 2, cause y 28, context y 46. Panels y 56 (panel-local contents unchanged).
- Row y 172: DETAILS toggle, OPEN/PURE toggle, TOOLS (146x32 each, scale 2).
- RETRY / NEW SEED / TITLE: y 208, 32 tall, scale 2. XP band y 243. The 12 px offer slot is gone: SHOP is a tool.
- TOOLS opens a centred 440 px panel with a 3-column grid of 32 px buttons (the six tools, COPY SEED, R REPORT,
  B SHOP, packed in that order) and a 96x32 BACK. Any input or a tap outside closes it.
- Initials entry: 32 px slots flanked by `-` and `+` buttons (32x32) and a 96x32 SAVE (`compactInitialsLayout`).

## Settings (`SettingsLayout`, `compact: true`)
- Tabs 32 tall spanning the bar (prev/next marks dropped), list = 2 columns x 4 rows at a 32 px pitch (8 rows, no
  scrolling), DONE 96x32 at scale 2; dialog buttons 32 tall; Remap = 3 columns x 4 rows; About / Privacy buttons 32 tall.

## Rotate screen (`src/ui/RotateScreen.js`)
A DOM overlay mounted from `main.js`, shown while a coarse pointer on a phone-sized screen is taller than wide. It never
touches the sim or any scene. Synthwave sun, grid and scanlines in CSS, one PixelFont canvas (portrait phone, arrow,
landscape phone, "ROTATE YOUR DEVICE" at scale 2, body at scale 1). Palette-aware, static under reduce motion.

## Pause (not built here)
`PauseScene` / `PauseLayout` belong to P3; see the P9 report for the sizes the compact variant needs.

## Jukebox (v2.33.0)
On the compact profile the jukebox strip (Title 102x32 at x 372 y 6; Game Over 141x32 at x 335 y 3) is ONE tap target that
opens the JUKEBOX panel (230x93, under the strip): NOW / NEXT lines and four 52x32 keys `<<`, play / pause, `>>`, BACK at
scale 2 (`src/ui/JukeboxLayout.js`). While it is open its keys are the only targets (Game Over's tap-to-retry is blocked).

## Secondary views (v2.33.0)
`View` opt-in `compactBack` (`viewFrame` in `src/ui/View.js`): the panel grows 16 px at the bottom (moved up to stay on
screen), BACK is 96x32 at scale 2 bottom-right, footer buttons use `compactFooter()` (32 px tall on BACK's row) and keycap
hints are dropped. Opted in: the Game Over tools (course ghosts, local ranks, cemetery montage, crash coach, takeover picker),
Profile, Shop, Titles and Achievements. The course-ghost lineup also gets 32 px SAVE / SHOW buttons at a 33 px pitch.
The Title save chips read at scale 2 whenever the words fit (`Button` `fitScale`).

## Known gaps
Shop item rows (11 px pitch), the Settings rows (scale-1 text in two columns), the Profile signature toggles and the
Achievements pager need a scrolling list before they can be 32 px rows at scale 2.

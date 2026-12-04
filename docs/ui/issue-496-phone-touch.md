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

## Scrolling lists
`MenuList` `visibleRows` (geometry in `src/ui/MenuGeometry.js`): a one-column list longer than its window shows only the
window and scrolls it. Up / down keep the selection in view (a heading above the selected row comes with it), and at the
first or last selectable row a press scrolls the read-only rows past it into view before wrapping. A vertical drag of 6 px or
more, or the mouse wheel, scrolls; a tap selects on RELEASE, so a drag can never buy, equip or toggle the row it started on
(a slider still grabs at once). A 3 px scroll bar sits in the right-edge gutter. Each row reads at the largest scale its words
fit, 2 then 1 (`fitMenuRow`); a sub-label that fits at no scale is dropped, never overlapped.

- **Settings:** one full-width column, a window of 4 rows at a 32 px pitch (8 rows of capacity per tab).
- **Shop and Titles:** every page (catalogue, upgrades, Gym setup, archives) is one window of 32 px rows under the title strip,
  ending above BACK (`ShopLayout.compactShopFrame`). BANK moves beside the title so it stays visible. The state chips give
  way to the state's own words at scale 2; the equipped wash, owned dot and heading rules stay. Milestone notes are dropped.
  A purchase keeps the list's scroll; a page change starts the new page at the top.
- **Profile signatures:** the 9 px names and toggles move to their own SIGNATURES screen (`src/ui/SignaturesView.js`), opened
  by one 32 px BIOME SIGNATURES button: the toggles first, then a heading and every other signature (name, LVL n while
  locked, SEEN / DONE), five 32 px rows at a time.

- **Achievements:** no key-only pager on phones: the whole visible catalogue is one scrolling list, five 32 px rows at a time
  (`AchievementsLayout.ACH_COMPACT`, `achievementsListRows`), a heading per group, name left and progress right. Up/down or a
  tap selects a row and shows its description on the two lines under the list; left/right jump a window.
- **Course-archive search:** the FIND LOCAL COURSE SEEDS box moves to the top of the screen on phones, clear of the
  on-screen keyboard, with a 32 px entry and 128x32 APPLY / CLEAR / BACK at scale 2 (`ShopLayout.archiveSearchLayout`).

## Release audit (2026-12-04)
`tools/qa/phone-tap-audit.mjs` (needs a dev server) opens 34 screens on a 667x375 touch viewport, lists every visible
interactive object under 32x32 native px, and exits 1 on any. It found 13 screens with small targets; all are fixed:
Seed, Ghost Link (`ghostLinkLayout`), Leaderboard, Postcard, How To Play, Mission reroll (rows were not tappable at all),
Daily, Daily Draft editor (a scrolling list with footer - / +), Draft board, Past Attempts, Manage Music, Music Library
(one list, no pages), Pause (the jukebox is one 32 px strip), the Glitch Mod NO MOD button (132x32) and the replay report.

## Known gaps
None tracked for the compact layout; feel (drag scrolling, tap on release) still needs a real-phone check.

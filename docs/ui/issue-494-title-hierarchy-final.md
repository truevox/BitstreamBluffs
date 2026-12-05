# #494 final Title hierarchy: 1x layout spec (480x270)

Source of truth for geometry: `src/ui/TitleLayout.js` (Title) and `src/ui/TitleMoreLayout.js` (MORE overlay).
Tests: `tests/src/title-layout.test.js`. Replaces the first-slice note `issue-494-title-hierarchy-first-slice.md`.

## Hierarchy (what the player reads, in order)

1. Logo (unchanged) + tagline + one status line (player level, title, best).
2. START RUN: the only large primary action. RESUME (or BACKUP SAVE) sits directly above it.
3. Four calm rows: DAILY RUN, AI LAB (conditional, NEW tag), SHOP, MORE.
4. TODAY card (right): daily challenge, countdown, streak, mission pips.
5. Footer hint. PRESS START / PLAY DEMO exist only while idle attract mode is running.

Everything else (ENTER SEED / GHOST LINK, LEADERBOARD, PROFILE, POSTCARD, HOW TO PLAY, SETTINGS, the Museum of Bad Physics) is one
tap/Enter under MORE. Daily has exactly one launch row (DAILY RUN); the TODAY card is its read-out, and tapping the card
opens the same Daily screen.

## Rectangles (x, y, w, h), screen px

| Band | Rect | Text / scale / max chars |
|---|---|---|
| logo (existing `TITLE_BANDS.logo`) | 110,2,260,92 | art |
| storage notice | top-left, x<106 | unchanged (StorageNoticeLayout) |
| jukebox (existing) | 372,6,102,30 | unchanged |
| tagline | 100,96,280,8 | 1x, <=44 chars: `RIDE IT. TEACH IT. LET IT RIDE FOR YOU.` |
| player line | 90,108,300,8 | 1x, <=50 chars: `LV 7 PIXEL PILOT  BEST 12,345 M` (ellipsized by font px, 300 px max) |
| attract overlay | 170,118,140,30 | `PRESS START` 2x; PLAY DEMO button 80x14 below it; only while idle attract |
| save spot | 8,152,208,16 | one full chip (`R RESUME SAVE`) or two half chips 102x16 (gap 4): `BACKUP SAVE` + `CLEAR OLD SAVE` |
| menu panel | 8,170,208,(4+16n) | 2x labels, 16 px pitch, inset 2; n = 4 (default) or 5 (Lab unlocked); bottom <= 254 |
| TODAY card | 316,120,156,130 | see below |
| hint | 0,258,480,9 | unchanged |

Rows, in order: START RUN (lime, primary), DAILY RUN (magenta), AI LAB (cyan, `NEW` tag right, only after the first manual run
and only when the Lab scene exists), SHOP (amber), MORE (cyan). Row labels are at most 9 chars at 2x (START RUN = 108 px of 194 px).

Centre column x 216..316, y 118..258 is empty (the rider, sun and grid read) except the attract overlay while idle.
The tagline and player line are part of the logo lockup (y 96..116).

## TODAY card (local to card origin)

| Line | y | h | Content |
|---|---|---|---|
| head | 6 | 8 | `TODAY` (or `DAILY EVENT`), right: `MM-DD UTC` |
| rule name | 17 | 16 | 2x when it fits 140 px else 1x ellipsized |
| desc | 37, 46 | 8 each | wrapped to 2 lines, 140 px |
| rule | 57 | 1 | separator |
| countdown | 61 | 8 | `NEXT PATCH IN 05H 12M` |
| chase | 71 | 8 | streak / today best / `NOT PLAYED TODAY` |
| rule | 83 | 1 | separator |
| missions head | 88 | 8 | `MISSIONS`, `X REROLL` (when it fits), done count `1/3` right |
| pips | 100 | 8 | three 14x8 pips (lime = done, cyan outline = open) |
| mission line | 113 | 8 | title of the first unfinished mission, 140 px max |

The whole missions block (88..121) is the reroll tap zone; the rest of the card opens Daily.

## MORE overlay (`TitleMoreLayout`)

Centred panel 300 wide, `h = 22 + 4 + 16n + 30` (n <= 7 -> 168), 2x labels at a 16 px pitch inside a 280x(16n) MenuList at (10,24),
BACK at the View default (w-76, h-22, 68x16). Rows: ENTER SEED (sub GHOST LINK), LEADERBOARD, PROFILE, POSTCARD (sub O),
HOW TO PLAY (sub H), SETTINGS, BAD PHYSICS (the public Museum, sub `MUSEUM  NEW TAB`; opens in a new tab). Escape / B closes; every row works by key, pad, mouse and touch.

## Hotkeys (all preserved)

H how to play, O postcard, M museum, R resume, B backup, D discard bad save, X reroll missions, pad X/Y/SELECT help, pad RT reroll.

# Issue #495: Game Over hierarchy (1x layout spec)

Virtual screen 480 x 270, 1x pixels. Owner decisions 2026-11-27 (gstack plan-design-review). Every number below is owned by
`src/ui/GameOverLayout.js`; `tests/src/gameover-layout.test.js` asserts the rectangles pairwise disjoint in every state, and
`tools/qa/issue495-gameover-browser.mjs` re-checks the real scene's bounds and instant retry in a browser.

Reading order: what happened (headline + cause), how you did (score + 5 stats), what to do (RETRY).

## Vertical bands

| y | h | What |
|---|---|---|
| 4 | 24 | `CRASHED` / `RUN ENDED`, scale 3, centred. Toast top-left (x 14, w 138, 3 lines at y 4, 14, 24). Jukebox top-right (x 335, 141 x 31) |
| 36 | 16 | Crash-cause line, scale 2, centred, `danger`: `ERASED BY THE BSOD AT 63 M` (scale 1 if wider than 452 px, ellipsis past that) |
| 54 | 8 | Context line, scale 1, amber: daily rule / practice label / Daily event result. Empty when none |
| 66 | 112 | Two panels: RUN REPORT x 14 w 226, LEDGER x 250 w 216 |
| 181 | 14 | MORE strip, one row, x 14..466, buttons sized to their label plus equal padding, 4 px gaps |
| 198 | 28 | RETRY x 14 w 232 (scale-2 label, primary face), NEW SEED x 254 w 106, TITLE x 368 w 98 |
| 229 | 12 | THE offer slot, x 14 w 452 (empty plate-less when no offer) |
| 244 | 12 | XP / Sync band: text row y 244 (+XP x 14, SYNC LEVEL x 72, rewards / next unlock right aligned to 466, up to 300 px), bar y 254 h 2 full width |
| 259 | 8 | The one control-hint line, centred |

## RUN REPORT panel (local coordinates, panel 226 x 112, tab 15 high)

Title band: toggle button x 144 y 1 w 74 h 12 (`v DETAILS` / `^ SUMMARY`), Up / Down also switch.

SUMMARY: `SCORE` label (8, 19); seed-best line right aligned to 218 at y 19; score numeral at (8, 32), scale 3 up to 118 px wide
else 2 (outline clears the label by 4 px); `DISTANCE BEST!` / `PREV n M` right aligned at x 130..218, y 32 and 42; up to 5 stat
rows from y 61, pitch 9 (key x 8, value x 106, points right aligned to 218).

DETAILS: only the stats the summary did not show (plus SHARDS beside a STYLE DIVIDEND), up to 7 lines from y 20, pitch 8; the
worst case fits, nothing is dropped. A row with a points column takes a full line; short rows pair in half cells (8..106 and
120..218). RUN ID row y 78 (value x 60; `R REPORT` button x 155 y 76 w 63 h 12). SHARE SEED row y 96 (value x 90 w 86; `COPY` x 182 y 93 w 36 h 14).

## LEDGER panel (local, 216 x 112)

Title band: OPEN / PURE button x 154 y 1 w 58 h 12. Board: x 8 y 19 w 200, five rows at pitch 10, no heading row, true rank
numbers for a window. Mission rule y 72; mission rows y 76, 87, 98 (pitch 11): title x 8 w 138, right cell x 150 w 58 (progress
bar, or the payout when complete). Initials entry: label y 19, widget x 8 y 28 w 200 (76 high, own SAVE); missions step aside.

## MORE strip order

`H POSTCARD  M MONTAGE (M NEW BEST)  G GHOSTS  L LOCAL RANKS  C CRASH COACH  T TAKEOVER`; only the tools that exist. Hidden while
typing initials. Hotkeys are unchanged (and R REPORT on the DETAILS tab keeps R).

## One offer

The slot shows exactly one of: the shop autoprompt (slot hidden while the popup is up), the upgrade nudge, the `B / LB SHOP`
hint. Future Teach-it / double Shards offers use this slot; they must replace, never add. Hidden during initials entry and while
the shop is open.

## States that must stay clean

normal, rank entry, offer present, DETAILS tab, worst case (9-digit score, 100-char cause, long daily line, 3 toast lines,
long song title), no tape (MORE strip is just LOCAL RANKS), 667 x 375 touch (same 1x layout, 1.39x scale).

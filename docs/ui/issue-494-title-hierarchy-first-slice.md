# P1 #494 — first player-visible Title hierarchy slice (v2.25.37)

Status: first slice only; **keep issue #494 open**.

This exact-source change keeps the six-row Title menu so previously shipped keyboard, gamepad, touch, Daily, Profile and Leaderboard routes still work. It makes START RUN permanently visually prominent (lime rail and title even when another row is selected), moves the conditional resume/old-save-backup actions directly above START RUN in the left cabinet column, and shortens ENTER SEED's overlapping right-hand subtitle to GHOST LINK.

Why: at the native 480x270 resolution ENTER SEED is 112px wide at scale 2, while the old 90px SEED / GHOST LINK annotation started at x114 and crossed the label ending at x138. New GHOST LINK starts at x150, leaving 12px. This is validated using the actual proportional PixelFont and MenuList x offsets, not an eyeballed screenshot. The save chips move from rider column x226 to left column x8, keeping the same button objects, safety paths, two-gesture backup and all original state handling; no save mutation was added.

Pure geometric tests cover every actual DailyPatch rule and both conditional chips against all currently occupied Title bands; actual compiled Chromium asserts real Title load, default selection, priority colour, shifted buttons, keyboard movement, Help modal and no accidental RunScene startup. Host CI pins the source and runs those tests. No physics/ruleset changes or Lab training dependency.

Still open in #494: fewer top-level rows with a MORE view and genuine Today card; removing redundant centre chips and ensuring a clear center column; correct progressive Lab/Autopilot visibility; player level/best one-line logo treatment; complete phone touch variant (#496); screenshot/art approval. Do not claim this partial visual fix is the completed redesign.

# #501 — Gamepad-only seed, guest link, and leaderboard initials

**Scope:** Player-facing controller accessibility on the existing v2.27.0 build identity (no revision bump). No physics, scoring, SaveStore, GhostTape, RNG, leaderboard eligibility, Steam SDK, or profile entitlement changes. All player data still uses the existing validators and SaveStore.

The shared `GamepadTextEntry` retains the true focusable DOM `<input>`/`<textarea>` for physical keyboard, paste, touch/OS keyboard and accessibility. On the first real controller directional/confirm action, a compact on-screen A–Z/0–9 editor appears. D-pad/stick navigates; A selects; B closes only the keyboard overlay, then backs out of the view. SPACE/BACKSPACE/CLEAR/SHIFT/DONE are explicit. Extra keys `- _ . : / # ? = + % & @` and SHIFT lowercase support the actual `#bbghost=` URLs, encoded links and `seed@mask`. Controller typing writes to the same DOM value and invokes the same existing validators; it is not a shortcut to ranking, Verified or shared ghost import.

`SeedView`, `GhostLinkView`, and the existing Game Over three-slot initials prompt use the same controller model. Initials still default to `AAA` (or existing last initials), always allow DONE unedited and permit an optional noncausal RANDOM name. Old keyboard slot cycling and touch tap/physical text editing remain unchanged. The current game has no separate player-facing long-form rider-name form: when such a form is introduced it can reuse this component; none is falsely advertised as implemented.

**Verification:** Frozen pilot contract tests 13/13; additional URL case/punctuation tests 2/2; relevant UI regression 195/195 (20 suites) before URL extension, then rerun. Production Vite build and no-source-map/source identity checks; native Chromium checks menu source routing through actual `MenuInput._pollPad` and simulated Gamepad API buttons, seed/guest-link DOM sync, back handling, initial three-character leaderboard submission and zero JS errors. Initials component is instantiated in the live Phaser scene under Vite dev because a source-only class cannot be dynamically imported from a hashed production bundle; seed and guest link are tested in the actual compiled production bundle. No physical Steam Deck test is claimed.

**Release gating:** exact PR source SHA must pass the new GitHub workflow and existing required gates before merge. An accessible text-entry control is not evidence of complete controller parity under the larger issue #211. [skip netlify]


## Remaining text-entry surfaces — additional acceptance

The original controller editor also reaches **local leaderboard sharecode import**
without changing its original ledger validation, **OPEN POSTCARD** without
changing its unranked / build-identity gate, and **Shop Course Archive search**
without changing normalized seed/tag filter or the destructive archive/delete
confirmation. Read-only sharecode export and postcard display remain actual
selectable DOM text, not fabricated writable controls. The original Pause menu
was dropping `source` before dispatching to its view, and the Game Over shop
was consuming archive search B before its text overlay: both now forward
source and prioritize the active nested editor. The first B hides the keypad,
second B dismisses the search; no gameplay retry or shop-close occurs.

A 256-KiB postcard code can be edited without the former 8192-character gamepad
model truncation; the controller model has a strict 1-MiB maximum. The
sharecode import retains the prior unlimited native DOM paste/submit path;
only the controller editor limits *modification* to 1 MiB. On an oversized
code, navigation and DONE preserve every pasted byte, and all other editing
refuses until explicit CLEAR. No silent truncation or new import-size ceiling. The original
readonly **EXPORT SHARECODE** DomTextBox has no new maxLength, so full export
remains selectable/copyable. A GamepadTextEntry model test covers long code
retention, and an actual Chromium Vite/Phaser test exercises import, postcard,
archive, readonly export and both Pause/Game Over source-routing boundaries.

The game currently has **no separate rider-name screen**. This work does not
claim to create one; leaderboard initials remain the actual existing rider
identifier, with unchanged default `AAA` and optional RANDOM. When a separate
rider-name feature is introduced, its text box can adopt this shared editor.

The new gamepad UI supplies controller input, not platform entitlement, touch
keyboard replacement, validation bypass, ranked evidence, network uploads, or
any new gameplay scoring or physics.

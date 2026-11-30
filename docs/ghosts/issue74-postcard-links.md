# #74 — Clickable Playable Postcard links (bounded first slice)

Use the existing #67 **Playable Postcards** to turn a previously recorded,
verified takeover READY moment into an unranked 5–10s survival challenge.
This PR adds COPY LINK to the sender. Recipients open an inert postcard
preview; **nothing starts until OPEN POSTCARD is explicitly clicked**.

## Wire and safety

- The shareable code uses existing `BBPC1.` compression/digest/ruleset
  and build fingerprints. The entire code travels in an HTTPS URL fragment
  (`#bbpostcard=BBPC1...`). Fragment is normally not sent as part of the HTTP
  request; however a recipient's browser extensions, address bar history or
  other local software can see it. Do not call this a private identity token.
- A link intentionally strips any previous query string or tracking hash.
  Incoming valid and malformed links are stripped from the address bar with
  `history.replaceState` before the modal opens. A distinct `#bbghost` route
  remains untouched. Cold Title boot and same-tab hashchange are supported.
- The copyable URL is strictly capped at 8,192 characters total. For longer
  postcards the link action is disabled and the existing COPY CODE/SAVE FILE
  flow remains available. This is an explicit compatibility fallback, not
  truncation. An HTTPS origin is required for a public share link.
- The recipient must press OPEN. Existing #67 verification rechecks the
  exact same-build identity and fingerprint before an unranked takeover, and
  the existing reply code is how recipients send results back. No server,
  public ranking, wallet, upload, or automatic play.

## Acceptance and limits

`tests/src/postcard-link.test.js`, the real-tape case in
`tests/src/postcard-share.test.js`, and
`tools/test-postcard-link-browser.mjs` prove URL bounds, no auto-start,
fragment removal, full original recorded code handoff, actual Chromium OPEN
pointer hit, and unranked recipient takeover. The targeted GitHub workflow
runs all of these on the actual compiled game. Older postcard, Ghost-in-Link,
and record tests remain unchanged.

Still open under #74: automated selection and naming of interesting tricks,
crashes or escapes from recorded replay highlights, challenge discovery,
friend-result comparison UI, and any future wider compatibility policy.
Do not falsely label this a universal or official competition link.

## Follow-up: evidence-derived replay suggestions

The existing Game Over **T = TAKEOVER** picker now opens on a suggestion
computed exclusively from the last original GhostTape: final five seconds,
strongest recorded checkpoint angular velocity (HIGH ROTATION) and highest
recorded checkpoint velocity magnitude (FAST SECTION). **NEXT MOMENT** cycles
up to three distinct suggestions. The original arrow/key scrub still works;
when a player moves manually, its label becomes MANUAL and makes no claim
that the chosen tick is an automatically identified event. The algorithm is
bounded (<=1200 checkpoints, <=10-minute tape), pure/deterministic, never
uses network/storage, and never infers unseen hazards, stunts or survival
from pose-only traces. Suggested labels are *hints*, not verified trick
awards, a guaranteed escapable hazard, score or leaderboard authority.

The player still explicitly chooses TAKE CONTROL, after which the original
#72 engine replays the actual recorded inputs and checks state; READY `P`
opens the existing #67 postcard maker and COPY LINK. A replay-derived
suggestion is not a snapshot or TAS-assisted normal run. Rankable runs,
checkpoint storage, physics and GhostTape wire format are unchanged.

Dedicated selector tests, real recorded-tape takeover eligibility tests,
and the compiled Chromium #72 Game Over UI check are wired into the exact
commit postcard workflow. The remaining broader issue #74 request—true
automatic event detection from actual hazard/trick telemetry and one-gesture
challenge creation—is still open. This is a practical discovery step, not
a claim that any exciting trick is recognized without source evidence.

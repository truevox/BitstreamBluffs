# P1 #78 — Local Black Box report intake and reproduction

## Player: explicit private export, not an upload

At the end of a genuine normal run, Game Over offers **REPORT R/RT** (also
pointer/touch, keyboard R and gamepad RT). The LOCAL REPLAY EVIDENCE modal
states **PRIVATE TO THIS DEVICE. NEVER UPLOADED**, **A CHECKSUM DOES NOT
PROVE WHO PLAYED**, and **FILE HAS SEED, INPUTS AND GEAR. SHARE BY CHOICE.** Opening the report does not download or send anything.
The player deliberately selects **EXPORT** to download
`<64-lowercase-hex-sha256>.bbreplay`, and must **separately decide whether to
send that file to a developer**. IMPORT on that same view restores bytes to
local IndexedDB as UNVERIFIED; it does not execute or upload them. Existing
browser QA proves the physical REPORT→EXPORT file contains the exact stored
canonical bytes and makes no outbound requests carrying evidence.

**Privacy reality:** the file necessarily contains the seed, input history,
loadout/upgrade settings, recorded causal checkpoints and coarse claimed
score/distance. Those are sensitive play telemetry and could be linkable to a
person if combined with other information. It does **not** contain account
identity, contact information, login tokens, conversation history, profile
inventory, other runs, wallet data, or a saved user profile: the canonical
`bb-replay-evidence` v1 schema is a fixed allowlist. This is NOT an anonymous
file and sharing is entirely optional. A hash proves bytes were unchanged
since download, **not** that the player controlled the game or earned rank.

## Developer: private same-build import and actual crash reproduction

Check out the **exact full source Git commit** of the compiled game that
produced the file, including its archived ruleset, then build that checkout.
Historical other-build reports fail closed: **do not re-label/translate them to
pretend they are compatible**. In a secure local workspace:

```sh
npm ci
node tools/ruleset/build-ruleset.mjs --check
node tools/ruleset/build-ruleset.mjs --check-identity
npm run build
node tools/qa/issue78-import-reproduce.mjs \
  --file '/path/to/<64hex>.bbreplay' \
  --source-commit FULL_40_HEX_CHECKOUT_SHA \
  --dist "$PWD/dist"
```

This command requires the complete, regular, non-symlink `.bbreplay` file,
bounds accepted bytes to 16 MiB (reading one overflow byte to detect concurrent growth), checks the entire SHA-256 filename and canonical
v1 bundle/manifest/tape digest, the locally archived current ruleset and the
source checkout identity (rejecting tracked uncommitted edits). It reuses the existing `prepareReplayEvidence`
allowlist and refuses legacy/unsupported, incomplete, mismatched and
non-normal evidence; it never reinterprets bytes as a raw GhostTape JSON file. A second privacy-only check refuses otherwise-valid extensible manifests carrying unexpected info/extension fields, even when every checksum was recomputed.
The exact checked-out build identity must also match the **loaded compiled
browser game**. It then runs two **fresh, disposable** Chromium browser
contexts on a loopback Vite preview, with only same-origin GET/HEAD allowed:
no cross-origin requests, redirects, WebSockets, service workers or uploads.
Both independent Matter/RunScene replays must match the genuine per-second
native checkpoints, the combined causal fingerprints, final fatal tick,
recorded score/distance, **and each other**. They must leave zero run,
GhostLibrary, awards or evidence writes, with the no-write diagnostic
kept OUTSIDE the existing strict peer-observation schema (#135). An unreadable input, inconsistent
source, incomplete old tape, browser failure or any mismatch exits nonzero
with a short, fixed error code and **no stdout**.

On verified replay **only**, stdout is the already-established, redacted
`local-replay-crash-brief` v1 JSON; only a fixed crash category and an optional
small allowlisted static terrain hazard ID are exposed. The output omits
private file paths, filename, hash, source commit, seed, player identity,
loadout, raw tape, coordinates, timestamps, score, distance and actual crash
tick. The developer may optionally compare that private brief with an
existing independently reproduced brief using
`tools/sim/compare-crash-briefs.mjs`, with all existing ambiguity warnings.

### Trust boundaries and acceptance

The local source checkout hash is checked, and the current loaded compiled
build identity is matched, but the program is **not an authenticated remote
issuer** and does not prove the supplied file or original event came from a
particular player. The reproduced fatal observation is a statement about
**these replayed input bytes**, not independently authenticated proof of the
player's original fatal cause. No public Verified badge, account admission,
score ranking, reward, spend authorization, human-input assertion, or upload
occurs. This explicitly preserves #135's separate server/proof requirements.

The original #78 three acceptance criteria are addressed with the already
shipped player-controlled REPORT/EXPORT/IMPORT surface, fixed schema,
and this final developer canonical-file replay intake. The UI uses two
intentional gestures for privacy (open REPORT, then EXPORT), not a silent
auto-download or one-click background transmission; that is the designed
consent boundary, not an unfinished reporting backend.

### Exact-head acceptance checks

- Pure intake and redaction units, including SHA/file type/size, symlink,
  incorrect source, false proof flags and forged per-run observations.
- Current source tripwire/build identity and original crash-brief grammar.
- Real compiled Chromium natural normal run generates canonical evidence into
  IndexedDB. Actual physical Game Over REPORT and EXPORT clicks download the same content-addressed file; **those exact downloaded bytes** enter the external CLI,
  reproduce the fatal outcome twice, yield fixed redacted stdout, and never
  write runs, ghost/evidence, or use outbound network.
- Exact same file with mutated bytes, a different Git checkout claim, an
  **internally rehashed forged score**, and oversized intake are refused
  with empty stdout and fixed redacted error codes.

No new player data format, upload service, source physics revision, gameplay
or version bump is required.

### Native 480×270 consent layout (1x)

The existing `ReplayEvidenceView` panel is 352×194. Body inset x=12;
buttons occupy local y=76–93. The new 5×7 bitmap line showing sensitive
export fields is at (12,97), native text scale 1, extending vertically to
104 and leaving 5 pixels before the dynamic status line at y=109. Its
measured width must remain at most 328 pixels (the panel's interior). This
adds no touch target and preserves existing pointer/keyboard/gamepad routes.

### Independent-review forced-wall control (PR #584 superseded)

A second Friday independently checked that a player can obtain **genuine,
digest-valid downloaded bytes** after a test forcibly moves the BSOD wall
at tick ~140. That intervention was never represented in the original pad
tape, so the actual fatal collision is **not reproducible** from the file.
The negative is now an explicit exact-head CI gate: the existing compiled
Game Over physical REPORT/EXPORT test optionally retains ONLY the literal
downloaded file in an isolated test temp dir. The developer intake checks
the file is canonical and SHA-matched, then MUST refuse with
`replay-diverged`, empty stdout, and no implied proof. It cannot infer a
Verified death just because the checksum passes. The source test uses no
player credentials, telemetry, network upload or simulation modification
outside its disposable test context.

The positive acceptance likewise now feeds the **literal click-downloaded**
file from a naturally fatal recorded run into two fresh native Matter replays.
The original earlier test used equivalent IndexedDB bytes; that was a valid
integrity check, but not a complete demonstration of the player's actual
REPORT→EXPORT→developer intake handoff. This final version does both.

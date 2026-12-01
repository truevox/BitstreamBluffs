# Museum of Bad Physics — source-pinned historical diagnostics + local pose gallery

The Museum is available from the game Title menu via **M MUSEUM** or directly at `/tools/museum-of-bad-physics.html` on the same origin. It has two deliberately separate collections:

1. A built-in, repository-pinned **SIM6 historical diagnostic archive**: nine original synthetic conformance tapes recorded under game **v2.19.21 / SIM_REVISION 6**. Each original tape and the archived SIM6 ruleset is SHA-256 checked against the pinned `provenance-v1.json` before its static pose trace is rendered. The source commit, ruleset ID, build ID, recording time and replay evidence are shown on each exhibit. The current game is **SIM9**.
2. Visitor-selected GhostTape v1 JSON imports, still clearly **LOCAL / UNVERIFIED**. Their self-declared revision and ruleset metadata are hints only and are never promoted to the historical archive.

## Historical archive: what the label means

The nine tapes live unchanged in `tools/conformance/fixtures/cross-engine-sim6/`. Their `provenance-v1.json` pins the exact source Git commit (`35ad8ac36d4f05a5866a81bf305aee2d600544cc`), game version, SIM6 revision, old ruleset (`sha256:03c7d7c987c2523ae61c1e4dc4c47699b21069d2355bdabdedcf3d0fb85bcb6b`), build ID, recording harness, browser, and per-tape SHA-256. The old ruleset file is retained under `tools/ruleset/archive/` and is independently hash-checked.

These are **synthetic diagnostic conformance recordings**, not human/player runs, official results, leaderboard entries, or proof of a real-world glitch. The provenance manifest itself explicitly says there is no leaderboard/player claim. The page verifies exact repository bytes and source metadata; this is repository-pinned provenance, not a digital signature or player identity attestation.

The Museum renders only the recorded pose trace as a static SVG. It does not load or execute the old engine, replay old physics, infer a current score, display the tape's stored score field, or convert historical scores to current rules. The original tape bytes remain unchanged. The score field is deliberately not surfaced at all.

## Local imports and privacy

The local import collection reads **only files explicitly selected by the visitor**. It accepts GhostTape v1 JSON and renders a static pose trace. The original developer-only loopback server remains supported:

```bash
python3 -m http.server 8765 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8765/tools/museum-of-bad-physics.html` in Chrome/Chromium. ES modules are blocked by Chromium when opened directly through `file://`, so double-clicking the HTML does not work.

- **8 local imports**, **2 MiB per file**, **8 MiB total**. Built-in historical exhibits do not consume the visitor-import allowance.
- Local UTF-8 reads only. No user-file upload, telemetry, persistence, account-storage access, or third-party requests.
- Clearing/removing a local import revokes its generated Blob URL; the built-in historical archive remains.
- The PWA bundles the small source-pinned diagnostic tapes and old ruleset inside the first-party Museum JS asset. It does not cache visitor-selected files.

## Verification

```bash
node tools/museum/verify-historical-archive.mjs
npm test -- --runInBand tests/src/museum-of-bad-physics.test.js tests/src/museum-historical-archive.test.js tests/src/downhill-run-strip.test.js tests/src/ghost-tapes.test.js tests/src/title-howtoplay.test.js
npm run build
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/test-museum-public-browser.mjs
```

The source verifier checks the exact provenance-manifest hash, all nine tape hashes, the old ruleset hash and SIM6 revision, the source commit's existence, and each recorded replay-check row. Unit tests fail closed on altered provenance, tapes, ruleset IDs or current/historical revision ordering. The compiled Chromium test checks all nine historical exhibits, source metadata, score non-rendering, no runtime fetch of archive tapes/rulesets, local-only user imports, malicious filename inertness, Blob URL revocation, invalid JSON rejection and Back to Game navigation.

The dedicated `.github/workflows/museum-public-preview-qa.yml` additionally builds the production game and tests the Museum in Chromium from the public root and the `/BitstreamBluffs/` Pages subpath, including the offline PWA with networking disabled. The 8 MiB offline shell budget remains enforced.

## Scope boundary

This closes the two current #85 acceptance points: historical captures are visibly distinct from current SIM9 and from unverified user imports; old static clips remain viewable without silently converting official scores. It does **not** implement playable historical physics, old-engine execution, score authority, authenticated player identity, uploads, or leaderboard integration. Those remain separate future work rather than being implied by a static museum exhibit.

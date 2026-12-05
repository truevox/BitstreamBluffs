# #87: Run DNA, local trace artwork

Generate a standalone neon SVG from a **local GhostTape v1 JSON file**.
You can now download the same Art V1 SVG from a **saved browser run inside the game**:

1. From the title screen open **M MUSEUM → Inspect saved run strip**.
2. Select **Find saved runs → BEST / LATEST / FAVORITE → Open selected run**.
3. The full-run **Run DNA preview** appears below the section strip. Press
   **Download Run DNA SVG** for `bitstream-bluffs-run-dna-v1.svg`.
4. Alternatively, import one local GhostTape v1 JSON file in that inspector
   and download the same artwork. A run with identical decoded pose samples
   produces byte-identical Art V1 SVG regardless of source metadata or strip
   zoom. A missing/invalid/replaced run disables the button and clears stale
   artwork. The existing section-strip SVG download is separate.

This all stays local to your browser. The standalone artwork contains no raw
GhostTape or replay-input ledger, and the page makes no network upload. Sharing
an exported SVG file manually is possible; there is no integrated public
sharing service or authenticated artwork verifier.

For developer CLI use:

```sh
node tools/run-trace-art.mjs /path/to/local-ghost-tape.json > run-dna.svg
```

By default the command renders the original Art V1. It reads one regular
file and, on successful conversion, writes only SVG to stdout; it does not
save anything itself, contact a server, or open a browser. Open the SVG
locally to preview it. Keep the raw tape private. The SVG carries the visible
label **LOCAL / UNVERIFIED** and **ART V1**. It is artwork, not a run receipt,
proof of human play, or an assertion that a replay can be verified.

The CLI accepts the current v1 pose representation of three Float32 values
(X, Y, angle) per sample. It requires whole canonical base64 pose blocks and
uses the existing ghost decoder. Header format and version select the byte
layout, not authenticity. JSON is limited to 2 MiB and the trace must have
2–32,768 complete poses. Every component must be finite and within ±1 billion.
Unsupported, malformed, missing, and oversized inputs fail with a nonzero
status and no SVG. The artwork is limited to 8 KiB.

In developer code, the browser-safe `renderRunTraceArt(decodedPoses)` takes
only the decoded Float32 array. V1 removes each axis's original position and
scale, resamples the path to 64 points, and projects it onto a coarse canvas
grid of four-unit steps. Constant axes are centered. V1 validates recorded
angles but does not use them for the motif. Identical decoded poses and art
version produce identical SVG bytes,
although font appearance can differ by platform. Different poses can
produce the same coarse motif. The path may still be recognizable; this
is **not anonymization**.

The artwork carries no account details, run ID, initials, seed, dates,
scores, inputs, checkpoints, replay payload, exact world coordinates,
link, scripts, embeds or external assets. Verification status claims in
the input are ignored. Game UI changes only to add the explicit Art V1 SVG download button in the
already available Museum → Run Strip inspector. No scoring, stored data,
replay formats, gameplay physics, or standings change. Trick cadence, risk,
biome events, and authenticated run linkage are **not** in the authoritative
GhostTape v1 pose data: the artwork does not invent those events or label it
"verified". The local/unverified badge reports the actual available proof
level, including when a tape's untrusted header claims `verified: true`.


## Opt-in Art V2 orientation study

```sh
node tools/run-trace-art.mjs --art-v2 /path/to/local-ghost-tape.json > run-dna-v2.svg
```

The option changes the **art** version, not the input tape version. It uses
the same GhostTape v1 bounds and the same 64-point path as V1, with one fixed
row of 16 accents. Each accent shows the highest of four coarse tiers for
the absolute shortest orientation change between adjacent recorded poses in
that relative band. Empty bands and changes below the first threshold look
the same. The row is not a time axis; it does not identify direction, full spins,
tricks, biome or risk, and can miss motion between recorded poses.

V2 does not alter the default CLI SVG or the player-accessible Museum
inspector, which exports and previews Art V1. Both outputs remain **LOCAL / UNVERIFIED**. The new motif
may be recognizable and remains artwork, not proof or anonymization.

## Closure and reproducibility (current-SIM9)

The three original #87 acceptance checks are implemented with the V1 scope:
identical decoded GhostTape poses and the same art version yield identical
static SVG bytes; the artwork always **accurately** labels its local,
unattested verification status; and the exported asset omits identity,
account, raw inputs, source seed, source ID, exact world coordinates and
all externally fetched/active markup. The design is not anonymization; an
observer may recognize the route from its shape. The original vision of
real scored trick cadence and biome/risk event marks requires a richer trusted
recorded-event source and is **not** claimed as supported by v1 tapes.

Player-exposed source comes from the existing GhostLibrary, not a fabricated
proof badge. No changes to source replay ABI, official human/TAS/AI ranking,
run persistence, course selection, or the 120 Hz deterministic simulation.

```sh
npm test -- --runInBand tests/src/run-trace-art.test.js \
  tests/src/downhill-run-strip.test.js \
  tests/src/downhill-run-strip-player.test.js \
  tests/src/museum-of-bad-physics.test.js
node tools/ruleset/build-ruleset.mjs --check
node tools/ruleset/build-ruleset.mjs --check-identity
npm run build
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/downhill-run-strip-browser-qa.mjs
```

The final browser test targets the **actual production Vite build**. It opens
an IndexedDB saved run from the real in-game Museum link, confirms exact
Art V1 bytes, privacy and inert SVG, opens the same poses from a different
local file and confirms byte-for-byte identity, rejects invalid replacement,
verifies existing section/cue SVG export, and confirms original library
records and network boundaries remain untouched. CI reruns at the exact PR
head; run artifacts and public player verification are not claimed.

[skip netlify]

# P1 #79 — Player-accessible Downhill Run Strip (recorded v1 GhostTape)

The first trace-only recorded-pose/SVG implementation landed in PR #174. This
completed P1 slice makes the existing Run Strip **accessible from the game**,
reads **saved browser runs from the existing local GhostLibrary** without a
manual export, and marks **only recorded v1 button-press cues** in navigable
sections and in bounded, static SVG downloads. This is not a production replay
verifier or generated terrain reconstruction.

## Player instructions (production and local)

1. From the game's **title**, select **M MUSEUM**, then **Inspect saved run
   strip**. Alternatively open `/tools/downhill-run-strip.html` on the same site.
   Both tool pages are explicitly bundled as Vite production entry points.
2. Choose **Find saved runs**, select one **BEST / LATEST / FAVORITE** role,
   and **Open selected run**. All data is read from this browser's existing
   IndexedDB GhostLibrary. Only the selected tape is read; no role, saved
   replay, course, game progress or leaderboard entry is modified. A second
   tab's deletion/replacement is checked before opening. A device that has
   no saved local GhostTapes still supports the original local-file route.
3. The original **Open a local GhostTape v1 JSON file** route still works.
   Up to 2 MiB, local browser memory, no uploads or external requests.
4. Open a section, enter first/last recorded samples, zoom in/out or scrub the
   sample slider. **Recorded input cues** are exact original tick-stamped
   one-shot hop, parachute and airbrake **presses**, plus an optional reported
   tape-end marker. Click a cue to open the surrounding pose interval. The
   marker location is the **nearest actual stored pose**, never an inferred
   outcome at that tick. Full-run overviews show at most 24 evenly distributed
   marker glyphs, and the cue button list shows 36 per viewed window; zoom in
   to see more. Malformed or excessive input ledgers fail closed to
   **geometry-only** display without refusing a valid pose trace.
5. **Download section SVG** saves the section path and approximate cue markers
   as a standalone shareable static image. Neither the tape, seed, run ID,
   score, game input stream, account, raw source JSON nor links/scripts appear
   in the export. Its shape may still identify a recognizable run: this is
   privacy reduction, **not anonymization**. Local / Unverified remains visible.
6. **Download Run DNA SVG** below the full-run Run DNA preview exports a
   second, deterministic 960×620 neon art image (`bitstream-bluffs-run-dna-v1.svg`),
   independent of the selected strip section. It uses only decoded recorded
   poses and is always labeled **LOCAL / UNVERIFIED**. This player button
   disables itself on invalid or replaced source runs; the SVG excludes
   names, account data, seed, IDs and input-tape payload. A recognizable
   silhouette can still reveal something about the run.

## Exact evidence and honest limits

The stored GhostTape **v1** trace has Float32 X/Y/angle samples every 4 ticks
at 120 Hz. Rendering uses the same exact stored positions in original order
(even when X travels backward), with equal X/Y scale; large views retain
bucket extrema, endpoints and a selected cursor. Values are game coordinates,
not elevation profiles or authoritative traveled distance. A tape's optional
`inputs` rows encode exact pressed-pad events, **not an actual jump, successful
trick, landing or parachute activation**; a reported `endTick` marker points to
the final stored pose, at most three source ticks away, and is **not an exact
verified crash coordinate**. Time labels are simulated, not elapsed wall time.

The existing v1 tape does **not** contain reliable timestamped terrain,
biome-transition, hazard positions/encounters, scored tricks, BSOD proximity or
full crash-contact events. Neither the strip nor the SVG silently invents any
of those annotations. A future richer trusted event source or faithful
version-matched replay would be needed for the originally proposed complete
terrain-and-event panorama; this closes the bounded existing v1
**recorded-strip + local player access + available source-backed input cues +
static export** acceptance, not a claim that v1 contains nonexistent data.

No changed GhostTape format/version, RunScene simulation, simulation revision,
score, save semantics, ranked rewards, uploader or ghost roles. The strip never
claims human/AI/TAS verification, and never promotes a saved tape to a human
leaderboard entry.

## Reproducible tests

```sh
npm test -- --runInBand tests/src/downhill-run-strip.test.js tests/src/downhill-run-strip-player.test.js tests/src/museum-of-bad-physics.test.js
node tools/ruleset/build-ruleset.mjs --check
node tools/ruleset/build-ruleset.mjs --check-identity
npm run build
CHROMIUM_EXECUTABLE=/usr/bin/chromium node tools/downhill-run-strip-browser-qa.mjs
```

The last command uses an isolated localhost server against the **actual Vite
production `dist/` bundle**; inserts a test saved GhostTape into same-origin
IndexedDB, navigates **Museum → Run Strip → Find saved → Open → cue → SVG
export**, verifies no private tape fields in SVG, opens a manually supplied
file, confirms the local course/tape/roles remained byte-equal, and rejects
browser JS errors or outbound network requests. Exact-head CI runs those same
checks. For general recorded-path and Run DNA preview behavior, see the
original PR #174 test receipts.

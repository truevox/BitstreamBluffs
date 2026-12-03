## Goal (Marvin, 2026-12-03)
A **release polish pass**: make Bitstream Bluffs feel like it was shipped by a disciplined studio (Wube-grade), not a hobby build. This is about professionalism, robustness, consistency and UX finish, **not** visual flash. The cosmetic pass is a separate issue.

Stacks on #634 (v2.30.0 / SIM13). **No simulation change**: no SIM_REVISION bump and the same rulesetId; tripwire edits are attested as no-behaviour-change only.

Folds in the owner-approved design issues #494 (title hierarchy), #495 (Game Over hierarchy) and #496 (compact phone touch layout + rotate screen).

## Scorecard (all required, all tested)
- [ ] No player-visible internal jargon or raw error codes. A new string-lint test enforces this.
- [ ] No illegal glyphs in UI string literals. The lint checks against `hasGlyph`.
- [ ] Every screen gets a layout module with pairwise-disjoint overlap tests.
- [ ] A crash, WebGL failure or corrupt save never shows a blank screen and never silently loses data. Each case is browser-tested.
- [ ] Every destructive action asks for confirmation.
- [ ] One consistent hint-row and transition grammar on every screen.

## Work packages
- **P1 Safety net**
  - Add a global error/unhandledrejection crash screen with a copyable report, a reload button and the version.
  - Add a WebGL-unavailable screen and handle `webglcontextlost`.
  - Fix the `ProfileStore.load()` data-loss bug: a corrupt profile is currently overwritten with defaults. Quarantine it and tell the player instead.
  - Show a persistent "progress not saved" chip when storage falls back to memory.
- **P2 Boot**
  - Add an inline HTML splash so there is no blank frame.
  - Add a Preload progress bar.
  - Open the IndexedDB stores in parallel.
  - Give boot failure a styled panel with a RELOAD button.
  - Restyle the PWA update prompt to match the pixel UI.
- **P3 Run interruptions**
  - Auto-pause on tab hidden, window blur and gamepad disconnect.
  - Confirm Pause RESTART and QUIT, with stronger wording on an Official Daily.
  - Use consistent scene transitions instead of hard cuts.
- **P4 Title (#494)**
  - START RUN is the primary action, with RESUME beside it.
  - One TODAY card.
  - A MORE menu for secondary features.
  - A clear centre column.
  - A tagline.
- **P5 Game Over (#495)**
  - RETRY is the dominant action. One hint line.
  - Promote the crash-cause line.
  - Lead with the score plus 4–5 stats; move the hash, share and full stats one tab deeper.
  - One contextual offer slot, which absorbs #634's upgrade nudge.
- **P6 Settings overhaul**
  - Group settings into tabs.
  - Add fullscreen, shake intensity, flash reduction and pause on focus loss.
  - Add reset to defaults, and DELETE ALL DATA with a confirm step.
  - Add a privacy/data page.
  - Merge the duplicate wind settings and give jargon settings plain explanations.
  - Add keyboard key remapping.
- **P7 Dev-cruft quarantine**
  - Move Music Lab, the stem mixer, the score inspector, Kodiak Packs and the museum/tools into a hidden DEVELOPER section.
  - Keep QA/tool pages out of the production dist.
  - Add a telemetry disclosure with an opt-out.
- **P8 Language and consistency**
  - Remove internal jargon: `SUSPEND OFF:` reasons, `PASCAL'S LEDGER`, `LEDGER HASH`, raw refusal codes, TAS, cryptic abbreviations.
  - Replace missing glyphs (`—`, `•`).
  - One hint grammar.
  - Add a lint test.
- **P9 Phone/touch (#496)**
  - Add a compact touch layout with targets of at least 32 native px.
  - Add an on-brand rotate-device screen.
- **P10 About and metadata**
  - Add an ABOUT/CREDITS view.
  - Show the version stably.
  - Add a meta description, OG/Twitter tags and a share image.
- **P11 Performance**
  - Lazy-load the Lab, Music Lab, savestate, museum and coach code.
  - Set an honest chunk-size budget.
  - Remove per-frame allocations in the HUD.

## Verification
- Full Jest suite, `build-ruleset --check --check-identity`, determinism, conformance and replay suites, `npm run build`.
- Headless sim `--verify` must be byte-identical to #634's head.
- Attract tape re-pin.
- Playwright before/after gallery and failure-scenario captures, committed under `docs/evidence/`.

Delivered as a single `[skip netlify]` PR (planned v2.31.0, recomputed at merge).

---
_Filed by Claude Code for Marvin._

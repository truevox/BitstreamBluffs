# Clean real-game capsule crops — draft review

**Status: generated draft compositions; NOT approved for Steam upload.**

The capsule drafts use three SHA-256-pinned native gameplay screenshots from `docs/store/steam/screenshots/natural-play-candidates/`:

- Vertical crop (`opening` source): `05-real-crystal-cavern.png` — Crystal Cavern gameplay.
- Small capsule crop (`pickup` source): `03-real-sky-jellyfish.png` — Sky Jellyfish Mountain.
- Header and main capsule crops (`late` source): `02-real-candy-cane.png` — Candy Cane Canyon.

The renderer uses explicit source rectangles that avoid the score/combo corners, minimap, seed/Daily Rule footer and other HUD-only regions. The compositions reuse the project's existing logo SVGs and add only the current title treatment; they do not invent game art or claim a feature that is not in the captured build.

The source screenshots are genuine native `RunScene` + Matter captures with scripted QA inputs, not human demonstrations. The Candy Cane source also visibly carries the fixed-date Featherweight Daily Rule. They came from the local Vite/Chromium development build, not the packaged Steam executable. The crops are therefore visual/layout drafts, not final store assets or proof of production-build behavior.

`clean-manifest.json` pins the exact source commit, source screenshot hashes, logo hashes, output dimensions and output hashes. The refreshed screenshot source commit is `0424f8583a6489093dca077e1f78c63702834fc7` (2026-12-02 SIM13 recapture, v2.30.0; previously the SIM12 recapture, PR #632; the fixed crop rectangles are unchanged, so the header and main drafts now frame the Candy Cane rider at the lower edge with an in-world NEAR MISS popup — owner review). `check-steam-capsule-clean-drafts.mjs` verifies those witnesses and the exclusion of HUD-only source regions.

No capsule is selected or approved for publication. The marketing-rights ledger remains pending, and owner review is required before any Steam upload.

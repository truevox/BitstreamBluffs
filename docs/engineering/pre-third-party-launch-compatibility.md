# BsB launch boundary: breaking changes before third-party distribution

**Owner directive — 2026-12-01.** Source: Marvin's explicit instruction to the
Friday team in ChatGPT: "Until BsB is up live on itch.io or some other third
party site (not MY site), we can break anything we want to without worry.
We only need to worry after that."

## Current operational rule

This game is **pre-third-party-launch** until a playable build is actually
released on **itch.io, Steam, or another third-party storefront/distributor**.
Availability on Marvin's own web domain, GitHub Pages, Netlify, internal
preview, or similar owner-controlled hosting **is not** the launch gate.
A wishlist, placeholder listing or private draft is not a playable release.

Before that gate, agents may break compatibility between development versions
to improve the product: simulation and scoring rules, input, replay formats,
save schemas, APIs, content and assets. There is **no prelaunch duty** to build
backwards compatibility/migration for prior development recordings, or retain
old verifier engines merely for old dev artifacts. Design for future public
versioning/compatibility when cheap, not as a blocker to better gameplay.

**Supersedes** the prior "public launch AND 10 real players" threshold, and
prior broader public-own-site cutover interpretations. The trigger is the
first *playable third-party launch*, not a player count. The owner can amend
the policy later.

## Not a quality exemption

Never conflate permission for intentional **breaking changes** with permission
for broken current builds. Current-build tests, physics determinism, reliable
local-state handling, source and release identity, replay rejection for
incompatible builds, security, accessibility, truthful QA and player
trust still matter. Avoid unexpected erasure/corruption of real save data.
Bump SIM_REVISION for changes to released causal simulation behavior and
regenerate the current ruleset/source tripwire. Run tests and document
expected incompatibility. After third-party launch, preserving actual
players' saves and records becomes a shipping obligation.

## Provenance and related docs

This is Marvin's **owner decision**, 2026-12-01, explicitly confirmed in the
same discussion that passing tests and not damaging player data are still
required. This document is team guidance written by Gal Friday from his
stated instruction, not a claimed site-launch observation.

- Repo agent entrypoint: `AGENTS.md`
- Source contracts: `src/systems/replay/ruleset.js`
- Current controller proposal: `docs/controls/issue211-keyboard-inspired-cross-device-20261201.md`
- Third-party publication state must be checked against actual distribution
  availability, not inferred from the existence of a Steam/itch.io page.

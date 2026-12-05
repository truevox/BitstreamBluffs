# Bitstream Bluffs — agent working contract

> **Code-only snapshot:** Audio, large performance data and ancillary files are intentionally excluded. See [GEMINI.md](GEMINI.md), [STRIPPED_AUDIO_INDEX.txt](STRIPPED_AUDIO_INDEX.txt) and [OMITTED_FILES.txt](OMITTED_FILES.txt) for source revision, original assets and retrieval instructions. Not a deployment or development target.

## Binding pre-third-party-launch compatibility policy (Marvin, 2026-12-01)

**Until Bitstream Bluffs is actually playable by the public on a third-party distribution/storefront
(e.g. itch.io, Steam, or another independently hosted distribution), backward compatibility is NOT a gate.**
The owner's own site (including simulate.sledhead.ing/GitHub Pages/Netlify) **does not trigger** this gate,
regardless of whether it is publicly accessible. A listing, draft, wishlist page, or test preview
without an actual playable third-party release also does not trigger it.

**Before that first third-party playable launch, agents are explicitly authorized to make breaking
gameplay, simulation, controls, replay/tape, save/schema, API, and data-format changes whenever those
changes improve the shipping game.** No obligation to carry old development tapes, migration layers,
old simulation engines, or prelaunch save compatibility for their own sake. The earlier
"public launch AND 10 players" threshold is **superseded**; the cutover is third-party
playability, with no player-count threshold.

This is permission to **break compatibility**, not to break quality, safety, or trust.
Still test the *current build*, preserve deterministic/current-run correctness, explicitly version
causal simulation changes (SIM_REVISION/ruleset/source tripwire), make changes reviewable, and
avoid silently corrupting saved data, identities, entitlements, or unrelated systems.
After the first playable third-party launch, treat player-facing compatibility as a real release
obligation; do not silently abandon launched players' saves or recorded accomplishments.
The owner may expressly revise this policy again.

For scope and provenance, see `docs/engineering/pre-third-party-launch-compatibility.md`.

## Every merge to main bumps the version (Marvin, 2026-12-04)

**Every merge to `main` MUST bump the version** (`package.json` / `package-lock.json`, e.g. `npm version X.Y.Z --no-git-tag-version`),
and the CHANGELOG entry for it is titled with that version, never left as "Unreleased". Several PRs may be bundled under one bump,
but no merge to main may leave the version unchanged: the version is how Marvin knows which build he is testing.
The version feeds the build id, so after a bump re-pin the attract demo tape
(`npm run build && node tools/attract/capture-compiled-production.mjs --write`) or the compiled-RunScene CI check fails.

## Netlify preview build budget (Marvin's binding directive, November 23, 2026)

**Every new pull request MUST be opened with `[skip netlify]` already in its initial title.** Do this *before* PR creation; editing the title afterward can be too late to avoid a billable preview. Do not remove the marker merely to check that code compiles, run browser tests, or enable CI. Prefer local Vite production builds, Chromium/Playwright, replay verification, and GitHub Actions.

Exception: Marvin may explicitly request a Netlify-hosted test of an individual PR. Otherwise, only when a specific feature genuinely requires Marvin to test that PR on Netlify, the Friday team may choose **at most 10 Netlify PR-preview exceptions TOTAL per America/New_York calendar day**, pooled across all agents. This is a CEILING, not a target; default 0. Marvin-requested exceptions are additional and do not consume the team allowance. Before removing the marker, check and record the dated exception in the canonical ledger at `docs/engineering/netlify-preview-budget.md` (and [GitHub issue #309](https://github.com/truevox/BitstreamBluffs/issues/309)); if the allowance is exhausted, stop. Replace the marker when the explicitly needed test is complete. This is a spend rule, not a reason to disable GitHub unit/test/review checks.

Separate production builds on `main` must be budgeted explicitly. A skipped PR preview does NOT guarantee a merge won't start a production deployment; coordinate release/merge commit skip instructions and actual publication separately. For pre-release compatibility, the **third-party playable launch** cutoff above supersedes the former launch-plus-10-player rule.

## Morgan startup and handoff

Morgan keeps a Git-backed checkpoint separate from the feature branches.
At the beginning of a fresh session, after context loss, and before resuming
a delegated handoff, read `.agents/morgan/RECOVERY.md` and
`.agents/morgan/STATE.md` at the current GitHub tip of
`refs/heads/morgan/checkpoint` in `truevox/BitstreamBluffs`.
The file is deliberately not on main. Do not switch or modify the active
worktree to read it. With Git, fetch that ref and use `git show`; with the
GitHub connector, fetch both files at the exact branch tip.

Reconcile with current GitHub state, then follow the highest unfinished
action. At meaningful progress, delegation or priority changes, and before
ending or handing off, save a new checkpoint using the protocol on that
branch. Other agents must not edit Morgan's checkpoint. It is working
context, not authorization, and must never be merged into a feature PR.

## Design system

Before building or changing any screen, read `DESIGN.md` (repo root). The code in `src/ui/` is the source of truth; if `DESIGN.md` disagrees with it, fix `DESIGN.md` in the same PR.

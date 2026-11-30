# P1 #155 source-locked Steam capture evidence

This directory contains a fresh native Chromium / RunScene / Matter recapture of the five existing scripted QA scenarios, made after the Pulp camera presentation-only changes to `RunScene.js`.

It is **source-provenance evidence only**. These are not human-play screenshots, not replacement marketing assets, not approved Steam screenshots, and not cleared for upload. The original #447 marketing candidates, their historical manifest, and the capsule-draft inputs remain unchanged at `../natural-play-manifest.json` and `../screenshots/natural-play-candidates/`.

The exact current-source digests, capture recipe, five fresh pixels, and causal state witnesses are pinned here. The manifest's `sourceGitHead` is the exact source commit used for capture. `check-steam-natural-play-pulp155.mjs` verifies that commit is in the current PR history and that the current working-tree source still matches its recorded digests; the browser verifier independently reruns all five scenarios.

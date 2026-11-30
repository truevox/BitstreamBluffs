# #82 — Local Pareto, percentile and visible distribution closure

This finishes the original read-only, same-device **Game Over** comparison
built in PR #487, rather than adding another score/rank subsystem.

The existing hash-verified, exact-cohort calculator compares seven metrics:
distance, score, average speed, trick variety, score-per-metre, airtime and
survival. Its strict key includes clean/modded/official-Daily board, seed,
biome mask, rule and exact applied upgrades/boosts. Imported, forged, old
incomplete, conflicting duplicate-ID and ineligible records stay excluded.
Private run comparisons may include local runs without leaderboard initials,
**without admitting them to the official leaderboard**. Tied values receive
the documented midrank percentile; Pareto dominance requires not-worse across
all seven complete metrics and better in at least one.

This completion adds one visible **five-bin equal-value distribution** per
metric, using exactly the same eligible local cohort and no extra DB reads.
Five buckets partition the observed minimum-to-maximum numeric range; maximum
is included in the last bin. Exact ties stay together. The displayed run's
bucket is lime; other buckets are cyan. A constant-valued metric uses the
center bucket and does not fabricate a spread. Fewer than two numerical
samples, invalid numeric spans and missing metrics yield **no histogram**,
not an inferred zero. Only aggregate counts and the current run's bucket are
passed to the UI—no other local run IDs or profile details. Seven tiny charts
sit between the label and value columns in the existing 480x270 native modal.
Palette changes repaint them; closing/retrying destroys the graphics without
an asynchronous update. No remote upload, sample pool or verification authority.

Validation: focused Pareto, tie, histogram and Game Over tests, plus actual
Vite/Phaser Chromium manual-button, keyboard-L and gamepad-View route through a
real crash. The browser test also paints a second locally hash-valid synthetic
run into the **active view only**, confirms the generated five-bin chart
pixels/commands and checks that it is **never persisted**, before retrying.
The same test supports a **compiled production build** via `BSB_RANKS_DIST`.

This **closes the local-first #82 proposal**: reproducible calculations from
validated local records, explicit categories/ties, visible distributions and
frontier, unchanged base scoring. It does *not* establish global or verified
cross-account leaderboards, equal access to runs across devices, or authenticated
human proof. Those broader trust issues remain under existing #135/#27.

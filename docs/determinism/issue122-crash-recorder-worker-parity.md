# P0 #122 — crash-ending GhostRecorder receipts and real Worker replay

This is a bounded QA milestone, not completion of #122 or authorization to train
a player brain. It addresses a specific evidence blind spot left visible by the
300-second aggregate worker benchmark: a fatal RunScene calls the real
production doCrash() → _saveGhostTape() path, which finalizes and clears the
live GhostRecorder. Reading scene.ghostRecorder after the crash therefore
cannot prove that the recorder was complete.

The new QA-only observer wraps the actual production RunScene prototype
methods at runtime. It snapshots the recorder immediately before the original
_saveGhostTape() clears it, then reads the actual REG.LAST_GHOST_TAPE after the
original production method runs. It does not edit the source-pinned
tools/lab/qa-real-physics-runner.mjs, RunScene physics, inputs, score, game
version, SIM_REVISION, persistence, or player-facing behavior.

For the complete exact-source #591 aggregate cohort, the test replays the same
36,000-tick / 300-simulated-second sequence until all 43 independent episodes
finish. It requires a real production terminal receipt for every one of the
28 crash endings (including both hazard and terrain causes), then requires:

- Real RunRecord cause, run identity, terminal tick and production ledger hash
  reconcile with the real GhostTape and pre-clear recorder snapshot.
- Every safe 120-tick sled checkpoint and causal recorder fingerprint is
  present, with zero fingerprint errors; terminal tape inputs and pose trace
  are non-empty.
- Independent compiled Chromium main-thread and real module Worker runs have
  identical causal results and recorder/tape evidence (volatile run IDs and
  wall-clock timestamps are normalized only for cross-context comparison).
- Each actual production tape replays in a fresh RunScene through the real
  TapePlayer on both main thread and a real Worker. Every causal checkpoint,
  recorder fingerprint, terminal tick, crash cause, score and distance match;
  TapePlayer.desync remains null and every expected checkpoint is checked.

All 28 crash episodes are regression fixtures from the already-exposed #591
QA cohort, not new blind generalization, human play, or training examples. The
original aggregate benchmark remains a separate main/Worker 300-second parity
gate; this companion gate observes and replays the complete crash cohort.
This test does not prove one continuous 300-second ride, full biome-transition
coverage, read-only render guards, production SimWorld/trainer API, foreground
responsiveness, memory/thermals, or low-end Chromebook performance. Those
remain explicit #122 acceptance work.

# #71 — Three local, verified, unranked input-constraint microchallenges

**Scope:** one finished *developer/local replay* completion path for three
versioned rules, not a public ranked challenge leaderboard or a newly
launched online service. The game has no new input queue, reward route, or
score changes. Historical v1 replay format, every current SIM9 constant,
GhostTape recorder/player, normal scoreboards, and saved user data remain
untouched.

Three explicit v1 manifests live at
`tools/sim/constraint-challenges.v1.json`:

| Constraint | Completion | Rule |
| --- | --- | --- |
| No Hop 500 | actual run reaches 500 m | ZERO requested hop ticks, including fatal tick |
| No Parachute 500 | actual run reaches 500 m | ZERO requested parachute ticks, including fatal tick |
| At Most Two Hops 500 | actual run reaches 500 m | at most TWO actual recorded hop press edges |

The canonical `GhostTape` sparse pad decoder and a **separately implemented
raw-bit/delta row decoder** must agree on every requested/held/pressed input
counter. The 500 m distance condition is checked **only** against the actual
native-game crash position, never the tape-reported maximum distance.
That distinction is important: maximum progress can exceed end position,
and a forged imported score must never qualify a challenge. Two independent
fresh full physics replays then validate checkpoint states and natural fatal
event. The local QA runner uses an extra direct natural playback to compare
end physical positions and prove that replay never writes run/ghost records.
This is intentional physical verification, not an invented "challenge success"
from a metadata flag.

## Execute complete in-game evidence

```bash
npm ci
node tools/sim/verify-completed-constraints-browser.mjs
npm test -- --runInBand tests/src/constraint-challenge-verdicts.test.js tests/src/input-constraints.test.js
```

The command creates a throwaway loopback Vite preview, fresh Chromium contexts,
real RunScene/Phaser Matter and the existing approved `sim-11` no-input,
normal-mode QA run. No synthetic physics, invulnerable rider, imported
ranked record, reward, fabricated checkpoints, hand-placed crash, or forced
scene state. The fixed QA date is 2026-01-05 and actual deterministic source
is the commit checked out and printed by the runner. This is a **QA-controlled
natural ride**, not a claim that Marvin or a verified human played it.

The *executed current-SIM9 native QA run* independently recorded actual
509.98942140705066 m at tick 2614, versus 509 m *integer maximum score
field*; **all 21 checkpoints** matched on the direct playback and twice more
in fresh Chromium. Each of the three challenge rules was satisfied with
zero observed Hop and Parachute requests. This is only **one unique rider
policy / one course**, not proof all three challenges are equally difficult,
nor a claim of sampled human performance. The source-stamped and minimal
read-only evidence record is at
`docs/qa/issue71-natural-run-closure-proof.json`, including the independent
original-source hashes and explicit privacy/ranking limitations.

The output is a local ephemeral diagnostic receipt. It contains only
allowlisted manifest/rule results and full test build commit, never player
name, email, profile, contacts, telemetry, saved GhostTape, local private
filesystem, or a stable cross-device user ID. `ranked:false`,
`officialDaily:false`, `playerReward:false`, `storageWrites:0`, and
`LOCAL_UNRANKED_REPLAY_ONLY` are mandatory. The original run is temporarily
recorded only in a disposable Chromium context; fresh playback explicitly
rejects saved runs/ghosts, leaderboard or rewards are never written by this
new code. The result is **not remotely verified evidence** or permission to
promote assisted, AI, or TAS-derived outcomes into human rankings.

**Original #71 acceptance is strictly local challenge computation and
non-contamination.** No user-facing dedicated challenge-selection menu,
public submission, friend accounts, or new player rewards are implemented or
claimed. The broader product fantasy could be revisited under user priority,
but this scoped deliverable is complete when the real browser acceptance and
exact-head CI checks pass; do not file a duplicate tracking issue.

**Provenance:** Gal Friday engineering interpretation of the earlier Five-
Friday #71 opportunity, not a new Marvin scoring or monetization decision.
[skip netlify]

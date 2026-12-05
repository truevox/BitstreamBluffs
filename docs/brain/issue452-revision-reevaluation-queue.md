# P0 #452 — durable revision re-evaluation request (bounded foundation)

**Status:** An independently browser-verified request substrate, **not** an
active model evaluator, a trained brain, an Idle-autopilot release, or #452
closure. SIM_REVISION remains 9. No physics, rank, rewards or player saves
change.

## Why

The existing brainRevisionPolicy.js preserves learned weights but marks
performance stale when the installed SIM_REVISION or model ABI differs.
LocalBrainCheckpoints.inspectCompatibility() is read-only and always returns
baseline Idle; it did not queue re-evaluation work.

LocalBrainCheckpoints.queueReevaluation() now queues one immutable **pending**
identity record in the **same IndexedDB database and store** as the
checksum-verified checkpoint. Within a single readwrite transaction, it checks
the active checkpoint's SHA-256, campaign, generation, stored revision,
version and model ABI against the previously verified snapshot. A competing
tab that advances the checkpoint before the queue write causes refusal.
Repeated identical requests are idempotent; a newer verified generation can
replace the older pending request, without touching the checkpoint.
Corrupt queued metadata fails closed rather than being silently overwritten.

Only v2 campaign-bound checkpoints qualify. Legacy v1 remains
readable/exportable but cannot silently acquire a campaign identity.
Incompatible model ABI, incorrect campaign, stale checkpoint, invalid
current revision, quota or denied storage all force baseline Idle and stale
stats. A successful request has admission **pending-reevaluation-only**, not
authority to execute brain weights or use historical fitness.

The ticket contains only: kind, ticket ABI, pending status, campaign ID,
checkpoint SHA-256, generation, stored and target SIM_REVISION, and installed
model ABI. No brain, queue contents, optimizer, fitness, rewards, Verified
claim, or executable model is stored in the request.

inspectReevaluation() reads only metadata and rejects stale, forged,
cross-campaign and wrong-target requests after browser reload. There is
deliberately **no** operation to mark it complete or activate Idle until the
production model evaluator exists and independently certifies current fitness.

## Native-browser acceptance

Use the new CI workflow brain-revision-reevaluation-qa.yml. It runs
brain-revision-policy, brain-reevaluation-queue, checkpoint storage and
campaign-binding Jest tests, plus the genuine two-tab Chromium IndexedDB
harness tools/brain/verify-reevaluation-idb-browser.mjs.

The browser harness saves a real campaign-bound checkpoint, requests SIM
revision 9 to 10 re-evaluation, opens another tab to read it, advances
generations, rejects obsolete queued work, forces a competing checkpoint
write between preflight and the queue transaction, then validates real
IndexedDB CAS rejection, quarantine isolation and poisoned-row refusal.

## Developer re-evaluation executor (preview ABI only)

`src/systems/brain/brainReevaluationExecutor.js` consumes the pending request.
It is developer-scope: **no Idle wiring, no player UI, no training, no reward,
no production physics change.** Only the quarantined ABI
`phase0-linear27-preview-v0` (docs/brain/phase0-linear27-model-preview.md) is
runnable; its checkpoint brain must be exactly `{weights:[27 finite, |w|<=12]}`.
Every other ABI (including `brain-abi-1`, `draft-test-1`) is refused
fail-closed (`abi-not-approved-for-execution`) before any execution.

Contract of `runReevaluation({checkpoints,expectedCampaignId,currentSimRevision,
evaluationSetId,runEpisode,now,leaseMs,owner,signal})`:

1. **Gate.** `inspectCompatibility` (ABI/campaign), `inspectReevaluation`
   (ticket, checksum-verified active checkpoint) and a checkpoint re-read must
   all agree; the ticket must target the current SIM_REVISION.
2. **Claim.** One readwrite IndexedDB transaction (same store; IDB serialises
   them) re-checks ticket and checkpoint and writes a
   `reevaluation-lease` row (token, owner, expiry, attempt). A live lease, a
   `done` or a `failed` result for the same ticket refuses the claim, so two
   concurrent executors cannot run one request. An expired lease is reclaimable
   (attempt+1). The immutable ticket row is never rewritten.
3. **Execute.** The injected `runEpisode` (production SimWorld in
   `tools/lab/preview/linear27-reevaluation-runner.mjs`) runs each course of a
   frozen evaluation set under the current SIM_REVISION. No physics is
   re-implemented.
4. **Commit.** One transaction that requires the caller still holds the lease
   token and the ticket/checkpoint are unchanged writes `reevaluation-result`
   and deletes the lease. `done` carries SIM_REVISION, ABI id, evaluation-set
   id, brain SHA-256, per-course reports and a SHA-256 digest of those;
   `admission:'preview-non-production'`, `productionTrusted:false`. A runner
   exception records `failed` (no metrics, no digest). An abort or a crash
   writes nothing: the lease expires and the request is reclaimable; a zombie
   finishing after takeover gets `lease-lost` and writes nothing.
5. **Never fresh.** `inspectCompatibility` and the executor return
   `idle:'baseline', stats:'stale'` regardless; a preview result is not a
   trusted evaluation. `inspectReevaluationExecution` reports
   pending|leased|done|failed metadata.

Determinism: the digest covers only {executor ABI, SIM_REVISION, model ABI,
evaluation-set id, brain SHA-256, episode reports}. The same brain, revision and
set give the same digest (tested with a stub and with the real SimWorld).

Evaluation sets (frozen; any change needs a new id), from the Phase 0 linear27
held-out convention (`docs/lab/evidence/phase0-linear27-sim9-20261129.json`):
biomeMask 0, level 1, daily rule 2026-11-29, seeds
`phase0-independent-v2-20261128-heldout-01..N`.

| id | courses | ticks |
|---|---|---|
| `phase0-heldout4-t1200-v1` (default) | 4 | 1200 |
| `phase0-smoke2-t120-v1` (dev smoke/tests) | 2 | 120 |

Tests: `tests/brain/brain-reevaluation-executor.test.js` (stub runner, in-memory
IndexedDB double in `tests/brain/reevalTestKit.js`: claim races, lease expiry,
abort, supersession, ABI refusal, determinism) and
`brain-reevaluation-executor-real.test.js` (real SimWorld, 120 ticks). Run:
`npm test -- tests/brain/brain-reevaluation`.

**Still required to close #452:** the reviewed #24 production model ABI (the
preview ABI is not one); an Idle consumer with baseline fallback and the
eligibility rules that may turn a result into current fitness; a policy for
which evaluation set/tick budget is production-grade; real-device and native
Chromium IndexedDB acceptance of the claim/lease rows (the executor is tested
against an in-memory IDB double only); and independently trusted fitness bound
to campaign, ABI, SIM revision, checkpoint digest and generation. The executor
result alone authorizes no scores, idle rewards or historical physics support.

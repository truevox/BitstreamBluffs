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

**Still required to close #452:** The player-facing Lab/Idle training system
and reviewed #24 model ABI must consume pending requests, run the actual
policy on the new authoritative SIM, and bind independently trusted measured
fitness to the exact campaign, ABI, SIM revision, checkpoint digest and
generation. The request alone does not authorize scores, idle rewards, model
execution, or historical physics support.

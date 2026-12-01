# Phase 0 linear27 model preview

This is a developer-only preview, not the production model ABI or a runnable imported brain.

## Experimental wire contract

`tools/lab/preview/linear27-model-preview.mjs` offers developer-only export
of trusted experimental 27-weight arrays and quarantine preview of raw JSON
text or Uint8Array bytes. The format is `bsb-phase0-linear27-preview`,
version 0, current installed SIM_REVISION, and `phase0-linear27-preview-v0`.
The only observations are the actual nine Phase-0 features (bias, grounded,
speed, slope, hazardNear, dangerCloser, angleError, spin, airborne). Outputs
are exactly push, hop, tilt, each with nine finite weights in [-12,12].

It uses the existing #450 hostile JSON preflight to bound file size (2 MiB),
depth, total nodes and dangerous keys. It also requires exact canonical JSON,
which refuses ambiguous duplicate keys, alternate encodings, and extra fields.
Claims of scores, ownership, rewards, trusted training or verification are
never admitted. A positive result has immutable admission status
`quarantine-preview-only` plus shape/identity ONLY; no weights or runnable
policy are returned. There is no storage, network or gameplay integration.

## Evidence and acceptance boundary

The test suite roundtrips the actual frozen 27-weight Phase-0 model recorded
at `docs/lab/evidence/phase0-linear27-sim9-20261129.json`, checks stale
revision/ABI, wrong actions or dimensions, nonfinite and over-limit weights,
truncated/deep/oversize input, prototype-polluting keys, bad UTF-8 and 500
seeded malformed mutations. The exact-head GitHub hostile brain file workflow
now runs both the old preflight and this candidate preview suite.

Run: `npm test -- --runInBand tests/brain/brain-file-preflight.test.js tests/brain/phase0-linear27-model-preview.test.js`

Keep P0 #450 OPEN until #24 locks the final model/observation/action ABI,
strict general operator/tensor caps, actual trainer and checkpoint roundtrip,
player-facing import UX and the #454 two-minute learning/low-end Chromebook
acceptance. Importing a preview is not executing an AI or trusting fitness.
Early Access supports local file exchange, not public Brain Bazaar uploads.

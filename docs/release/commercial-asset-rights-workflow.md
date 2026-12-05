# P0 #448 — commercial media rights and Steam disclosure gate (evidence pending)

**This is NOT a legal-clearance opinion and it does NOT declare any asset
unlicensed.** Rights depend on actual source agreements and the owner's
contemporaneous evidence, not the fact that a file exists, a subscription was
paid, an audio clip is transformed, a SHA-256 matches, or the creator says they
own a track. No receipt, private source file, voice identity, customer data,
provider secret or billing record is committed to this public repository.

## Audited scope: two different distribution paths

1. **Published R2 melody release**: the actual `tools/pwa/build-pwa-release.mjs`
   pin points to `20261124-melody-only-748a0670`. Its signed-by-*hash*, NOT
   legally signed, local offline index SHA-256 is
   `a22dcf90efc2dfd58531efb6130acd7379e127b9e883252a266af91df4210ade`.
   That index groups **33 source song IDs** into **792 groups**, referencing
   **11,016 logical Ogg paths** across **lite and full variants**:
   **22,032 unique quality-tier/path encoded Ogg identities**. The catalog
   digest is pinned separately. Index identity prevents unnoticed music
   replacement; it supplies NO proof of rights or licensing.
2. **Git-tracked `public/` media**: **4,818 paths**, comprising **4,745 legacy
   Ogg files in four song-pack directories**, **12 MP3 review clips** and **61
   PNG/JPEG/SVG images**, including 32 song thumbnails. Four legacy pack roots
   are linked to the corresponding 33 R2 source-song IDs; 12 MP3 clips and all
   61 images receive separate reviewed entries. This represents Git-tracked
   files, not the media fetched on any particular PWA session. Git blob object
   IDs are **source-tree identities**; in sparse/LFS worktrees they are NOT a
   SHA-256 of the actual distributed audio bytes. Media outside these enumerated
   sources (including future external URLs, voice sources, new asset extensions
   and media embedded by tools or other platforms) still needs manual review.

The pinned catalog snapshot [`pinned-r2-song-catalog.json`](pinned-r2-song-catalog.json)
has an independently checked SHA-256 of
`08c10dded1561db09908fc53f926070a1a61aec5f8813acac9a89dcbef4709ad`.
Its **titles are included in each song review entry** so evidence can be
matched by human-readable names. Titles are identity metadata, not licensing.

The checked-in [`commercial-media-rights-review.json`](commercial-media-rights-review.json)
starts with **106 pending review entries**: 33 song families plus 73 standalone
media files. Both the Steam survey and final rights signoff are pending. No
value was inferred or populated from user identity, paid Kie.ai jobs, GBrain
history, or unverified copyright terms.

## Commands / outcomes

```bash
# Offline, reproducible, no download or authenticated account required.
node tools/release/commercial-rights-gate.mjs --audit
# Expected now: PASS_RIGHTS_INVENTORY, coverage=true, commercialReleaseReady=false.

# Required explicitly before any paid Steam or other commercial release.
node tools/release/commercial-rights-gate.mjs --require-clearance
# Expected now: exit 2, BLOCK_COMMERCIAL_RELEASE. Never bypass on publication.

npm test -- --runInBand tests/release/commercial-rights-gate.test.js
```

The `--generate-template` command exists ONLY for initializing a newly audited
register and uses exclusive creation (`wx`): it **refuses to overwrite** an
existing reviewed file. If source media changes, audit fails on song/asset IDs,
count or Git/R2 content digest; reconcile the new or removed file and review
its provenance, **not** simply copy a new hash over the old register. `--audit`
is kept non-blocking for unrelated player-facing game builds while every item
is still pending. The GitHub workflow runs coverage/tests on changed relevant
source and a manual `workflow_dispatch` can explicitly require clearance.

## Human review: source-level evidence needed

For each song, review original composition/lyrics and master creation dates,
contributors, source file, Suno or other model/provider, generation date,
applicable terms and plan eligibility at the **time of creation**, receipt or
license reference, later Kie.ai stems/derivatives and distribution/reuse rights.
For voice, include original performer consent and RVC/model/derivative rights.
For art and review clips, identify original creator and source license per file,
including AI generation versus hand-made/stock/composite provenance. Retain
private evidence in an owner-controlled vault; the public register stores only
an opaque `private-register:<identifier>` that points to that separately
verified record. No private account ID, receipt bytes or legal opinion belongs
in GitHub.

After a person actually reviews evidence, change an entry's `rightsStatus`
from `pending` to `cleared` only if commercial distribution is supported;
set `aiGenerated` to `yes` or `no` based on provenance, and set
`steamDisclosure` to `disclose` for AI-produced material or `not-applicable`
for non-AI material. Record the evidence reference, actual reviewer and date.
`replace`/`excluded` statuses **remain release-blocking** until the material
is removed from every commercial distribution surface and the inventory is
reconciled. No declaration of ownership is inferred from `evidenceRef` alone.

The separate `steamSurvey` fields are intentionally pending: review the
**current Steamworks Content Survey and required disclosures at actual
submission**, including pre-generated music, art and voice and any live
generation behavior. Voice inventory review must be explicit even if no
standalone voice file appears in `public/`: song vocals and embedded/remote
sources can still matter. Record the final independently checked survey
reference; then a real owner/reviewer adds `rightsSignoff` with reference to
the independently reviewed private evidence register. The software verifies
schema and coverage only; it CANNOT authenticate those assertions or resolve
legal questions. Steam policy and terms may change before launch.

## CI & release responsibility

The dedicated `.github/workflows/commercial-media-rights-qa.yml` verifies the
same pinned source inventory and exercises hostile/forged-entry tests at the
exact PR commit. A manually dispatched **commercial release gate** invokes
`--require-clearance`, failing until all 106 entries, Steam survey and final
human signoff are structurally complete. Any eventual Steam publish workflow
**MUST** depend on that strict command at its own exact artifact commit.
Until a real Steam publish job exists, there is no automatic enforcement at
Valve submission; never represent this CI audit alone as signed-off rights.

**Remaining P0 #448:** collect source and billing/license receipts, perform
legal/owner review, replace ambiguous items, verify external distribution
and all voice and image sources, complete true Steam disclosures, sign off
against the exact commercial package, and wire strict clearance into the
future actual publishing pipeline. Work was initiated by Gal Friday as an
engineering safeguard; no inferred owner decision or private receipt was
written into the register. [skip netlify]

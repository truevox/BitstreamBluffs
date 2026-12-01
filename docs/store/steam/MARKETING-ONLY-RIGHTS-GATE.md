# P0 #448 / #447 — Steam wishlist-only marketing media clearance boundary

**Current state: source inventory PASS, upload/submission BLOCKED.** This is
an auditable human review queue, **not legal advice, an owner attestation, or
proof that a Steamworks Content Survey has been submitted.** As of Nov 30,
2026, none of the original-logo/candidate files below has been individually
licensed/approved for final Steam upload by this ledger. Do not set review
flags true because the developer wrote a test, or because the image exists
in a repository.

## Strictly separate the two commercial gates

1. **Immediate Dec 31 wishlist page (#447):** Only the original visual logo
   and the actual FINAL screenshots/capsules selected for store publication
   need human marketing-use rights review, truthful gameplay descriptions,
   accurate Steam survey responses, and owner upload authorization.
   **Discarded/unselected candidate art does not require clearance.** No
   trailer is currently required; do not invent footage or claim an SDK.
2. **Later paid Steam build (#448):** All actually SHIPPED media including
   33 songs/stems/voice/art still needs its own full commercial review. The
   older `docs/release/commercial-media-rights-review.json` contains 106
   **pending** asset/family reviews plus global survey and rights-signoff;
   `node tools/release/commercial-rights-gate.mjs --require-clearance`
   still fails as it should. **Do not demand all those receipts merely to
   publish an accurate Coming Soon page with approved still images.**

## What the storefront queue covers TODAY

`docs/store/steam/marketing-rights-review.json` is a distinct small ledger
containing **28** currently present visual files and source SHA-256 values:

- 2 original-game SVG title logos from `public/assets/menu/`.
- 5 earlier staged/illustrative real Phaser/Matter screenshot candidates
  (not natural complete rides).
- 5 newer real nonteleported, scripted RunScene/Matter QA screenshots across
  Debutmont, Candy Cane Canyon, Sky Jellyfish Mountain, Underwater Mountain and
  Crystal Cavern. They show a TrickTracker-confirmed backflip, a live Daily Rule
  run and a real BSOD pursuit.
- 6 independently source-pinned supplemental real RunScene/Matter QA screenshots
  (the #592 cohort): a separate BSOD approach plus Space Mountain, Sky
  Jellyfish, Vertigo Vents, Underwater Mountain and Garbage Dump Glacier.
  These preserve their original producing-commit hashes; no retcon or claim of
  new source authority. All 11 current review screenshots are **scripted QA**,
  not human play, not a packaged Steam build, and not approved for upload.
- 4 original-candidate Steam capsule composites and 4 newer HUD-free clean
  cropped capsule drafts, plus **2** tiny 120×45 previews (which **must
  never** themselves be submitted).

The checker walks all current candidate PNG/JPEG/WebP/SVG/GIF files under the
store screenshot/capsule trees; added files make coverage fail until included
in a **new reviewed version** of the ledger. It independently verifies
original logotype SHA values, the separate screenshot/capsule upstream
manifests, image hashes, original capsule input paths, and false upstream
approval fields. The artwork is not declared AI-free: `aiOrigin:'unknown'` is
accurate until a human checks. Generated marketing composites are NOT genuine
gameplay screenshots. Media source hashes prove identity, **not ownership**.

The current v2 clean-capsule folder and all five varied screenshot candidates
and six supplemental diverse-biome screenshot candidates are included in
this 28-file inventory. Any additional source, replacement
image or final live screenshot set requires another inventory update. This is
desirable: new promotional assets cannot slide into a publication package
unnoticed.

## Owner answers recorded (2026-12-01)

Marvin (owner) supplied these answers; they are now reflected in
`marketing-rights-review.json`:

- **Tools:** every image, store asset and song was made with Claude, ChatGPT,
  Kie.ai or Suno. Songs were generated on the **Suno Pro** plan.
- **Rights:** the owner states they hold **full commercial rights** to every
  image and song in the project.
- **Maxi** (the soundtrack's singer and in-game Virtual Host) is a virtual
  female character. Her voice is **fully synthetic and not derived from any
  real person**.
- **Music sources:** the 33 song packs were taken from the owner's own YouTube
  uploads of their Suno songs (folder names carry those video IDs).
- **Content Survey answers:** pre-generated music **yes**, art **yes**, voice
  **yes**, store art **yes**; live-generated game content **no**. The Lab's
  "AI riders" are small learning programs trained on the game's own physics,
  not generative AI. Every candidate image is recorded as `aiOrigin: yes`.
- **What `aiOrigin: yes` means here:** AI-made game art appears in the image.
  It does **not** mean the image was generated. Authenticity is recorded
  separately. The 16 screenshots are genuine captures of the running game
  (`syntheticGameplay: false` in their screenshot manifests), made in
  scripted QA runs (`humanPlayed: false`). The capsules, logos and previews
  are composites or art, not screenshots.

Draft "describe your AI use" text for Steamworks (owner to confirm before submitting):

> Bitstream Bluffs was made by a solo developer working with AI tools. The
> game's code, visual art and store artwork were created with Claude, ChatGPT
> and Kie.ai, then selected, edited and assembled by the developer. The
> soundtrack, including the vocals of the game's virtual host and singer
> Maxi, was created with Suno; Maxi's voice is fully synthetic and not
> modelled on any real person. The game does not generate AI content while
> you play; the Lab's "AI riders" are small learning programs trained on the
> game's own physics, not generative AI. Every screenshot on this page is
> captured directly from the game itself. None are AI-generated, painted
> over or retouched. The capsule artwork is assembled from the game's own art.

Still open for the Dec 31 page (bookkeeping, not a doubt about the answers above):

- Submit the survey in Steamworks. Then set `aiDisclosureReviewed` and
  `matureContentReviewed` to true and add a `private-register:` reference.
- Choose the final 5 screenshots **only from the screenshot manifests**
  (`syntheticGameplay: false`), never capsule composites, so "captured from
  the actual game" stays true. Optional: recapture from your own play if you
  want to say "real play sessions"; today's captures are scripted runs.
- Pick the 4 capsules too. Mark all 9 final images cleared,
  selected and approved, with a `private-register:` reference to where you
  keep proof (for example the Suno Pro receipt).
- Add the owner sign-off record.

## Two intentionally different commands

```bash
# Pass only when every current source asset is accounted for, including
# unused/unapproved candidates; CI uses this one.
node tools/store/check-steam-marketing-rights.mjs --audit

# FAIL (exit 2) while final selected 5 screenshots, 4 capsules,
# their individual verified rights/approvals, Valve AI content survey,
# and owner signoff are not all supported by evidence.
node tools/store/check-steam-marketing-rights.mjs --require-storefront

# Entirely separate, later paid-game gate. Must stay RED for now.
node tools/release/commercial-rights-gate.mjs --require-clearance
```

The final gate expects at least **five selected screenshot assets and four
selected capsule assets**, with individual `rightsStatus:'cleared'`,
`ownerApproved:true`, reviewed-on date, reviewer attribution and a **private
receipt register reference**. Do not store license PDFs, private identities,
Steamworks credentials, tax records or contract text in public GitHub; only a
non-sensitive `private-register:<opaque-slug>` reference is accepted. All
unselected candidates can remain pending without blocking a wishlist page.
A separate final record must be marked `owner-approved-with-evidence`.

The actual Steamworks Content Survey is **not performed by this tool**.
The owner must review pre-generated game music, art, voice, store artwork,
live-generated content if any, mature content and submit the appropriate
true responses in Steamworks. These are **five separate pending fields** in
this ledger, not guessed "no" responses. The owner must validate the
current form before clicking submit. Only then add an opaque private evidence
reference and `aiDisclosureReviewed:true` / `matureContentReviewed:true`.
The backend cannot verify the private references; human signoff is always
mandatory and independent review still matters.

**No creator, contractor, rights holder, AI service, license or Steam
application ID has been inferred.** `rightsStatus` is pending, not
"unlicensed". Newly chosen art can be reviewed on the narrow timeline
without prematurely clearing the entire paid release media catalog.

## Valve rule source (recheck at publication)

- https://partner.steamgames.com/doc/store/assets/rules — base capsules may
  carry game artwork and its title/official subtitle, **not wishlist CTAs,
  prices, dates or other miscellaneous copy**. Review incidental source-image
  HUD/seed text as part of the actual art selection.
- https://partner.steamgames.com/doc/gettingstarted/contentsurvey — the
  Content Survey addresses pre-generated and live-generated AI content; a
  repository checklist is not a substitute for answering inside Steamworks.
- https://partner.steamgames.com/doc/store/coming_soon — a Coming Soon
  store page can go public before the paid playable build is complete,
  subject to real partner onboarding, store asset review and publication.

**Owner critical path independent of code:** Steamworks partner application,
identity/tax/bank review, $100 Steam Direct fee, App ID, real selection of
final logos/graphics/screenshots, marketing rights/disclosure approval and
Valve Coming Soon review. None is verified here and none is delegated to CI.
See `DEC-2026-WISHLIST-GOAL.md` and #447.

**Provenance:** Gal Friday engineering checklist, not a direct Marvin
approval. All tests are negative/consistency gates, not an attorney's opinion.
[skip netlify]

# Bitstream Bluffs — itch.io browser package

This is a **packaging-only** pre-alpha release path. It does not publish an
itch.io project, assert commercial rights, enable rewards/ads, or introduce
an offline multi-stem archive. Existing game logic and R2 music playback are
unchanged. Issue #603 tracks optional post-launch per-song ZIP caching.

## Build and QA

```sh
node tools/platform/build-itch-html5.mjs
node tools/platform/test-itch-html5-browser.mjs dist-itch
npm test -- --runInBand tests/platform/itch-package.test.js
```

Optional build-time environment variables:

- `BB_ITCH_PAGE_URL`: the itch.io project page URL. When set, it is included
  in the share text so pasted codes link back to the game page.
- `BB_POSTHOG_KEY`: the PostHog **public** project key. Analytics is a no-op
  without it. Never put a private or personal API key here.

Note: at the commit where this section was written, no source file in the
repository reads either variable, and no PostHog client is bundled. Confirm
against the current `src/` before relying on either one.

Outputs `dist-itch/` and `bitstream-bluffs-itch-html5.zip` (both ignored by
Git); `index.html` is at the **root** of the ZIP. The separate artifact build
uses `publicDir:false`, includes only gameplay art, icons and a tiny billboard
metadata stub, and excludes the ~468 MB local multi-stem music bank and private
music-review pages. Full 33-song playback fetches the existing HTTPS Cloudflare
R2 catalog and its OGG segments at runtime. If R2 is unavailable, the game
must remain playable but cannot play the remotely hosted soundtrack. Offline
PWA installation and music archive caching are **not** claimed for this ZIP.

The auditor checks itch.io's 1,000-file / 500 MB extracted / 200 MB per file /
240-character path limits and rejects source maps or stray original packs.
The browser smoke runs actual game code in a **nested-path iframe**, checks
relative asset loads and real R2 catalog discovery, starts a run, then blocks
R2 and proves the run still starts. A successful local test does **not** prove
the actual itch.io CDN iframe's storage, audio gesture and sandbox behavior.

## Publication gates (not yet performed)

- Resolve the rights and generative-AI disclosures in issue #448 before a
  public launch; ensure the storefront description and screenshots match the
  actual release.
- Upload the ZIP as an **HTML Game**, check “This file will be played in the
  browser”, and initially leave the project in Draft.
- Use an embedded iframe or click-to-launch fullscreen; test both desktop and
  mobile interaction, permission-to-play sound, touch/gamepad/keyboard, saves,
  ghost links, responsive canvas, fullscreen, and R2 music with real itch CDN
  headers. Confirm no 403s caused by subpath asset URLs.
- Publish only after explicit owner review. No automatic upload, payment or
  storefront submission is performed by this build command.

## Draft-page verification checklist (before Publish)

Run these on the **Draft** project page, in a real browser, before any
public Publish. A local test does not prove the itch.io CDN behaves the same.
Record each outcome (pass, fail, or the observed behavior) in the release notes.

- [ ] **Iframe origin:** open DevTools on the embedded game, note the iframe's
      `location.origin`, and check whether other itch games share it.
- [ ] **Save persists across reload** of the itch page.
- [ ] **Save survives uploading a NEW ZIP** (new upload ID). This is expected
      to persist if the origin is shared. Document the actual outcome.
- [ ] **Audio starts after the first click or tap**, not before.
- [ ] **Fullscreen button** works in the iframe.
- [ ] **EXPORT SAVE, ghost file and postcard downloads** work inside the iframe.
      The itch iframe must allow downloads.
- [ ] **The Museum opens** (popups must be allowed for the itch page).
- [ ] **Gamepad works** after focusing the game.
- [ ] **R2 music plays** from the itch origin (CORS allows it).
- [ ] **Keyboard arrows and space do not scroll the itch page** after clicking
      into the game.
- [ ] **Share buttons copy a paste code**, not a raw CDN URL.
- [ ] **DELETE ALL DATA does not affect another itch game's save.** Test with
      any other HTML5 itch game open in the same browser.
- [ ] **No requests to `i.ytimg.com`** in the Network tab.
- [ ] **Analytics is silent** when Settings → DATA → ANALYTICS is OFF or the
      browser sends Global Privacy Control: no PostHog requests. Applies only
      to builds that include analytics (see the environment variables above).

Official requirements: https://itch.io/docs/creators/html5

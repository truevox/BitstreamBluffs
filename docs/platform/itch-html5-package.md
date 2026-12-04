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
- `BB_POSTHOG_KEY`: overrides the PostHog **public** project key committed in
  `src/systems/analytics/config.js`; `off` compiles analytics out. Never put a
  private or personal API key here.

Both are read by `tools/platform/build-itch-html5.mjs` (Vite defines
`__BB_ITCH_PAGE_URL__` and `__BB_POSTHOG_KEY__`). posthog-js is a separate lazy
chunk that is only fetched when a key is present and analytics is enabled.
Analytics never sends from `localhost`, `127.*`, `*.local`, Netlify deploy
previews or branch deploys, the Vite dev server, or a WebDriver-controlled
browser, so local runs and CI stay silent.
The PostHog project uses its default IP handling: the ingestion server records
the request IP and may derive location, which the privacy page discloses.
**Discard client IP data** is an optional stricter project setting: GeoIP and
bot detection can still process the IP before it is discarded from events.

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

## Embed behavior (itch iframe)

- The build sets `BB_HIDE_QA_HOOK=1` (no `window.__bbGame` unless `?qa=1`), refuses `BB_INCLUDE_TOOLS=1`, ships
  `music/thumbnails/` (no YouTube fallback) and defines `__BB_SHARE_MODE__='code'`. Optional build env:
  `BB_ITCH_PAGE_URL` (included in share text) and `BB_POSTHOG_KEY` (overrides the committed key, or `off`).
- itch cannot pass a hash/query into the iframe, so ghost and postcard sharing copies text instead of a link:
  `Ride my ghost in Bitstream Bluffs! <page>` / `In the game: MORE → ENTER SEED → OPEN GHOST LINK, then paste:` / code.
- The splash watchdog keys off `window.__bbBooted` (set by `src/main.js`), not the hidden QA hook.
- `npm run test:itch` serves host and game from different sites with itch's `allow=` list and fails on any
  outbound host other than the R2 music host. It runs on `localhost`/`127.0.0.1`, where analytics never sends.
  Set `CHROMIUM_EXECUTABLE` if Playwright's own Chromium is not installed.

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
- [ ] **Analytics arrives:** play one run, then check PostHog's Activity
      page for `$pageview`, `run_start` and `run_end` from the itch origin.
- [ ] **Analytics is silent** when Settings → DATA → ANALYTICS is OFF: no
      PostHog requests in the Network tab.

Official requirements: https://itch.io/docs/creators/html5

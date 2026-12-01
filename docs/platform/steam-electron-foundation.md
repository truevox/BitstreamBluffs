# #442 — Secure Electron desktop shell, first P0 slice

The desktop entrypoint is `desktop/main.cjs`, deliberately kept separate from
web `src/main.js`. There is **no general preload bridge or IPC**: the only exception is the
reviewed 3-channel native-save bridge from P0 #443 (see
`steam-native-file-save-foundation.md`). The existing `REG.PLATFORM` Steam adapter remains
**UNAVAILABLE**. This shell neither charges money nor grants a Steam ownership,
Verified run, in-game purchase, reward, or trusted entitlement.

## What is proven

- Electron 45.5.0 runs the real Vite-compiled game from `app://game/` on Linux
  under `contextIsolation:true`, `nodeIntegration:false`, `sandbox:true`,
  `webSecurity:true`, without a renderer Node bridge (only the #443 `bbNativeSave` preload API).
- `app` is a registered secure standard scheme with `corsEnabled:true`
  (Electron's 2026 custom-scheme CORS advisory), no CSP bypass; strict CSP on
  HTML. All `app://game` assets are streamed from strictly admitted files in
  `dist/`. No URL or symlink can traverse outside the build, and no Electron
  `file://` exception weakens the renderer network policy.
- Explicit deny-by-default permission requests, window creation, webviews and
  top-level navigation. The only permitted external GET source is the game's
  known owned original-music CDN path; scripts cannot be sourced remotely.
- **One external-link exception** (`desktop/externalLinks.cjs`): every
  window-open request is still denied. Only the exact `MAXI_SOUNDTRACK_URL`
  (Maxi's YouTube soundtrack playlist, opened from the Music Library) is
  handed to the system browser via `shell.openExternal`. Lookalike URLs, other
  schemes and extra parameters are refused. QA stubs the opener and asserts
  the URL reaches it exactly once.
- Built game starts a real RunScene in Linux virtual-display QA. The same
  end-to-end boot succeeds with Chromium **offline network emulation enabled
  before launch**. QA uses a disposable Chromium user-data profile and
  attempts an outside-asset fetch and remote popup, both denied.

## Repeatable gates

```sh
npm ci
npm run build
npm --prefix desktop ci
npm --prefix desktop test
cd desktop
xvfb-run -a ./node_modules/.bin/electron . --bsb-desktop-qa --bsb-offline-qa \
  --use-gl=angle --use-angle=swiftshader --enable-webgl --enable-unsafe-swiftshader
```

The software renderer flags in the **QA command** are for headless Linux only,
not production. The shell has **no `--no-sandbox` fallback**. On GitHub-hosted Ubuntu,
user namespaces are restricted; CI explicitly configures Electron's bundled
`chrome-sandbox` helper as root-owned with mode `4755` and asserts it before
launching (the first real CI run failed correctly without this step). This
CI-only privileged helper setup is not an installer/distribution proof. Linux
installers must use a reviewed sandbox setup appropriate to the target. The GitHub
`desktop-security` job repeats the security tests and an actual offline boot
on desktop/adapter/entrypoint changes. Before a Steam release candidate, invoke
`workflow_dispatch` against the exact release head to catch unrelated game
changes without running an Electron download on every gameplay PR.
The app's real profile location belongs to Electron; QA uses a disposable one.

## Still open / explicitly not a Steam release

- **#443:** Native file saves, atomic writes, backups, Steam Cloud conflicts,
  export/import and failure recovery. Current renderer stores local data as
  browser data; Electron persistence is not Steam Cloud or a crash proof.
- **#442:** Steamworks runtime, ownership, release signing, distributable
  installers/AppImage/Steam Depot packaging, updater, store build review,
  controller and fullscreen hardware QA on Linux, Windows and Steam Deck,
  physically tested offline install and restart/recovery. The `desktop/`
  package is a **development shell**, not a packaged shipping app.
- All song assets are currently on the separately hosted original-music CDN.
  Offline **gameplay** boot has been demonstrated; **complete offline music**
  has not. The Steam build needs a license-approved bundled-audio inventory or
  another verified offline plan before release.
- The approved owner policy remains paid, ad-free Steam Early Access with no
  microtransactions. No Steam purchase, SDK, local entitlement or player-facing
  monetization is enabled by this work.

References: https://www.electronjs.org/docs/latest/tutorial/security,
https://www.electronjs.org/docs/latest/api/protocol.

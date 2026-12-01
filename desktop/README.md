# Bitstream Bluffs desktop shell — NOT a Steam release

Requires the sibling `../dist` game build. Run `npm ci` in the game root,
`npm run build`, then `npm ci && npm start` inside `desktop/`.

`npm test` checks the local URL/asset admission, symlink/path traversal,
CSP, allowed network destinations and streamed response integrity.
`npm run smoke -- --bsb-offline-qa --use-gl=angle --use-angle=swiftshader
--enable-webgl --enable-unsafe-swiftshader` runs the real Electron window under
an Xvfb virtual display on Linux. Do **not** use `--no-sandbox` to hide failed
security QA. Smoke mode creates and deletes a disposable profile.

This is a first P0 #442 technical gate: it intentionally has no native IPC beyond the
three-channel `bbNativeSave` bridge (`preload.cjs`/`saveBridge.cjs`, #443),
no Steamworks, Steam Cloud, signing or real-money features. See
`../docs/platform/steam-electron-foundation.md` for shipped-vs-unshipped scope.

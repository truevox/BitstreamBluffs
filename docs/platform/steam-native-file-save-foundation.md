# P0 #443 — Steam Cloud-ready native file substrate (not yet active)

This is **phase 1** of #443, stacked on #442's secure Electron shell.
`desktop/nativeSaveStore.cjs` is a platform-*local backend*, not yet called
by the production Phaser game or an Electron IPC endpoint. Current browser
`SaveStore` and Lab checkpoints are unchanged. It is **not Steamworks,
Steam Cloud sync, or a player-facing export/import UI**. No verified score,
wallet/Shard entitlement, human identity, or purchase authority comes from
local file bytes or checksums.

## Explicit local layout

`createNativeSaveStore(app.getPath('userData'))` uses **no caller-supplied
paths** and only two supported slots: `game` and `lab`.

- `<userData>/cloud-v1/game.bsb` and `lab.bsb`: exact candidate files for a
  later Steam Auto-Cloud configuration. The Steamworks Cloud root must be
  explicitly configured to sync only `cloud-v1/*.bsb`, and must be confirmed
  on Windows/Linux and Steam Deck *before* release. This code DOES NOT enable
  any Steam Cloud synchronization itself.
- `<userData>/local-recovery-v1/`: prior known-good file, quarantined
  replaced/corrupt copies, and lock files. Do **not** configure this directory
  for Auto-Cloud. Do not configure wildcard sync across all userData.
- No auto conversion from IndexedDB to file bytes: ordinary web saves remain
  fully functional, and upgrading Steam needs explicit reviewed migration
  preserving originals. This avoids losing current player data.

File format `bsb-file-v1`: canonical UTF-8 JSON containing a version, random
revision UUID, generation, parent revision, payload byte count, SHA-256 digest
and base64 UTF-8 payload. Max payload 32 MiB; max encoded file 45 MiB.
The parser rejects noncanonical/duplicate-key JSON, invalid UTF-8, malformed
base64, mismatched hashes, symlinked files, oversize and unknown formats.
The format checks **byte integrity**, not the semantic validity of the
saved-game or brain schema. A future caller MUST independently validate game
or model content before use.

## Atomicity and refusal rules

1. Caller first reads the slot to obtain its current `token` (SHA-256 of the
   full file bytes). Initial state is `absent`.
2. Save/export/import are **not unconditional overwrites**. `write(slot,
   payload,{expectedToken})` requires the exact last-observed token, including
   `absent` for first write. Invalid keys or absent tokens fail closed.
3. Same-device concurrent writers contend on a per-slot OS-exclusive lock.
   Lock is never stolen automatically. After abrupt app death an abandoned
   lock needs separately reviewed/manual recovery, not an unsafe PID guess.
4. A valid previous primary is written to a separately fsynced local backup,
   then the new file is created privately using `wx`, fsynced and renamed over
   the primary on the **same filesystem**, followed by directory fsync on
   supporting POSIX systems. Windows directory fsync may not be supported;
   physical Windows crash/durability remains UNTESTED. An injected failure
   before rename preserves the complete previous primary.
5. Re-read the primary before replacing it and refuse a mismatched token.
   This detects a Steam-synced replacement that arrived before that check.
   **This does not eliminate the final recheck→rename race** if Steam edits
   the file concurrently; Steamworks lifecycle conflict UX and/or stronger
   coordination must handle that before integration.
6. No corrupt primary or corrupt backup is silently discarded. `readBackup`
   explicitly discovers recovery. `restoreBackup(slot,{expectedToken})` is an
   explicit, token-checked action; it quarantines original primary bytes
   before restoring previously validated bytes under a new revision. There
   is no auto-restore and no deletion of originals on import preview.
7. `exportBytes` returns the exact canonical file, `inspectImport` only
   validates and previews, and `importBytes` creates a new local revision only
   with an explicit current token. A valid imported file remains **untrusted
   game content** until the future strict SaveStore/brain parser approves it.

## Verified automated evidence

`node --test desktop/tests/nativeSaveStore.test.cjs` tests first/second
writes, UTF-8 roundtrip, stale compare-and-swap, interrupted temp cleanup,
real process **SIGKILL** between fsync and rename (with visible leftover
lock/temp), simulated two-device file sync replacement, backup corruption,
explicit recovery/quarantine, byte-exact export and guarded import, invalid
slots/symlinks, intentionally falsified client score and entitlements,
and an external-file replacement during write preparation. Runs in the
separate `desktop-native-save-qa` GitHub workflow on Linux without Electron.

**Not proven:** actual Steam Auto-Cloud integration, simultaneous online Steam
sessions/conflict dialogs, Steam offline→online reconciliation, browser
IndexedDB migration, full save/brain schema compatibility, seamless UI,
real device power loss, Windows/Deck fsync behavior, or Steam-distributed
install/recovery. Keep #443 open for those requirements; #442 secure desktop
shell is a separate prerequisite PR. Use Valve's current Cloud docs:
https://partner.steamgames.com/doc/features/cloud .

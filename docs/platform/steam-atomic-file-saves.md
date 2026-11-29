# P0 #443: Steam atomic file saves, first main-process foundation

**Status: implemented and tested as an isolated Node/Electron main-process library, NOT wired to the game renderer, Electron preload/IPC, Steamworks or a player's Steam Cloud account.** The existing `src/platform/adapter.js` Steam target intentionally remains `unavailable`; its storage contract is UTF-8 but has no revision field. Do not switch it to claim real durability before secure IPC, player-state migration, Steam Cloud configuration, desktop boot/restart and recovery QA have passed.

Source: `desktop/storage/atomicFileSaves.cjs` (CommonJS and Node built-ins only; never bundle into Vite/renderer). Tests: `node --test desktop/tests/atomicFileSaves.test.cjs`. CI: `steam-atomic-file-save-qa.yml` (Windows, Linux, macOS).

## Strong guarantees within one device / quiescent Steam Cloud

- Every save has a **bounded, versioned UTF-8 envelope**: `format=bb.steam-file-save`, `version=1`, logical key, fresh random revision, parent revision, device identity, byte length, SHA-256 content checksum and value. **A checksum rejects accidental corruption; it is NOT an authenticity signature or proof of ranked/Verified eligibility.** The file stores the same UTF-8 string semantics the platform adapter will eventually consume, but does not yet migrate IndexedDB/browser-profile state.
- File basename is a deterministic SHA-256 of the logical key, no path traversal or key leak in filenames. The **caller**, after authentic Steam identity, must supply a per-user absolute private directory and stable, non-secret device ID. The module creates it with Unix 0700 mode when possible. Rejects symbolic-link primary files and invalid keys. Value max configurable, 64 MiB default hard cap (not endorsement of that size for frequent Steam Cloud sync).
- **Optimistic concurrency:** `write(key,value,{expectedRevision})` always requires the revision last read, or `null` for create-only. A different local/current revision returns `conflict` rather than overwriting player progress. A per-file `wx` lock serializes local concurrent writer processes. An orphan lock must be **explicitly** cleared only after five minutes and OS confirms its owner PID is gone. Never auto-steal a live slow writer.
- **Atomic replace:** write and fsync random temporary file in same directory, write and fsync a backup temp of the old good save, rename backup atomically, rename new current atomically, sync directory (where supported), then read back the **exact new revision**. Before final rename, the old current remains complete; after rename, the new complete save exists and the old version is preserved in `.bak`. Failure before current rename never deletes the previous save; abandoned temps are excluded from Steam Cloud patterns.
- **Explicit recovery:** corrupt current or missing current with valid backup returns `needs-recovery` with backup revision; it does NOT silently load backup. `recoverBackup(key,{confirm:true})` copies and fsyncs the old primary to `.before-recovery-*` before atomically replacing it with the validated backup, leaving a provenance trail. If directory fsync fails **after rename**, return `durability-unconfirmed` / `recovery-durability-unconfirmed` and the committed revision: *the call may have changed the save and must not be retried as if it failed before writing.* On Windows where directory fsync is unavailable, `ok:true,directorySynced:false` means the write was accepted but full crash durability is **not proven**.
- **Offline/second-device conflicts:** `exportPortable` yields a validated, versioned byte envelope. `inspectImport` returns `new` / `identical` / `conflict`, including content disagreements even with a reused revision. `importPortable` refuses a differing local revision without an **explicit `confirmReplace:true`**, while CAS still checks `expectedRevision` and retains the overwritten local save in `.bak`. A confirmed import creates a new local revision with `importedFrom` origin recorded. No remote import changes existing local state automatically.

## Critical Steam Cloud integration boundary (still P0, not solved here)

Steam's [Steam Cloud documentation](https://partner.steamgames.com/doc/features/cloud) says **Auto-Cloud synchronizes matching files before and after sessions**, and Steam Cloud's in-session/dynamic sync can update files while the app runs. This local lock protects only local processes. **It cannot atomically CAS against a competing Steam Cloud download replacing the same file between validation and rename.** The future main-process Steam adapter must quiesce/detect dynamic sync, make a *separate* unsynced backup of both local and remote revisions before conflict resolution, and show the user an explicit choose-local/choose-cloud/keep-both screen. Steam's own conflict UI alone is not sufficient evidence of game-level safe merging. No unconditional last-writer-wins.

Recommended Auto-Cloud setup **for owner/Steamworks review, not live configuration**:

- Save under an authenticated **SteamID-specific directory**. Never trust renderer-supplied SteamIDs. Use Steam Auto-Cloud `Subdirectory` expansion `{64BitSteamID}` and `Pattern=*.json`; ensure the Cloud root is mapped correctly via Steamworks **Root Overrides** for Linux/SteamOS and macOS (Valve recommends cross-platform syncing even if initial build is single-OS). *The Electron app must actually write at that configured path; no path is approved yet.*
- `*.json` syncs only current envelopes; `.json.bak`, `.json.lock`, `.json.tmp-*`, and `.before-recovery-*` are intentionally local-only recovery and serialization artifacts. Store cloud and local backups **outside** any configured wildcard that matches them. Never use pattern `*` for the save directory. Consider a second offline/manual export for disaster recovery.
- Steam Cloud is neither enabled nor tested for this project. **Two distinct Steam-client machines, separate user accounts and at least one real offline/reconnect conflict** must pass, including Steam's real cloud pre/post-session synchronization and any dynamic sync callbacks. File permissions, Windows/Steam Deck paths, Steam Cloud quota, large checkpoint size and network conflicts require physical verification. Steam Cloud can be disabled by a user.
- Snapshots containing existing `SaveStore`, `LocalSuspendSlot` or Lab learned checkpoints require their own schema/lifecycle-specific adapter migration. A local save is **not** a server-authorized shard wallet, trusted Verified run, a purchased Steam entitlement, or an identity proof. Do not co-mingle ranked and tool-assisted evidence.

## Usage (Electron main ONLY, illustrative; not wired)

```js
const {createAtomicFileSaveStore}=require('./storage/atomicFileSaves.cjs');
const saves=createAtomicFileSaveStore({directory:perSteamUserSavesDirectory,deviceId:localNonsecretDeviceID});
const current=await saves.read('profile/progression');
if(current.ok){
 const result=await saves.write('profile/progression',jsonString,
  {expectedRevision:current.revision}); // null if the file was missing
 // Always check result.ok, result.directorySynced and conflict/uncertain codes.
}
```

**Do not instantiate this from a browser renderer.** #442 must eventually build a narrowly scoped, context-isolated, permission-checked main-process bridge and test it. This code is deliberately not a general read/write filesystem API or a Steamworks entitlement feature.

## QA checklist for the integration PR

1. Main-process directory bound to authenticated Steam account and Steam Cloud Root Overrides; renderer cannot choose arbitrary paths or return privileged handles.
2. Migrate existing browser profile/suspend saves with origin and explicit confirmation; recover after crash, quota denial, bad profile, damaged save or unsupported schema.
3. Two machines edit offline; on reconnect preserve both copies, display source, don't auto-choose a winner. Try same-revision/different-payload hostile conflict and simulated interleaved cloud edits.
4. Confirm `file+rename` and directory fsync semantics on Windows/Linux/macOS/Steam Deck; simulate power loss between each fsync/rename stage, including ambiguous post-rename errors.
5. Review actual enabled Steam Auto-Cloud paths and file masks; confirm `.bak` and temp files never enter cloud, no accidental machine-specific settings.
6. Run Electron startup/restart and offline gameplay for an exact release head, Steam Client on real machines and full CI before representing #443 as complete. No Steam Cloud badge in the store before proof.

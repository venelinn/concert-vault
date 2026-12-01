---
description: "Tasks for spec 003: TV plays from the NAS without the Mac"
---

# Tasks: TV plays from the NAS without the Mac

**Input**: `specs/003-tv-nas-playback/` (plan.md, spec.md, research.md N1–N10, data-model.md,
contracts/nas-snapshot.md, quickstart.md, phase0-results.md)

**Tests**: only for `src/lib/tvsync/**` (`node --test`, owner request); TV app checked with Gradle
lint and the quickstart on the real NAS and TV.

**Paths**: Mac code in `src/`, tests in `tests/unit/`, TV code in
`tv/app/src/main/kotlin/app/concertvault/tv/` (written `tv/…/` below).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: US1–US5 from spec.md

---

## Phase 1: Setup (Phase 0 spike, done)

- [X] T001 (Phase 0a, superseded by SMB) Enable WebDAV on the DS118, create user `concertvault-tv` and share `ConcertVaultTV`; run the
  WebDAV checks and record them in `specs/003-tv-nas-playback/phase0-results.md` (quickstart §1–2)
- [X] T002 NAS playback test on the TV (Settings → Tests) playing a file straight from the NAS with
  Basic auth in `tv/…/ui/NasTestScreen.kt`, `Screen.Player(nasHeaders)` in `tv/…/App.kt`, `headers`
  parameter in `tv/…/player/PlayerScreen.kt`
- [X] T003 Disable text tracks in `tv/…/player/PlayerFactory.kt` (Media3 1.9.0 MKV/PGS crash,
  phase0-results.md)

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: the snapshot exists on the NAS and the TV can fetch it; nothing user-visible yet.

### Mac

- [X] T004 [P] NAS location mapping in `src/lib/tvsync/nas-paths.ts`: parse `mount` output for `smbfs`
  mounts and map an absolute Mac path to `"<share>/<path>"` or `null` (research N2); function
  `nasLocation(path, mounts)` plus `readMounts()` (runs `/sbin/mount`)
- [X] T005 [P] Tests in `tests/unit/tvsync-nas-paths.test.ts`: `//user@nas._smb._tcp.local/disk on
  /Volumes/disk (smbfs…)` maps `/Volumes/disk/Music Video/HD/x.mkv` → `disk/Music Video/HD/x.mkv`;
  local disks (`hfs`, `apfs`) → `null`; mount points with spaces; longest mount point wins
- [X] T006 Snapshot builder in `src/lib/tvsync/snapshot.ts`: `buildCatalog(db, mounts)` returning the
  catalog JSON of contracts/nas-snapshot.md (concerts as spec 002 `ConcertDetail` via
  `src/lib/tv/catalog.ts` `loadDetail`, `playlist[].location` instead of `url`, `poster`/`backdrop`/
  `logo` as `art/<id>-<version>-<size>.jpg`, browse fields `addedAt`, `sortDate`, `sortArtist`,
  `artistKey`, `genres`, `searchText`; `genres`, `featuredId`, web home shelves except continue and
  my-list from `src/lib/shelves/home.ts`), plus the list of art and preview files it references with
  their source paths in the data directory
- [X] T007 Forbidden-content scan in `src/lib/tvsync/scan.ts`: `findLeaks(json, sources)` returns any
  string containing a source path, `/Volumes/`, a source name, or a key named like a secret
  (`token`, `apiKey`, `password`, `notes`) (SC-007, contract "MUST NOT contain")
- [X] T008 Publisher in `src/lib/tvsync/publish.ts`: `publish(db, folder)` writes missing `art/`,
  `thumbs/` and `catalog-<sha256-16>.json` files, then `manifest.json.tmp` → rename `manifest.json`,
  then deletes files referenced by neither the new nor the previous manifest (contract "Publish
  order"); refuses to publish when `findLeaks` finds anything; writes only inside `folder` (FR-006,
  FR-007); returns `{ version, concerts, files }`
- [X] T009 [P] Tests in `tests/unit/tvsync-publish.test.ts` (temp folders, fixture DB as in
  `tests/unit/tv-present.test.ts`): manifest written last and lists every file; second publish with no
  change writes nothing new; old files pruned only after the manifest switch; nothing written outside
  the folder; catalog never contains the source path, source name or notes; a concert on a non-SMB
  source has `location: null`
- [X] T010 Settings keys `nas_publish` and `nas_sync_folder` (data-model.md Settings) in
  `src/lib/db/settings.ts`, excluded from export and the published web snapshot like other local-only
  settings (check `src/lib/backup/export.ts`, `src/lib/publish/sanitize.ts`)

### TV

- [X] T011 `CatalogSource` interface in `tv/…/data/CatalogSource.kt` with the calls screens use today
  (home, browse, search, concert, setInMyList, reportProgress, clearProgress, markWatched, image URL,
  media URL + headers, preview URL) and `MacSource` in `tv/…/data/MacSource.kt` wrapping the existing
  `Api` unchanged (research N7)
- [X] T012 Switch screens and `tv/…/App.kt` from `backend.api` to `CatalogSource` (done by making `Api` implement it: screens and player unchanged) (images in
  `ui/Rail.kt`, `ui/PosterCard.kt`, `ui/ConcertScreen.kt`, `ui/Bits.kt`, `ui/HomeScreen.kt`; media in
  `player/PlayerScreen.kt`); behaviour with the Mac identical to today
- [X] T013 Snapshot store and sync in `tv/…/data/nas/SnapshotStore.kt`: GET `manifest.json` via
  `NasClient`, download missing files into `files/nas/staging/`, switch to `current/` in one rename,
  delete unlisted files, keep the previous copy on any failure, ignore unknown `format`
  (research N4, data-model.md "Local snapshot"); add `get(path)` (file download) to
  `tv/…/data/nas/NasClient.kt`
- [X] T014 Snapshot models in `tv/…/data/nas/SnapshotModels.kt` (`Manifest`, `NasCatalog`,
  `ConcertNas` with `PlayableFile.location`, `previews`) matching contracts/nas-snapshot.md

**Checkpoint**: "Update TV copy" on the Mac (after T018) produces a snapshot; the TV can sync it.

---

## Phase 3: User Story 1 — Watch a concert with the Mac switched off (P1) 🎯 MVP

**Goal**: browse and play from the TV's copy and the NAS with the Mac off.
**Independent test**: quickstart §4 (sync once, shut the Mac down, browse, play, seek, resume).

- [X] T015 [US1] `NasSource` in `tv/…/data/nas/NasSource.kt`: home (featured, Continue watching and
  My list computed from the catalog, the published shelves), Concerts browse (genre, sort, My list,
  group per `artistKey`, same as `src/lib/tv/browse.ts` `railsOf`), search (normalized words against
  `searchText`, contract "TV-side behaviour"), concert detail, image URIs from local files, media URL
  `NasClient.url(location)` + Basic header; `location == null` → unavailable "not on the NAS"
- [X] T016 [US1] Pick the source in `tv/…/App.kt`: NAS when a NAS connection is saved and a snapshot is
  synced (route setting comes in US5), start sync on launch, Home from the local copy within 3 s
  (SC-004); show "Syncing…" only on the very first sync
- [X] T017 [US1] Player from the NAS in `tv/…/player/PlayerScreen.kt`: progress saved locally through
  `NasSource` (no Mac calls); errors "Can't reach the NAS" vs file errors; never treat a NAS 401 as
  Mac unpairing (as in T002)

**Checkpoint**: MVP: with a snapshot published once, the TV works with the Mac off.

---

## Phase 4: User Story 2 — New and fixed concerts reach the TV on their own (P1)

**Goal**: publishing follows catalog changes; the TV picks them up.
**Independent test**: quickstart §3 (Update TV copy; a fix appears on the TV within a minute).

- [X] T018 [US2] Publish loop in `src/lib/tvsync/loop.ts` started from `instrumentation.ts` (Node
  runtime only, once per process via `globalThis`): every 60 s while `nas_publish` is on, build the
  catalog, publish when its hash or file list changed, keep the in-memory status (data-model.md
  "Publish status"); `publishNow()` for the button; never two runs at once (research N5)
- [ ] T019 [US2] Song previews for the snapshot in `src/lib/tvsync/loop.ts`: queue missing
  `thumbs/<fileId>-<second>.jpg` (seconds from the same rule as the TV's `previewSecond`, ported to
  `src/lib/tvsync/preview-second.ts`) through `src/lib/tv/thumbs.ts`, at most 100 per run
- [ ] T020 [P] [US2] Tests for `preview-second.ts` in `tests/unit/tvsync-preview-second.test.ts`
  against the TV's rule (`tv/…/data/Setlist.kt` `previewSecond`): ≤ 15 s into the song, never past
  its end
- [X] T021 [US2] Server actions in `src/actions/tvsync.ts` (save sync folder, publish on/off,
  "Update TV copy", read status); folder must be inside an SMB mount (`nas-paths.ts`), else a clear
  error
- [X] T022 [US2] "NAS" group in Settings → TV (`src/app/settings/tv/page.tsx` + a small client
  component under `src/components/NasPublish/`): sync folder, Publish switch, last publish time,
  concerts/files, error, "Update TV copy" (FR-001, FR-002, FR-008); copy in `messages/en.json`;
  frontend-rules apply
- [X] T023 [US2] TV periodic sync in `tv/…/data/nas/SnapshotStore.kt` + `tv/…/App.kt`: check every
  15 min while the app is open and on "Sync now"; switch the catalog in place without leaving the
  current screen (FR-011)

**Checkpoint**: edits on the Mac reach the TV without any extra step.

---

## Phase 5: User Story 3 — My list and progress from the TV come back to the Mac (P2)

**Goal**: viewing changes made on the TV with the Mac off end up in the catalog.
**Independent test**: quickstart §5.

- [X] T024 [US3] Tables `viewing_removal` (one row per concert: `list_removed_at`, `progress_removed_at`) and `nas_device` (data-model.md `viewing_removal.concert_id`,
  `.kind`, `.removed_at`, stored as two columns; `nas_device.id`, `.name`, `.merged_through`, `.last_change_at`) in
  `src/lib/db/schema.ts`; record removals in `removeFromList` (`src/lib/db/watchlist.ts`) and
  `clearProgress` (`src/lib/db/progress.ts`)
- [X] T025 [US3] Merge in `src/lib/tvsync/merge.ts`: read `viewing/*.json` (contract "viewing file"),
  apply changes newer than `nas_device.merged_through`, newest wins against current values and
  `viewing_removal`, skip unknown concerts/kinds/malformed files, update `nas_device`; run at the start
  of every loop tick (T018); put `merged` watermarks in the manifest (T008)
- [X] T026 [P] [US3] Tests in `tests/unit/tvsync-merge.test.ts`: add/remove/progress/watched/clear;
  a TV change older than a Mac removal is ignored; a newer one wins; watermark makes a second merge a
  no-op; two devices; malformed file skipped; the 20-mixed-changes case of SC-006
- [X] T027 [US3] Viewing log on the TV in `tv/…/data/nas/ViewingLog.kt`: append changes locally at
  once, upload `viewing/<deviceId>.json` (PUT `.tmp`, MOVE `Overwrite: T`), retry on the next sync
  when the NAS is unreachable, drop changes at or before `manifest.merged[deviceId]`; add `put`/`move`
  to `NasClient`; `deviceId` made once in `tv/…/data/Settings.kt` (data-model.md Connection settings
  `deviceId`)
- [X] T028 [US3] `NasSource` applies the TV's unmerged changes over the catalog (My list, Continue
  watching, resume position, watched) so they show at once

**Checkpoint**: one shared viewing history across Mac and TVs.

---

## Phase 6: User Story 4 — One-time setup on the TV (P2)

**Goal**: connect a TV to the NAS once; manage it in Settings → Connection.
**Independent test**: quickstart §4.1 and §6.1, §6.3.

- [X] T029 [US4] Saved NAS connection (data-model.md Connection settings `nasAddress`, `nasUser`,
  `nasPassword`, `syncFolder`) in `tv/…/data/Settings.kt`; `NasClient.check()` (one PROPFIND, never
  retried) in `tv/…/data/nas/NasClient.kt`
- [X] T030 [US4] Settings with sections and Connection (NAS row with status, Mac row, Unpair) in
  `tv/…/ui/SettingsScreen.kt`; add/edit form with "Save and test" and Remove in
  `tv/…/ui/NasConnectionScreen.kt` (research N8)
- [ ] T031 [US4] Connection rows show last sync time and result and offer "Sync now" (after T023);
  "Remove" also deletes the local copy (`files/nas/`) and the viewing log (FR-015)
- [ ] T032 [US4] First-run flow in `tv/…/ui/ConnectScreen.kt`: offer "Connect to the NAS" next to
  "Pair with the Mac", so a new TV can start with the NAS only

---

## Phase 7: User Story 5 — The Mac-served route still works (P3)

**Goal**: either route, switchable.
**Independent test**: quickstart §6.2.

- [ ] T033 [US5] Route setting (data-model.md Connection settings `route`) in `tv/…/data/Settings.kt`
  and a "Use" choice (NAS / Mac) in Connection, applied at once by `tv/…/App.kt` (FR-016)
- [ ] T034 [US5] With the Mac route chosen, everything behaves as spec 002 (`MacSource`); check
  quickstart §6.2

---

## Phase 8: Polish & cross-cutting

- [ ] T035 [P] Edge cases from spec.md: NAS down while browsing, sync interrupted, publish during sync,
  removed concert, renamed share; messages in `tv/…/res/values/strings.xml`
- [ ] T036 [P] Docs: README (NAS setup, publishing, TV connection), `specs/003-tv-nas-playback/quickstart.md`
  with anything learned, CLAUDE.md notes for `src/lib/tvsync`
- [ ] T037 Remove the NAS playback test from Tests once US1 plays real concerts (or keep it as a
  diagnostic, owner's choice)
- [ ] T038 Run quickstart §3–§6 end to end on the real NAS and Chromecast; gates `pnpm typecheck`,
  `pnpm lint`, `pnpm test`, `./gradlew lintDebug`

---

## Phase 9: SMB instead of WebDAV (owner decision 2026-12-01, research N1/N2)

- [X] T039 SMB playback on the TV: smbj, `tv/…/data/smb/SmbDataSource.kt`, `SmbShares.kt`,
  `SchemeDataSource.kt`; SMB playback test (phase0-results.md Phase 0b)
- [X] T040 Mac: locations from SMB mounts **and** the Mac's own shared folders (`sharing -l`) in
  `src/lib/tvsync/nas-paths.ts` (+ tests in `tests/unit/tvsync-nas-paths.test.ts`)
- [X] T041 TV: servers list in `tv/…/data/Settings.kt` (data-model.md Connection settings `servers[]`,
  `syncShare`, `shareHosts`), migrating the saved NAS connection
- [X] T042 TV: SMB file reads/writes (`SmbShares.readFile`, `writeFile`, `rename`) and share → server
  probing; `SnapshotStore.sync` and `ViewingLog` upload over SMB
- [X] T043 TV: `NasSource` plays `smb://<server>/<location>`; remove the Mac fallback and WebDAV
  (`NasClient`, Basic auth headers, `authFor`)
- [X] T044 TV: Connection = servers (add/edit/remove, test), share checklist, sync share, Sync now
  (`tv/…/ui/SettingsScreen.kt`, `tv/…/ui/ServerScreen.kt`)
- [ ] T045 Docs: quickstart SMB setup (DSM SMB allow, Mac File Sharing user), README; owner turns off
  WebDAV in DSM after T042 ships

---

## Phase 10: Google TV home "Continue watching" (owner request, research N12)

- [ ] T046 (test built: Settings → Tests → Google TV Continue watching test; emulator can't show the row without a Google account) Check on the Chromecast whether Google TV shows Watch Next entries from a directly installed
  app (one hard-coded entry from a debug action); record the result in `phase0-results.md`; stop here
  if it doesn't
- [ ] T047 Publish Watch Next entries in `tv/…/data/WatchNext.kt` (`androidx.tvprovider`
  `WatchNextProgram`, CONTINUE): add/update when playback pauses or stops part-way, remove when watched
  or on "Start over"; re-publish from the viewing data on launch; poster from the local snapshot copy
- [ ] T048 Open a concert from a Watch Next entry: intent → `tv/…/MainActivity.kt` → concert resumes
  (deep link with the concert id); works for both the shared catalog and the Mac route

---

## Phase 11: User Story 6 — play from shared folders without a catalog (P2, research N13)

- [ ] T049 [US6] Concert folders in `tv/…/data/Settings.kt` (server id + path per folder) and a "Concert
  folders" section in Connection with add (folder picker) and remove
- [ ] T050 [US6] Folder scanner in `tv/…/data/folders/FolderScanner.kt`: walk picked folders over SMB, group
  files into concerts (video folders, disc sub-folders, lone files with own `.nfo`, skip extras/samples)
- [ ] T051 [P] [US6] Sidecar readers in `tv/…/data/folders/Sidecars.kt`: Kodi `.nfo` (`<movie>`,
  `<musicvideo>`: title, artist/set, year/premiered, plot, genre), OGM `.chapters.txt`
- [ ] T052 [US6] Folder index in `tv/…/data/folders/FolderIndex.kt`: build a `NasCatalog` (posters and
  backdrops downloaded and scaled once into the local store), keep it as JSON, rescan only changed folders
- [ ] T053 [US6] App: with no catalog folder, use the folder index through `NasSource`; "Rescan" in
  Connection; daily automatic rescan; viewing data local only
- [ ] T054 [US6] Quickstart §7: test with "Save to folder" on one source, then a TV with only that folder

---

## Dependencies & execution order

- Phase 1 done. Phase 2 blocks everything: Mac T004–T010 and TV T011–T014 can proceed in parallel
  (two codebases).
- **US1** (T015–T017) needs Phase 2 and one published snapshot (T008 run by hand or T018).
- **US2** (T018–T023) needs Phase 2; independent of US1 on the Mac side.
- **US3** (T024–T028) needs US1 (NasSource) and T018 (loop).
- **US4**: T029–T030 done; T031 needs T023; T032 independent.
- **US5** needs US1.

## Parallel opportunities

- T004/T005 with T006/T007 (different files); T009 after T008.
- Mac Phase 2 (T004–T010) alongside TV Phase 2 (T011–T014).
- T020 and T026 (tests) alongside their implementations' callers.
- US2 Mac UI (T021–T022) alongside US1 TV work (T015–T017).

## Implementation strategy

1. **MVP** = Phase 2 + US1 + T018 (publish loop): the Mac keeps a snapshot on the NAS; the TV browses
   and plays with the Mac off.
2. Then US2 UI (Mac settings, TV periodic sync) → US3 (viewing round trip) → US4 leftovers → US5.
3. Each phase ends with its quickstart section on the real NAS and TV.

---
description: "Tasks for spec 005: standalone TV app (Concertio with only file shares)"
---

# Tasks: Standalone TV app

**Input**: Design documents from `specs/005-standalone-tv/` (plan.md, spec.md with Clarifications
2026-12-30, research.md S1–S12, data-model.md, contracts/concertio-folder.md, contracts/scan-golden.md,
quickstart.md)

**Tests**: included. The plan names JVM unit tests (golden scan cases, `SmbAddress`, ids, newest-wins
merge, upgrade re-keying) and a Node golden test; SC-004 and SC-006 rely on them.

**Organization**: grouped by user story. US1 and US2 (both P1) share one MVP: a fresh TV that adds a
server, scans and plays. The Concertio folder and standalone extras (FR-005a, FR-012a, FR-019a) are a
cross-story phase after US3, because restoring needs stable scanning first.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: US1–US6 from spec.md

## Path conventions

`TV/` means `tv/app/src/main/kotlin/app/concertvault/tv/`; `TVTEST/` means
`tv/app/src/test/kotlin/app/concertvault/tv/`. TV strings go in `tv/app/src/main/res/values/strings.xml`
(new copy says "Concertio" for the TV app and "Concertio Manager" for the Mac app; research S12). Mac
side: `src/lib/**` uses relative imports with `.ts` extensions (CLAUDE.md). Every build installed on a
device gets a new `versionName` in `tv/app/build.gradle.kts` (owner rule). Test on the emulator per
quickstart.md with `adb -s emulator-5554`, never the owner's TV until T071.

---

## Phase 1: Setup

**Purpose**: test harness and shared fixture both sides depend on.

- [X] T001 [P] Write `scripts/tv-fake-nas.sh` with `up` / `down` / `ip`: build the test library from `tests/fixtures/scan-golden/cases.json` as real files (short ffmpeg videos like `scripts/fixture.ts`, sidecars from `text`) under `fixtures/fake-nas/`, run `dockurr/samba` with user `tv`/`concerts`, share `Concerts` read-only for `tv` and `ConcertioTV` read-write, on host port 1445; `ip` prints the container address (research S10, quickstart §1)
- [X] T002 [P] Create `tests/fixtures/scan-golden/cases.json` in the format of contracts/scan-golden.md with every case it lists as required (US2 independent test, rule 2, disc folders, `Extras/`, sample file and folder, taper and dotted names, parent-folder artist, "Artist - Collection", venue/city split, audio-only, malformed `.nfo`, placeholder chapter names)
- [X] T003 Write `tests/unit/scan-golden.test.ts`: build in-memory `DirNode` trees from each case and run `recognize` + `namesFrom` + `resolveDetails` (export `namesFrom` from `src/lib/scan/runner.ts` or move it to `src/lib/scan/names.ts` without behaviour change); compare only the listed `expect` fields; cases with `tvSkip` still run here
- [X] T004 Add the sample rule (name without extension is `sample` or ends in `-sample`/`.sample`/`_sample`/` sample`, case-insensitive, files and folders) to `src/lib/scan/media-types.ts` and use it in `src/lib/scan/recognize.ts`; T003 must pass with the sample cases (research S2; 0 matching files in the owner's catalog, checked 2026-12-30)

---

## Phase 2: Foundational (blocks every story)

**Purpose**: ports, the index database and the source switch.

- [X] T005 [P] Write `TVTEST/data/smb/SmbAddressTest.kt`: `host`, `host:port`, `[v6]`, `[v6]:port`, spaces trimmed, invalid ports rejected, default 445
- [X] T006 [P] Create `TV/data/smb/SmbAddress.kt` (`parse`, `format`) passing T005 (research S4)
- [X] T007 Add `port` (default 445, absent = 445) to `SmbServer` in `TV/data/Settings.kt` and to the backup in `TV/data/backup/SettingsBackup.kt`; the server form's address field parses through `SmbAddress` (data-model.md Settings `smb_servers`)
- [X] T008 Pass the port to every connect: `client.connect(host, port)` in `TV/data/smb/SmbShares.kt` (`share`, `test`, `listShares`), `TV/data/smb/SmbDataSource.kt`, `TV/data/smb/SmbSyncFiles.kt`; key the share→host map on `host:port`; log `listShares` failures like `test` failures
- [X] T009 In the server form (the file-server screen in `TV/ui/`), make Test the default focus after the last field instead of Save (spike finding)
- [X] T010 Create `TV/data/library/LibraryDb.kt`: `SQLiteOpenHelper` for `library.db`, schema v1 with tables `library_folder`, `scan_dir`, `concert`, `media_file`, `library_art`, `band`, `lookup`, `user_fix` and their columns as in data-model.md (`library_folder.*`, `scan_dir.*`, `concert.*`, `media_file.*`, `library_art.*`, `band.*`, `lookup.*`, `user_fix.*`), foreign keys on, WAL; small typed read/write helpers, every folder write in one transaction (research S1)
- [X] T011 [P] Write `TVTEST/data/library/ConcertIdsTest.kt`: `lib-` ids from location keys (NFC, lower case, trimmed `/`), same id for the same concert on two "TVs", different ids for different paths (contracts/concertio-folder.md Concert ids)
- [X] T012 [P] Create `TV/data/library/ConcertIds.kt` (concert id, `library_folder.id`, `media_file.id`, `library_art.id` per data-model.md) passing T011
- [X] T013 Add settings keys to `TV/data/Settings.kt`: `library_folders`, `lookups_on` (default false), `tmdb_key`, `fanart_key`, `last_scan_at` (data-model.md Settings); `sync_share` doubles as the Concertio folder (no new key)

**Checkpoint**: SMB works with ports; `library.db` opens; ids are stable.

---

## Phase 3: User Story 1 - Set up a new TV with only a file server (P1) 🎯 MVP

**Goal**: fresh install → add a server → pick folders → Home with "Scanning…", no Mac asked for.

**Independent Test**: quickstart Q1, Q2, Q3, Q6 on the emulator with the fake NAS.

- [X] T014 [US1] Create `TV/ui/WelcomeScreen.kt`: "Add a file server" (primary), "Use a Concertio Manager catalog", "Pair with a Mac" (secondary), strings in `strings.xml` (research S8, FR-001)
- [X] T015 [US1] Create `TV/ui/LibraryFoldersScreen.kt`: list library folders with status, "Add a folder" (reuses the share/folder picker with an "Add this folder" action instead of "Use this folder"), remove (with a confirm that says My list and progress for its concerts go), "Scan now"; refuse a folder inside the Concertio folder and vice versa (FR-003, FR-005a)
- [X] T016 [US1] Store added folders in `library_folder` (data-model.md `library_folder.id`, `library_folder.share`, `library_folder.path`) and mirror them in the `library_folders` setting; removing deletes its concerts and their viewing changes (spec edge case) — *2026-12-30: folders are stored and removing one drops its concerts (scan); dropping their viewing changes is still to do.* *2026-12-31: done — a removed folder's concerts leave My list, progress, flags, viewings and playlists (`ViewingLog.forget`, via the scan's `onRemoved`); bands, artwork rows and image files nothing uses are deleted after every scan (`LibraryCleanup`); removing a server (now OK twice) removes its folders, and the Concertio folder when it was on it (`RemoveFolderTest`).*
- [X] T017 [US1] Add a Library section to Settings (Connection area in `TV/ui/`) linking to `LibraryFoldersScreen` and keeping "Catalog folder" and "Pair with the Mac" as optional extras (FR-005)
- [X] T018 [US1] Change the start decision in `TV/App.kt`: nothing configured → `Screen.Welcome`; library folders configured → `LibrarySource` (T028) and Home, with `NasCheck.NoCatalog` treated as the normal standalone state, not an error; existing catalog-folder and paired TVs unchanged (FR-004, FR-018)
- [X] T019 [US1] Show scan status on Home ("Scanning… 120 of ~500", then nothing) from the scanner's progress flow in `TV/App.kt` / the Home screen in `TV/ui/` (US1-4)
- [X] T019a [US1] Folder kind (FR-003a): `LibraryFolderRef.kind`, `concert.content` (db v2), home videos one item per file (`Recognize(eachFile)`, `Setlist.trackTitle`), `film`/`home` flags and Home-videos playlists in `LibraryCatalog`; `TV/ui/FolderKindScreen.kt` after Add this folder and as each folder's options (kind, Scan again, Remove); folder rows with kind and count in `TV/ui/LibraryScreen.kt`

---

## Phase 4: User Story 2 - The library describes itself from the folders (P1) 🎯 MVP

**Goal**: scanned folders become correct concerts with names, art, quality and `.chapters.txt` setlists.

**Independent Test**: quickstart Q4 and Q5; `ScanGoldenTest` green.

### Tests

- [X] T020 [P] [US2] Write `TVTEST/data/library/ScanGoldenTest.kt`: read `File("../../tests/fixtures/scan-golden/cases.json")` (as `SongKeyTest.kt` reads `song-keys.json`), run the Kotlin port, compare listed `expect` fields, skip `tvSkip` cases with their reason (contracts/scan-golden.md)

### Scanner port (`TV/data/library/scan/`, pure functions mirroring the TS modules)

- [X] T021 [P] [US2] `MediaTypes.kt` from `src/lib/scan/media-types.ts` (extension sets, `DISC_FOLDER_RE`, `IGNORED_FOLDER_RE`, `.vob` ignore, `posterRank`/`backdropRank`, the sample rule from T004)
- [X] T022 [P] [US2] `ParseName.kt` from `src/lib/parse/name.ts` (`parseName`, `stripDiscMarker`, `discNumber`) and `src/lib/parse/date.ts`
- [X] T023 [P] [US2] `Nfo.kt` from `src/lib/scan/nfo.ts` (`<movie>`, `<musicvideo>`, `<streamdetails>` width for resolution; malformed → null)
- [X] T024 [P] [US2] `Setlist.kt` from `src/lib/setlist.ts` (`.chapters.txt` parse, `GENERIC` placeholder names) (`Various.kt` / `parsePerformers` deferred until the TV shows `.nfo` performers)
- [X] T025 [US2] `Recognize.kt` from `src/lib/scan/recognize.ts` (rules 1, 2, 3, 3a, sidecar `<stem>-poster`/`-fanart`; not 2b episodes or home-video mode) and `NamesFrom.kt` from the `namesFrom` rules (T003); `Details.kt` from `src/lib/scan/details.ts` (`.nfo` > name; no tags on the TV); resolution from `.nfo` or name tokens / `BDMV` / `VIDEO_TS` (research S5); T020 green

### Scanning and the source

- [X] T026 [US2] Create `TV/data/library/LibraryScanner.kt`: per library folder, list directories over SMB (max 2 requests in flight), build the tree, run `Recognize` + `NamesFrom` + `Details`, read only sidecars (`.nfo`, `.chapters.txt`; images handled by T027), write each folder's concerts and files in one transaction (data-model.md `concert.*`, `media_file.location`, `media_file.role`, `media_file.disc`, `media_file.chapters`), expose a progress `StateFlow`, add concerts as found; never open videos, never write to a share (research S5, FR-006/007/009)
- [X] T027 [US2] Create `TV/data/library/LibraryArt.kt`: copy local `poster`/`fanart`/`clearlogo` (and `<name>-…` forms, `posterRank`) over SMB once, resize to card and backdrop WebP under `files/library-art/`, keyed per data-model.md `library_art.id`; set `concert.poster`/`backdrop`/`logo` — *`LibraryArt.shrink`: posters 600×900, backdrops 1920×1080, logos 800×400, WebP; fingerprint v2 re-reads every concert once.*
- [X] T028 [US2] Create `TV/data/library/LibrarySource.kt` implementing `CatalogSource`: load `concert` + `media_file` into `ConcertNas`-shaped values (playlist items with `location`, art as local paths, `searchText` normalized like the snapshot's), reuse `NasFilters.kt`, shelves and `ViewingLog`/`SessionStore` exactly as `NasSource` does; return no band members, Collections or Stats (data-model.md In-memory projection) — *2026-12-30: built as `LibraryCatalog.build()` → `NasCatalog`, shown through the existing `NasSource` with a `SnapshotStore` over the library art folder.*
- [X] T029 [US2] Feed `LibrarySource` concerts into the search index in `TV/App.kt` (`CatalogIndex.toIndex()`, songs from `media_file.chapters`) and refresh it as the scan adds concerts
- [X] T030 [P] [US2] Generated poster for concerts with no art: a Compose drawing (artist, title, date on the theme's colours) where cards and the concert page show a poster (`TV/ui/`), no file written (US2-5) — *`TV/ui/GeneratedPoster.kt`: a gradient in the artist's hue with artist, show and year, in poster cards and rails.*
- [X] T031 [US2] Play scanned concerts: `media_file.location` → `smb://` through the existing `SmbDataSource` with the server's port; setlist panel and jump-to-song from `media_file.chapters` (US2-4, `.chapters.txt` only in this release)

**Checkpoint (MVP)**: quickstart Q1–Q6 pass on the emulator; bump `versionName` (minor) for the MVP build.

---

## Phase 5: User Story 3 - Rescans keep the library current (P2)

**Goal**: background rescans read only changed folders; data survives renames and unreachable servers.

**Independent Test**: quickstart Q7, Q8, Q9.

- [X] T032 [P] [US3] Write `TVTEST/data/library/RescanTest.kt` over a fake `SyncFiles`-style listing: unchanged fingerprint skips parsing; added/removed folders change only those concerts; a moved folder with the same file names and sizes keeps its viewing data under the new id; unreachable folder keeps its concerts unavailable — *pure logic in `TV/data/library/LibraryDiff.kt`, tested by `RescanTest.kt` (6 cases); the db side checked on the emulator.*
- [X] T033 [US3] Fingerprints in `LibraryScanner.kt`: SHA-256 of sorted `name|size|mtime` per directory into data-model.md `scan_dir.fingerprint`; skip subtrees whose fingerprint is unchanged (FR-010, SC-003) — *done per concert instead of per directory: `concert.fingerprint` (db v3) over its files, sidecars and kind; an unchanged concert keeps its row, no sidecar reads or art fetch. Listings are still needed (research S5).*
- [X] T034 [US3] Concert lifecycle in `LibraryScanner.kt`: update `concert.seen_at`; remove concerts missing from a reachable folder (and their viewing changes); unreachable folder → `library_folder.reachable` = 0 and `concert.available` = 0, nothing removed (data-model.md `concert` lifecycle, FR-011)
- [X] T035 [US3] Moved-concert check in `TV/data/library/ConcertIds.kt` + scanner: a new concert whose files match a vanished one by names and `media_file.size` takes over its viewing data by logging re-keyed changes (My list, progress, watched, playlist items) in `ViewingLog` (research S3) — *`LibraryDiff.moves` (same video names and sizes, one-to-one) → `ViewingLog.carryOver` (My list, progress with file ids mapped, playlist places); the moved concert keeps its added date. Checked on the emulator: renamed folder, "1 moved", My list kept.*
- [X] T036 [US3] Auto-scan at app start when `last_scan_at` is older than 4 h, after adding a folder, and on "Scan now"; one scan at a time; power loss mid-scan leaves a consistent db (per-folder transactions) and the next scan redoes the folder (FR-012, edge case) — *start (4 h), after adding a folder and Scan now were already in place; one scan at a time; per-folder transaction.*
- [X] T037 [US3] Pause between folders while the player is active (gate on the player's state flow) so playback never buffers because of a scan (FR-009, SC-005) — *also between concerts inside a folder.*
- [X] T038 [US3] Refused login during a scan: stop that server's folders, show "Login refused" on the Library screen pointing to the server settings, never retry automatically (edge case, FR-002) — *`LibraryDiff.isLoginRefused`; the share's other folders are skipped in that scan; Concert folders shows "Login refused for …".*

---

## Phase 6: Concertio folder and standalone extras (FR-005a, FR-012a)

**Goal**: an optional folder restores a reset TV; playlists, history and song search work standalone.

**Independent Test**: quickstart Q13 and Q15.

- [X] T039 [P] Write `TVTEST/data/library/ConcertioFolderTest.kt`: newest-wins merge of several `viewing/*.json` (the Mac's rules from nas-snapshot.md), kind `fix`, compaction to the newest change per concert and kind group, a TV never writing another TV's file — Done in `TVTEST/data/library/ConcertioFolderTest.kt` (5 tests: newest-wins merge, own file left out, a reset TV gets its old state, compaction per concert and group, unknown kinds and mismatched files skipped). Opt-in `FakeNasListingTest` (FAKE_NAS=1) guards the smbj listing bug below.
- [X] T040 Create `TV/data/library/ConcertioFolder.kt`: when `sync_share` is set and has no `manifest.json`, read every `viewing/*.json` and apply them newest-wins into local state; write only this TV's `viewing/<deviceId>.json` (whole compacted history, no watermark) and `tv-settings.json` (contracts/concertio-folder.md) — Done: `data/library/ConcertioFolder.kt` (parse, othersChanges, compact) and `ViewingLog.setOthers` (other TVs' changes kept apart, applied newest-wins, never sent); App `syncConcertioFolder()` after each scan, on open, every 15 min and Sync now while the library shows; startup opens the library when the folder has no catalog. **Found on the way:** smbj 0.15's directory leasing cache is keyed by path only, so a second share's root listed as the first share's; turned off in `SmbShares` (`withDirectoryLeasingEnabled(false)`).
- [X] T041 Extend `TV/data/backup/SettingsBackup.kt` with `libraryFolders`, `lookupsOn` and server `port`; restore on a fresh TV pointed at the folder (asks only for passwords); API keys never written (contracts/concertio-folder.md `tv-settings.json` additions, FR-005a) — Done: `libraryFolders` and `lookupsOn` in `tv-settings.json` (the port travels in the server's host, e.g. `10.0.2.2:1445`); restore adds the copy's folders; Restore is offered when the copy knows more servers or folders, and a TV never overwrites a copy that knows more. Keys and passwords never written (checked in the file on the fake NAS).
- [X] T042 Let the user choose the Concertio folder from the Library screen (reusing the catalog-folder picker, writes `sync_share`), with copy explaining it's optional and must not be inside a library folder — Done: Library screen → Concertio folder card (optional, with the explanation), the picker titled "Choose the Concertio folder"; a folder inside a library folder is refused with a message.
- [X] T043 [P] Standalone extras in `LibrarySource.kt` and the UI: playlists (concerts and songs), watch history (On this day, recently watched) and song search over the index; hide Band members, Collections and Stats instead of showing them empty (FR-012a) — *Stats icon hidden on a TV-only library (`onLibrary`); band members and Collections have no data there and hide themselves.*

---

## Phase 7: User Story 4 - Optional online lookup, like Kodi (P2)

**Goal**: opt-in lookups fill missing art and band info; nothing goes out while off.

**Independent Test**: quickstart Q10 and Q11.

- [X] T044 [P] [US4] Write `TVTEST/data/library/LibraryHttpTest.kt`: refuses every request while `lookups_on` is false; per-host pacing; Wikimedia User-Agent with the repo URL; and a source scan that fails if `TV/data/library/` or `TV/ui/` use any HTTP client other than `LibraryHttp` or hand Coil an `http(s)` URL (research S6, SC-006) — Done in `TVTEST/data/library/LookupTest.kt` (with the matching tests): refused while off, 503 = failure not "nothing found", 404 = nothing, Wikimedia User-Agent, source scan of `data/library/` (the `ui/` + Coil part is not scanned: the Mac-paired screens load art over the LAN).
- [X] T045 [US4] Create `TV/data/library/lookup/LibraryHttp.kt`: the only internet path (okhttp), gated on `lookups_on`, pacing as the Mac's `src/lib/online/http.ts` (MusicBrainz ≈ 1.1 s, Wikimedia 1 s, fanart 400 ms), downloads images into `files/library-art/` itself — Done. Also retries 503/429 twice (2 s, 4 s); images are downloaded and shrunk into the library art folder by `Lookups.save`.
- [X] T046 [P] [US4] `lookup/MusicBrainz.kt` (artist search → MBID; release-group search, score ≥ 85) and `lookup/CoverArt.kt` (Cover Art Archive `front-1200`) with the Mac's queries (artist, title, year only) — Done inside `lookup/Lookups.kt` (one file instead of one per service): release-group query, score ≥ 85, `titleScore` ≥ 0.6, Cover Art Archive `front-1200`.
- [X] T047 [P] [US4] `lookup/TheAudioDb.kt` (`artist-mb.php`, free key `123`) and `lookup/Wikipedia.kt` (`page/summary` bio fallback) — Done in `Lookups.kt`: TheAudioDB `search.php` by name with `bandNameVariants` (no MBID yet: that needs Fix match), Wikipedia summary as the bio fallback.
- [X] T048 [P] [US4] `lookup/Tmdb.kt` and `lookup/Fanart.kt`, used only when `tmdb_key` / `fanart_key` are set; `lookup/Match.kt` porting `src/lib/online/match.ts` scoring — Done: `Match.kt` (titleScore, pickMovie, bandNameVariants); TMDb and fanart.tv in `Lookups.kt`, only with keys; a wrong key or busy service falls back to the free ones.
- [X] T049 [US4] Background lookup run after each scan in the scanner's scope: concerts without poster and bands without info first, local `.nfo`/art always win, results into data-model.md `band.*`, `lookup.result`, `concert.source_*`; set `band.looked_up_at` / `lookup.looked_up_at` even when nothing is found and don't repeat until asked; pause during playback (FR-014–FR-016a) — Done. Results in `lookup.poster/.backdrop/.plot` (DB v4) and `band`, kept apart from what the folders give (not `concert.source_*`), so rescans keep them; failures aren't recorded (asked again next run); three failures in a row stop that part of the run.
- [X] T050 [US4] Create `TV/ui/LookupsSettings.kt`: the switch (off by default, copy says what is sent), optional TMDb and fanart.tv keys shown masked, "Look up again"; keys only in private settings (FR-013, FR-014) — Done in Settings → Connection → Library (switch, Service keys screen `ui/LookupKeysScreen.kt`, Look up again) rather than a separate file. *2026-12-31: keys are shown as typed, not masked (a 32-letter key typed with a remote needs checking; T051a).*
- [ ] T051 [US4] Band page and concert page show band photo, background, logo and bio from `band` when present (existing band UI in `TV/ui/`) — Partly: concert cards use the band background and logo when the folder has none, and the band bio is the concert's About text when it has no plot. The TV catalog has no band page or bio field yet.

---

### Phase 7 follow-up: posters missing on a TV without a catalog (2026-12-31)

Owner report: on a new standalone TV, covers, posters and fanart didn't show, even with a TMDb key; and adding a
folder should fetch everything at once. Reproduced on the emulator: band lookups worked, but saving a key started
nothing and every concert the keyless run had marked "none" was never asked again; the keys screen's Down went to
Cancel (which looks unfocused next to the bright Save) and threw the typed key away; MusicBrainz answered 503 to
most requests, which stopped the poster part after three; cards without a poster ignored the band art; a folder
added while a scan ran was dropped.

- [X] T051a [US4] Saving a changed key forgets what it could improve (TMDb: concerts without a poster; fanart.tv:
  bands without art), checks a TMDb key with one request (a refused key says so) and starts a run; keys are shown
  as typed and Down from the last field goes to Save (`App.kt`, `ui/LookupKeysScreen.kt`, `Lookups.forgetForNewKeys`, `checkTmdbKey`)
- [X] T051b [US4] Lookup run: bands first; a service that fails three times in a row is left out for the rest of
  the run while the others go on; nothing found is asked again after 14 days (as Jellyfin refreshes missing
  metadata); TMDb v4 read tokens (Bearer) as well as v3 keys; TMDb `w780`/`w1280` images instead of originals;
  MusicBrainz gets the contact User-Agent its rules ask for (`lookup/Lookups.kt`, `LibraryHttp.kt`)
- [X] T051c [US4] Keyless posters from Wikipedia (allowed service): search artist + show, lead image of an article
  about a live recording, concert, video or film of that artist (`Match.pickArticle`); a film whose title names the
  band may come out years after the show (`Match.pickMovie`; the Mac keeps the strict year) (`LookupTest`)
- [X] T051d [US4] A card without a poster draws its generated title over the band background (`GeneratedPoster`
  `overImage`, `PosterCard`, `Rail`)
- [X] T051e [US4] Scans and lookup runs asked for while one runs are queued, not dropped; after the first folder is
  added with lookups off, "Get posters and band info?" offers to turn them on (`ui/LookupsOfferScreen.kt`)

### TV 0.23.0 follow-up (2026-12-31)

- [X] T051f Android 9 and older saved no image at all: `LibraryArt` used `WEBP_LOSSY`/`WEBP_LOSSLESS` (Android 11+),
  every shrink failed (owner's Mi Box 3). Older TVs use `WEBP`; library.db v6 re-reads concerts without art and asks
  again for online results that lost their images, with a rescan at the next start. Checked on an Android 9 emulator:
  51 image errors on 0.22.0, none after updating in place, posters and band art shown.
- [X] T051g Settings → About → Check for updates (constitution 3.12.0 "App updates"): asks GitHub's latest release only
  when pressed, shows its notes, downloads the APK on a second press, checks its `.sha256`, asks once for "Install
  unknown apps", and installs through Android's installer (`data/update/AppUpdates.kt`, `AppUpdatesTest`). Checked on
  the emulator: 0.21.99 → 0.22.0 installed itself, data kept.
- [X] T051i Band members on a standalone TV (owner's request 2026-12-31, reverses Q2 "Manager-only"): after each band,
  MusicBrainz `member of band` (roles, founder, dates; a band without an MBID is found by name), one Wikidata query for
  portraits, Commons thumbnails (`lookup/Members.kt` ports `src/lib/members/parse.ts` + `lineup.ts`; table `band_member`,
  library.db v7). Each concert shows "In this concert" for its date (or current members) in the existing members row.
  No key needed. `MembersTest`. Checked on the emulator: Phish, MSG 1995, four members with photos.
- [X] T051j Concert page: band members right after the buttons, then the setlist (the page scrolls when needed).
  Home cards: buttons that appear after resting on a card pick nothing, so OK still opens the concert (Play was picked
  and OK started playback under an "OK to open" hint); Right picks Play, holding OK picks Play at once.
- [X] T051k (TV 0.23.1) Concert page with members and a setlist: smaller member photos so it nearly fits one screen, and
  the page scrolls back to its very top when the buttons get focus (logo and title were left above the screen).
  The chapter pass also reads each video's main audio track (codec, channels; Dolby layouts from `dac3`/`dec3` in MP4)
  and running time (library.db v8), shown as "Dolby Digital 5.1" and "1h 40min" like a catalog's; it also runs
  when the library opens. `ChapterReaderTest` (5.1 AC-3 MKV, E-AC-3 MP4).
- [X] T051l (TV 0.24.0) TMDb and fanart.tv keys built in (owner's own for now, from `tv/local.properties`, never
  committed; constitution 3.13.0), a key typed on a TV wins; TMDb credit in Settings → About. The `.nfo`'s
  `<uniqueid type="tmdb">` is stored (`concert.tmdb_id`, library.db v9) and fetched directly. Titles lose the band's
  name in front before searching; a TMDb title naming the band whose other words all appear in the folder name is
  accepted ("INXS: Live Baby Live"); one more short search ("Sting olympia"). Owner's test list: 11 of 11 matched.
- [X] T051m (TV 0.24.1) Settings → Screensaver → "Use every background": the screensaver also shows backdrops that aren't
  graded sharp/full-screen (a TV's own library grades none, so it had 0). "Look up again" stays focusable but greyed
  with what's happening while a run goes (it was skipped). Search: the header always lives in the rails' stack, so the
  field isn't recreated when the first results come (that ended typing and closed the keyboard).
- [X] T051n (TV 0.25.0) Stats on a TV without a catalog (reverses FR-012a's "Stats hidden"): `StatsMath.summarize` in `data/Stats.kt` ports the Mac's `src/lib/history/tv-stats.ts`; `NasSource.libraryStats` counts this TV's viewings and other TVs' (`ViewingLog.sessions()` plus `SessionStore`, once per id), leaves home videos out, and takes the band's background from `NasCatalog.bandBackdrops`. Tests: `StatsMathTest`.
- [X] T051o (TV 0.25.1) The Documentaries tab shows only when there is a documentary film or show (`hasDocumentaries` in `App.kt`, checked whenever the catalog or Home reloads); a library with none has Home, Concerts and Playlists.
- [X] T051h Passwords stay dots while typed; service keys show while typed, then as dots and their last 4 characters.

## Phase 8: User Story 5 - Fix a wrong match with the remote (P3)

**Goal**: pick another match or the folder name; the choice survives rescans and restores.

**Independent Test**: quickstart Q12 and the fix part of Q13.

- [ ] T052 [US5] Create `TV/ui/FixMatchPanel.kt`: up to 6 lookup results (when lookups are on) and "Use folder name", from the concert page's menu
- [ ] T053 [US5] Store the choice in data-model.md `user_fix.choice` / `user_fix.at`, apply it after every scan in `LibraryScanner.kt`, and log a viewing change of kind `fix` so the Concertio folder carries it (contracts/concertio-folder.md kind `fix`, FR-017)

---

## Phase 9: User Story 6 - The Mac app as an upgrade (P3)

**Goal**: Manager catalogs keep working, merge with scanned folders, and can take over a Concertio folder.

**Independent Test**: quickstart Q14 and Q16.

- [X] T054 [P] [US6] Write `TVTEST/data/library/UpgradeTest.kt`: map `lib-` ids to catalog ids by `playlist[]`/`extras[]` locations, then by folder; re-keyed changes appended with fresh `at`; unmapped `lib-` changes left alone; playlists' item ids rewritten — Done (`UpgradeTest`, 3 tests): map by file location (case and Unicode form ignored), then by folder (never for a lone file at the top of a share); file ids rewritten; unmapped `lib-` concerts left alone; merge keeps each concert once, catalog first.
- [X] T055 [US6] Catalog + scanned merge in `TV/App.kt` / `TV/data/nas/NasSource.kt`: catalog concerts first, a scanned concert hidden when any of its files' locations is in a catalog concert's `playlist[]` or `extras[]` (research S7, FR-019) — Done in `data/library/CatalogMerge.kt` + `showShares`: catalog concerts first, uncovered scanned ones after (art as `file://` paths), the library's Home row as **"From your folders"** holding only those, Home videos playlists kept; scans, lookups and folder syncs refresh whichever view is up (`refreshShown`); a catalog TV with library folders scans them on the 4-hour rule.
- [X] T056 [US6] Upgrade in `TV/data/library/ConcertioFolder.kt`: when a known `manifest.json` appears in the Concertio folder, map ids (T054), append the current state of mapped concerts under catalog ids to this TV's viewing file, then switch to `NasSource` keeping library folders not covered by the catalog (contracts/concertio-folder.md "When a Concertio Manager starts publishing here", FR-019a) — Done in App (`syncConcertioFolder` → `syncShares` → `carryOverToCatalog`): a manifest in the Concertio folder of a library-only TV triggers the catalog sync, then `ViewingLog.carryOver` per mapped concert (once: `library_carried_over`), other TVs' folder changes dropped (the Manager merges their files), viewing file sent at once. Checked on the emulator with a hand-made catalog: My list moved to the catalog's Metallica, scanned concerts under "From your folders", no repeat on relaunch.
- [X] T057 [US6] Existing-install migration: a TV with a catalog folder or a pairing and no library folders starts exactly as before (no Welcome screen, no scan); old `smb_servers` without `port` mean 445 (FR-018, SC-007) — *checked on the owner's TV with 0.18.0 (2026-12-30): catalog folder, servers, My list, progress and playback unchanged after the in-place update.*

---

## Phase 10: Setlists inside videos (completes US2-4)

**Goal**: setlists stored as chapters inside MKV/MP4 files, read without ffprobe.

**Independent Test**: a fake-NAS MKV and MP4 with embedded chapters show their setlists after the chapter pass.

- [X] T058 [P] [US2] Write `TVTEST/data/library/ChapterReaderTest.kt` with tiny MKV and MP4 files in `tv/app/src/test/resources/chapters/` (made with ffmpeg: Matroska `Chapters`, MP4 `chpl` and QuickTime chapter track) — Done (`ChapterReaderTest`, 4 tests): ffmpeg-made `songs.mkv`, `songs.mp4` (Nero `chpl`) and `songs-qt.mov` (QuickTime chapter track only); each read without touching the whole file; other types and garbage give nothing.
- [X] T059 [US2] Create `TV/data/library/ChapterReader.kt`: read only the bytes needed over SMB (Matroska `SeekHead` → `Chapters`; MP4 `moov/udta/chpl` or the chapter text track), generic names via `Setlist.kt` `GENERIC` — Done: `data/library/ChapterReader.kt` (Matroska SeekHead → Chapters, top-level walk without entering clusters, hidden chapters skipped; MP4 `chpl`, else the `tref/chap` text track and its samples), over `SmbShares.openSource` (reads at offsets).
- [X] T060 [US2] Low-priority chapter pass after scans and lookups for files with data-model.md `media_file.chapters_read_at` null; `.chapters.txt` wins; pause during playback; refresh song search — Done: `data/library/ChapterPass.kt` after each scan and lookup run; main videos with `chapters_read_at` null; kept only when `Setlist.usableChapters`; files marked read either way; unopenable files retried next pass; pauses during playback; view refreshed as setlists arrive. Checked on the emulator: both fake-NAS videos got their 4-song setlists.
- [X] T061 [US2] Add embedded-chapter MKV and MP4 cases to `scripts/tv-fake-nas.sh`'s library — Done: `scripts/tv-fake-nas.sh` adds *Pink Floyd – Delicate Sound of Thunder* (MKV) and *Queen – Live Aid* (MP4) with embedded chapters. **Also fixed:** after a server restart, listings kept using the closed share ("DiskShare has already been closed"); `SmbShares.reconnecting` now forgets a dropped connection and tries once more (never after a refused login).

---

## Phase 11: Polish & cross-cutting

- [ ] T062 [P] Write `scripts/tv-parity.ts`: read a pulled `library.db` and the Mac catalog (`data/concert-vault.db`, read-only), match by file location, report artist and title-or-date agreement and the misses (SC-004, quickstart Q15b)
- [ ] T063 Run Q15b against the owner's real NAS with a read-only login on the emulator; fix scanner gaps through new golden cases until ≥ 90% (SC-004)
- [ ] T064 [P] Memory check on a 10,000-concert fake library (`pnpm fixture -- --large` copied into the fake NAS): heap and db size within research S11 on the emulator with a 2 GB profile (FR-020)
- [ ] T065 [P] Timing check: first concerts ≤ 30 s, 500 concerts ≤ 10 min, no-change rescan ≤ 1 min on the fake NAS (SC-002, SC-003)
- [ ] T066 [P] Update `specs/ROADMAP.md`: "TV app builds its own catalog" done in 005; "Catalog folder in the cloud" partly covered by spec 020
- [ ] T067 [P] Update `CLAUDE.md` feature notes with spec 005 (standalone TV, `data/library/`, golden fixture rule, fake-NAS quickstart)
- [ ] T068 Run `pnpm test`, `pnpm typecheck`, `pnpm lint` and `(cd tv && ./gradlew testDebugUnitTest lint)`; all clean
- [ ] T069 Walk every quickstart scenario Q1–Q15 on the emulator with screenshots of each state
- [ ] T070 Bump `versionName` in `tv/app/build.gradle.kts` (minor: new feature) for the release build
- [ ] T071 Owner's TV (quickstart Q16): snapshot + restore script first (owner rule, `~/Documents/chromecast-backup`), update in place, check library, My list and progress unchanged with screenshots; then `/tv-apk-release`

---

## Dependencies

- Phase 1 → Phase 2 → US1 + US2 (MVP, Phases 3–4; US1's T018 needs US2's T028).
- US3 (Phase 5) needs the MVP. Phase 6 (Concertio folder, FR-012a) needs US3's stable ids and moves.
- US4 (Phase 7) needs the MVP; independent of US3 and Phase 6.
- US5 (Phase 8) needs US4 for matches ("Use folder name" works without it) and Phase 6 for carrying fixes.
- US6 (Phase 9) needs Phase 6.
- Phase 10 needs the MVP only; can run beside US3–US6.
- Polish last; T071 after everything else is checked on the emulator.

## Parallel examples

- Phase 1: T001, T002 together; T003 after T002; T004 after T003.
- Phase 2: T005+T006, T011+T012, T010 side by side.
- US2: T020–T024 together (separate files), then T025; T030 beside T026–T029.
- US4: T046, T047, T048 together after T045.
- Polish: T062, T064, T065, T066, T067 together.

## Implementation strategy

1. **MVP** = Phases 1–4: a fresh emulator TV adds the fake NAS, scans and plays with names, art and
   `.chapters.txt` setlists. Stop and run quickstart Q1–Q6.
2. Then US3 (rescans), Phase 6 (Concertio folder, standalone extras), US4 (lookups), US5, US6, the
   chapter pass, and polish, each checked on the emulator before the next.
3. The owner's TV is touched once, at T071, after a backup.

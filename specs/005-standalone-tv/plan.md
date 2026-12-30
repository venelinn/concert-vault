# Implementation Plan: Standalone TV app

**Branch**: `main` (feature dir `005-standalone-tv`) | **Date**: 2026-12-30 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/005-standalone-tv/spec.md` (clarified 2026-12-30)

## Summary

Concertio (the TV app) becomes complete with nothing but SMB file shares. On a fresh install the user
adds a file server (`host` or `host:port`) and picks library folders. An in-process scanner (a Kotlin
port of the Mac's rules, kept in step by one shared golden fixture) reads folder listings and sidecars
and writes a small SQLite index on the TV. A new `LibrarySource` turns that index into the models the UI
already uses, so Home, Concerts, filters, search, My list, playlists and watch history work unchanged.
Optional, off-by-default online lookups fill missing art and band info from the Mac's no-key services.
An optional "Concertio folder" on a share holds the TV's password-free settings and viewing files in
the spec 003 layout, so a reset TV restores them and a Concertio Manager can later publish into the same
folder and take over without losing anything. The emulator spike (2026-12-30) proved login, share
listing and folder browsing from the Google TV emulator against Samba in Docker.

## Technical Context

**Language/Version**: Kotlin (as in `tv/`, Kotlin 2.4, AGP 9.5) for the TV app; TypeScript 5.9 strict on
Node ≥ 22.18 for the Mac-side golden test and the shared sample rule

**Primary Dependencies**: existing TV stack (Compose for TV, Media3, smbj + dcerpc, okhttp, Coil 3,
kotlinx.serialization, DataStore). **No new libraries**: SQLite through `android.database.sqlite`
(research S1). Mac: no new npm dependencies

**Storage**: TV: `library.db` (SQLite, app-private) for the index; existing JSON files for viewing data
and watch history; DataStore for settings; resized art under `files/library-art/`. Share: optional
Concertio folder (the existing sync-folder setting) with `tv-settings.json` and `viewing/*.json`
([contracts/concertio-folder.md](./contracts/concertio-folder.md))

**Testing**: JVM unit tests in `tv/app/src/test` (golden scan cases, `SmbAddress`, ids, newest-wins merge,
id re-keying on upgrade); `node --test` for the shared golden fixture on the Mac; manual quickstart on the
Google TV emulator + fake NAS ([quickstart.md](./quickstart.md)), then the owner's TV

**Target Platform**: Chromecast with Google TV (HD, 2 GB, minSdk 28); Google TV emulator API 34 for
development; Synology DSM 7 and macOS File Sharing as SMB servers

**Project Type**: existing web app + TV client (same repository); this feature is almost entirely TV-side

**Performance Goals**: first concerts on Home ≤ 30 s and 500 concerts scanned ≤ 10 min (SC-002); no-change
rescan of 500 ≤ 1 min (SC-003); no extra buffering while scanning (SC-005)

**Constraints**: never write to library folders (FR-003); zero internet with lookups off (SC-006); 2 GB
device with ≥ 2,000 concerts (FR-020); existing TVs keep setup and viewing data on update (SC-007)

**Scale/Scope**: design for 10,000 concerts; 1–3 TVs per home; the owner's ~410 concerts / 666 files as
the parity benchmark (SC-004)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.* Constitution **3.11.0**.

| Principle | Pre-research | Post-design |
|---|---|---|
| **I. Private by Default** | PASS: home file-shares exception already allows a TV's read-only index of shared folders; "TV online lookups" (3.11.0) allows opt-in lookups | PASS: lookups off by default and gated in one place (`LibraryHttp`, like the Mac's `online/http.ts`), only artist/title/year/MBIDs sent; keys and passwords never in `tv-settings.json`/Concertio folder; TV writes only `viewing/<deviceId>.json` and `tv-settings.json` there (user fixes are a viewing change kind), as the exception lists; `LibraryHttp` is the only HTTP path and Coil gets local files only |
| **II. Offline-First** | PASS: needs only the home network | PASS: browsing works from `library.db` with the NAS off (concerts marked unavailable); lookup failures never block (FR-016) |
| **III. Simplicity / YAGNI** | PASS with tracked items (below) | PASS: no new libraries (framework SQLite, no Room/WorkManager); one new `CatalogSource`; scanner is a port, not a framework; band members/Collections/Stats left to the Manager |
| **IV. Media Never Modified** | PASS: library folders read-only | PASS: scanner only lists and reads sidecars; no write path to library folders exists (writes go through the Concertio-folder writer only, which refuses a path inside a library folder) |
| **V. Finding Is Core** | PASS | PASS: same in-memory `SearchIndex` and filters over ≤ 10k concerts; song search from setlists |
| Tech constraints | PASS: TV keeps a read-only index (Clients); Storage: live data on the device, copies on the share | PASS |

## Project Structure

### Documentation (this feature)

```text
specs/005-standalone-tv/
├── spec.md
├── plan.md              # this file
├── research.md          # S1–S12
├── data-model.md
├── quickstart.md        # emulator + fake NAS
├── contracts/
│   ├── concertio-folder.md
│   └── scan-golden.md
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
tv/app/src/main/kotlin/app/concertvault/tv/
├── data/
│   ├── library/                     # new
│   │   ├── LibraryDb.kt             # SQLiteOpenHelper, schema v1, migrations
│   │   ├── LibrarySource.kt         # CatalogSource over library.db (+ ViewingLog, SessionStore)
│   │   ├── LibraryScanner.kt        # folder-by-folder scan, fingerprints, progress, pause on play
│   │   ├── ConcertIds.kt            # lib- ids, moved-concert check
│   │   ├── LibraryArt.kt            # copy + resize local/online art
│   │   ├── ChapterReader.kt         # MKV/MP4 chapters over SMB (later phase)
│   │   ├── ConcertioFolder.kt       # tv-settings.json, viewing restore/merge (incl. kind fix), upgrade re-keying
│   │   ├── scan/                    # Kotlin port: MediaTypes, Recognize, ParseName, NamesFrom, Nfo,
│   │   │                            #   Details, Setlist, Various
│   │   └── lookup/                  # LibraryHttp (gate, pacing, UA), MusicBrainz, CoverArt,
│   │                                #   TheAudioDb, Wikipedia, Tmdb, Fanart, Match
│   ├── smb/SmbAddress.kt            # new: host[:port]; SmbShares/SmbDataSource/SmbSyncFiles take a port
│   ├── nas/…                        # NasSource reused; merge with scanned concerts (S7)
│   ├── backup/SettingsBackup.kt     # + libraryFolders, lookupsOn, port
│   └── Settings.kt                  # + library_folders, lookups_on, keys, last_scan_at; sync_share doubles as the Concertio folder
├── ui/
│   ├── WelcomeScreen.kt             # new first run (S8)
│   ├── LibraryFoldersScreen.kt      # add/remove library folders, Scan now, status
│   ├── LookupsSettings.kt           # switch + optional keys
│   └── FixMatchPanel.kt             # US5
└── App.kt                           # start decision: library folders → LibrarySource (NoCatalog is a valid
                                     #   standalone state, not an error); scanning status on Home

tv/app/src/test/kotlin/app/concertvault/tv/data/library/
├── ScanGoldenTest.kt  ├── SmbAddressTest.kt  ├── ConcertIdsTest.kt  └── ConcertioFolderTest.kt

src/lib/scan/media-types.ts          # + sample rule (shared with the TV; 0 matching files in the owner's catalog, checked 2026-12-30)
tests/fixtures/scan-golden/cases.json
tests/unit/scan-golden.test.ts
scripts/tv-fake-nas.sh               # quickstart fake NAS (Samba in Docker, host port 1445; Concerts ro, ConcertioTV rw)
scripts/tv-parity.ts                 # SC-004: compare a pulled library.db with the Mac catalog
```

**Structure Decision**: everything new on the TV lives under `data/library/` beside `data/nas/`, behind the
existing `CatalogSource` interface. The Mac side gets only the shared golden test, the sample rule and the
fake-NAS script.

## Phases (for /speckit-tasks)

1. **Groundwork**: `SmbAddress` + port everywhere; `listShares` logging; server-form focus; fake-NAS
   script; golden fixture + Mac test (with the sample rule).
2. **US1 + US2 (P1)**: Welcome screen; library folders; Kotlin scanner port passing the golden cases;
   `library.db`; `LibraryScanner`; local art; `LibrarySource`; Home scanning status. Setlists from
   `.chapters.txt` only (setlists inside videos come in phase 7).
3. **US3 (P2)**: fingerprints, rescans, unavailable folders, moved-concert re-keying, auto-scan.
4. **Concertio folder (FR-005a)** and FR-012a: restore, newest-wins merge of all viewing files,
   playlists/history/song search over the index; hide Manager-only sections.
5. **US4 (P2)**: lookups (gate, services, pacing, background run, keys).
6. **US5 + US6 (P3)**: Fix match; catalog + scanned merge (S7); upgrade re-keying (FR-019a); in-place
   update of the owner's TV.
7. **Chapter pass**: MKV/MP4 chapter reader.

## Complexity Tracking

| Item | Why needed | Simpler alternative rejected because |
|---|---|---|
| SQLite index on the TV (framework API) | Folder-by-folder updates, crash-safe scans, 10k concerts on 2 GB (S1) | JSON catalog file: whole-file rewrites per folder, no transactional scan state |
| Kotlin port of the scanner rules | The TV must recognise concerts without a Mac (FR-006/007) | Shared regex tables: dialects differ and most rules are code; JS engine on the TV: heavy |
| Shared golden fixture | Only guard against the two scanners drifting (S2) | Separate tests per side: drift goes unnoticed |
| Background scan + lookup loop in the app process | FR-009/012/016a | WorkManager: extra library and lifecycle for an app that's only useful while open |
| Chapter reader (MKV/MP4) | Setlists inside videos without ffprobe on the TV (US2-4) | Probe whole files: too slow over SMB; skip: most concerts' setlists live inside the video |

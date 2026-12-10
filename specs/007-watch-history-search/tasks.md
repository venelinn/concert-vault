# Tasks: Watch history, stats and smarter TV search

**Input**: Design documents from `specs/007-watch-history-search/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

**Tests**: included for the pure logic the plan names (song key, session merge, stats, search matching,
session tracker); UI is validated with quickstart.md.

**Organization**: by user story. TV paths are relative to `tv/app/src/main/kotlin/app/concertvault/tv/`
(written `tv:…`); TV tests under `tv/app/src/test/kotlin/app/concertvault/tv/` (`tvtest:…`).

## Phase 1: Setup

- [x] T001 Amend the constitution (research R10): viewing data includes watch history; TV may use its own home-screen row and the system speech recogniser on a button press; bump 3.5.0 → 3.6.0 with Sync Impact Report in `.specify/memory/constitution.md`; add spec 007 to `CLAUDE.md`
- [x] T002 [P] Add `androidx.tvprovider:tvprovider` and test-only `junit:junit` to `tv/gradle/libs.versions.toml` and `tv/app/build.gradle.kts` (testImplementation), bump TV version to 0.4.0 (versionCode 4)
- [x] T003 [P] Create shared song-key vectors `tests/fixtures/song-keys.json` (≥ 30 cases from contracts/song-key.md: suffixes, apostrophes, `&`, Cyrillic, generic chapters → null, non-songs → null)

## Phase 2: Foundational (blocks all stories)

- [x] T004 [P] Implement `songKey()`/`isSong()` in `src/lib/history/song-key.ts` per contracts/song-key.md, reusing the generic pattern exported from `src/lib/setlist.ts`
- [x] T005 [P] Test song key against the vectors in `tests/unit/song-key.test.ts`
- [x] T006 [P] Port the song key to Kotlin in `tv:data/search/SongKey.kt`
- [x] T007 [P] JVM test reading `tests/fixtures/song-keys.json` in `tvtest:data/search/SongKeyTest.kt`
- [x] T008 Add tables `watch_session` and `watch_session_song` to `src/lib/db/schema.ts` exactly as data-model.md `watch_session.*` and `watch_session_song.*` (no FK on `watch_session.concert_id`; cascade on `watch_session_song.session_id`; indexes listed there)
- [x] T009 Add both tables to backups as optional tables in `src/lib/backup/format.ts` and wipe them in `src/lib/publish/sanitize.ts` (FR-006)

**Checkpoint**: song key identical on both platforms; schema ready.

## Phase 3: User Story 1 — The TV remembers what was watched (P1) 🎯 MVP

**Goal**: every playback ≥ 30 s becomes one stored viewing on the Mac, through NAS or pairing.
**Independent test**: quickstart steps 1–2.

- [x] T010 [P] [US1] Validate + store sessions in `src/lib/history/sessions.ts`: parse the Session object of contracts/viewing-sessions.md, `INSERT OR IGNORE` into data-model.md `watch_session` (copy `watch_session.artist/title/concert_date` from the catalog when known, `watch_session.source`), songs into `watch_session_song` with `watch_session_song.song_key` (skip non-songs)
- [x] T011 [P] [US1] Tests: duplicate delivery stored once, invalid sessions skipped, unknown concert kept, non-songs dropped in `tests/unit/history-sessions.test.ts`
- [x] T012 [US1] Handle change kind `session` in `src/lib/tvsync/merge.ts` (independent of newest-wins; advances the watermark; count in the report) + test in `tests/unit/tvsync-merge.test.ts`
- [x] T013 [P] [US1] `POST /api/tv/v1/sessions` in `src/app/api/tv/v1/sessions/route.ts` (requireDevice, ≤ 50, returns stored ids)
- [x] T014 [P] [US1] Add `playCount`/`lastPlayedAt` per concert to the NAS snapshot in `src/lib/tvsync/snapshot.ts` (data-model.md "Derived per concert")
- [x] T015 [P] [US1] `SessionTracker` (research R1: position deltas, pauses/seeks excluded, songs reached after 30 s or crossing the end, finished by the 90% rule) in `tv:data/history/SessionTracker.kt`
- [x] T016 [P] [US1] Tests for pause, seek, song reached, < 30 s dropped in `tvtest:data/history/SessionTrackerTest.kt`
- [x] T017 [US1] `SessionStore` for `files/sessions.json` (data-model.md TV `sessions.json`: newest 500, undelivered kept up to 2,000, delivered flag) in `tv:data/history/SessionStore.kt`
- [x] T018 [US1] Hook the tracker into `tv:player/PlayerScreen.kt` (tick in the 250 ms clock, close on leave/end, save to the store)
- [x] T019 [US1] NAS delivery: write undelivered sessions as `session` changes in `tv:data/nas/ViewingLog.kt` and mark delivered from `manifest.merged` in `tv:data/nas/NasSource.kt`; add `playCount`/`lastPlayedAt` to `tv:data/nas/SnapshotModels.kt`
- [x] T020 [US1] Paired delivery: `postSessions()` in `tv:data/Api.kt` + `CatalogSource` method, retried after playback and at start in `tv:App.kt`

**Checkpoint**: viewings reach the Mac via both paths, exactly once.

## Phase 4: User Story 2 — Watching stats on the Mac (P1)

**Goal**: Settings → Stats Watching section and a year summary. **Independent test**: quickstart step 3.

- [x] T021 [P] [US2] Stats queries in `src/lib/history/stats.ts` (research R11: weeks/months in local time, Monday weeks; tops by count and time; unfinished; share seen; year summary; ignore start > 1 day in future)
- [x] T022 [P] [US2] Tests with a fixture history in `tests/unit/history-stats.test.ts`
- [x] T023 [US2] Clear history server action (confirm, no edit gate) in `src/actions/history.ts`
- [x] T024 [US2] `WatchingStats` component (StatTile, ColumnChart, BarList; empty state explaining how history is recorded; links per FR-010) in `src/components/WatchingStats/{WatchingStats.tsx,WatchingStats.module.scss,index.ts}`
- [x] T025 [US2] Add the section to `src/app/settings/stats/page.tsx` with year links and the clear-history button
- [x] T026 [US2] Year summary page `src/app/settings/stats/year/[year]/page.tsx`
- [x] T027 [US2] Copy for Stats.watching and Year in `messages/en.json`

## Phase 5: User Story 3 — Suggestions and song search (P1)

**Goal**: instant, typo-tolerant suggestions incl. songs, working with the Mac off. **Independent test**: quickstart step 4.

- [x] T028 [P] [US3] `GET /api/tv/v1/index` with ETag in `src/app/api/tv/v1/index/route.ts` built by `src/lib/tv/index.ts` (contracts/viewing-sessions.md; songs via `src/lib/setlist.ts` rules)
- [x] T029 [P] [US3] `CatalogIndex` from the snapshot catalog or the cached `files/index.json` (paired) in `tv:data/search/CatalogIndex.kt` (data-model.md `CatalogIndex`)
- [x] T030 [US3] `SearchIndex` suggestions (research R5: tokens, prefix on last token, Damerau–Levenshtein ≤ ⌊len/5⌋, kind weights, top 12 grouped) in `tv:data/search/SearchIndex.kt`
- [x] T031 [P] [US3] Tests: "brain adams", "summ", accents, Cyrillic, ranking, 3,000-concert timing in `tvtest:data/search/SearchIndexTest.kt`
- [x] T032 [US3] Expose the index from `tv:data/CatalogSource.kt`, `tv:data/nas/NasSource.kt` (local) and `tv:data/Api.kt` (fetch + cache + If-None-Match)
- [x] T033 [US3] Search screen: suggestion list under the field (150 ms debounce, grouped), choose artist/place/year → results, Enter → full results in `tv:ui/SearchScreen.kt`
- [x] T034 [US3] Song results: concerts containing the song with its position; choose → player at that song (`StartAt`) in `tv:ui/SearchScreen.kt` and `tv:App.kt` navigation; strings in `tv/app/src/main/res/values/strings.xml`

## Phase 6: User Story 4 — Voice search (P2)

- [x] T035 [US4] `<queries>` for `android.speech.action.RECOGNIZE_SPEECH` in `tv/app/src/main/AndroidManifest.xml`; mic button shown only when it resolves, result fills the query, error message on no match in `tv:ui/SearchScreen.kt`

## Phase 7: User Story 5 — Viewing on the TV home screen (P2)

- [x] T036 ~~[US5] Spike first: publish one Watch Next program from a debug action and confirm it shows on the real Google TV home (research R7); record result in research.md~~ — already answered by spec 003 Phase 10: Google TV ignores Watch Next from directly installed apps
- [x] T037 [P] [US5] "Recently watched" row (own sessions + `lastPlayedAt`, ≤ 20, no duplicates) in `tv:data/nas/NasSource.kt` home shelves and `tv:ui/HomeScreen.kt`
- [x] T038 [P] [US5] "Most played" row (≥ 2 viewings, by `playCount`) — on Home, since the TV app has no artist page; Mac `src/lib/history/shelves.ts` + GET /home for paired TVs, `tv:data/nas/NasSource.kt` for the NAS copy
- [x] T039 ~~[US5] `ArtProvider` (read-only, `files/watchnext/`) + manifest entry in `tv:data/watchnext/ArtProvider.kt`~~ — dropped with Watch Next (research R7 outcome)
- [x] T040 ~~[US5] `WatchNext` upsert/delete per contracts/tv-links.md, called on progress report/clear/finish; delete all when off in `tv:data/watchnext/WatchNext.kt`~~ — dropped with Watch Next (research R7 outcome)
- [x] T041 ~~[US5] Deep link `concertvault://play/<id>` intent filter + handling (resume) in `tv/app/src/main/AndroidManifest.xml`, `tv:MainActivity.kt`, `tv:App.kt`~~ — dropped with Watch Next (research R7 outcome)
- [x] T042 ~~[US5] Setting "Continue watching on the home screen" (data-model.md Settings `watch_next_enabled`) in `tv:data/Settings.kt` and `tv:ui/SettingsScreen.kt`~~ — dropped with Watch Next (research R7 outcome)

## Phase 8: User Story 6 — Next/previous song on the standard remote (P2)

- [x] T043 [US6] Short press Left/Right on a clean picture = previous/next song, hold = scrub (research R8) in `tv:player/PlayerScreen.kt`

## Phase 9: User Story 7 — On this day (P3)

- [x] T044 [US7] "On this day" shelf from the catalog index (full dates only, years ago label) in `tv:data/nas/NasSource.kt`/home for paired via index, shown in `tv:ui/HomeScreen.kt`

## Phase 10: User Story 8 — Song versions (P3)

- [x] T045 [US8] Versions list (every concert with the song key, oldest first, song length) in `tv:ui/SongVersionsScreen.kt`, opened from search song results (not yet from the player's setlist panel)
- [x] T046 [US8] `VersionsPlayer` with clipped MediaItems (research R9), one viewing per version ≥ 30 s, Back stops, in `tv:player/VersionsPlayer.kt`

## Phase 10b: Settings backup (FR-025–FR-028, added 2026-12-09)

- [x] T050 `SettingsBackup` (no passwords, restore merge) + tests in `tv:data/backup/SettingsBackup.kt`, `tvtest:data/backup/SettingsBackupTest.kt`
- [x] T051 Auto-save after sync, guarded against overwriting a fuller copy, in `tv:App.kt`
- [x] T052 Restore prompt after choosing the catalog folder; Settings rows Save/Restore; "Password needed" status in `tv:ui/RestoreScreen.kt`, `tv:ui/SettingsScreen.kt`, `tv:data/Settings.kt`
- [x] T053 Constitution 3.7.0: TVs may write a password-free settings copy to the sync folder

## Phase 11: Polish

- [x] T047 Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, `./gradlew testDebugUnitTest lintRelease` and fix
- [ ] T048 Build and install 0.4.0 on the TV (`pnpm tv:release`), walk quickstart.md, record results in quickstart.md
- [x] T049 Privacy check: published DB has no `watch_session*` rows; NAS catalog scan (`src/lib/tvsync/scan.ts`) still passes

## Dependencies

- Setup → Foundational → US1 → US2 (needs stored viewings). US3 needs Foundational only (song key) and
  can run in parallel with US1/US2. US4 after US3 (same screen). US5 rows need US1 (sessions); Watch Next
  part (T039–T042) is independent of US1. US6 is independent. US7 needs T029. US8 needs T029/T030.

## Parallel examples

- Foundational: T004+T005 (Mac) alongside T006+T007 (TV).
- US1: T010/T011/T013/T014 (Mac) alongside T015/T016 (TV).
- US3: T028 (Mac) alongside T029–T031 (TV).

## Implementation strategy

MVP = Phases 1–3 (history recorded) — ship early so history starts accumulating; then US2 (stats) and US3
(search), then P2 stories, then P3.

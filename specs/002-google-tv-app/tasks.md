---
description: "Tasks for spec 002: Google TV app and watch list"
---

# Tasks: Google TV App and Watch List

**Input**: `specs/002-google-tv-app/` — plan.md, spec.md, research.md (T1–T15), data-model.md,
contracts/tv-api.md, quickstart.md

**Tests**: Not requested as TDD. Per the constitution (Development Workflow), code that could damage
data or leak private data gets `node --test` coverage: schema, backup, LAN gate, auth, range,
sanitizing. TV app is validated manually via quickstart.md.

**Organization**: by user story. User Story 1 is split in two phases on purpose: **US1-A** is the
Phase 0 playback test (dev token, gate for everything else); **US1-B** adds real pairing after the
watch list (plan.md delivery order).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: US1–US5 from spec.md
- Mac side: `src/`, `tests/unit/`, `server.ts`; TV side: `tv/app/src/main/kotlin/app/concertvault/tv/`
  (abbreviated `tv/…/` below)

---

## Phase 1: Setup

**Purpose**: repository and project scaffolding

- [X] T001 Add `tv/.gradle/`, `tv/**/build/`, `tv/local.properties`, `*.jks`, `*.keystore` to `.gitignore`; add `tv/**` to ESLint `ignores` in `eslint.config.mjs` and to `exclude` in `tsconfig.json`
- [X] T002 Scaffold the Gradle project in `tv/` (`settings.gradle.kts`, root `build.gradle.kts`, `gradle/libs.versions.toml`, wrapper, `app/build.gradle.kts`): package `app.concertvault.tv`, minSdk 28, compileSdk/targetSdk = installed platform (37), Compose BOM + `androidx.tv:tv-material` 1.1.0, Navigation Compose, OkHttp, kotlinx.serialization, Coil 3, DataStore Preferences; Media3 (`exoplayer`, `ui`, `datasource-okhttp`) pinned to the version `org.jellyfin.media3:media3-ffmpeg-decoder` is built for (research T6, T8)
- [X] T003 Configure release signing in `tv/app/build.gradle.kts` from `tv/local.properties` (`signing.storeFile`, passwords) pointing to `~/.android/concert-vault.jks`; document creating the keystore with `keytool` in `specs/002-google-tv-app/quickstart.md` (FR-022)
- [X] T004 [P] Create `tv/app/src/main/AndroidManifest.xml` (LEANBACK_LAUNCHER intent, `android.software.leanback` not required, touchscreen not required, banner), app banner/icon in `tv/app/src/main/res/` from `design/brand/`, and `res/xml/network_security_config.xml` allowing cleartext HTTP (LAN Mac address)
- [X] T005 [P] Add `dev:tv` (`NODE_ENV=development node server.ts`) and `tv:install` (`cd tv && ./gradlew installRelease`) scripts and change `start` to `NODE_ENV=production node server.ts` in `package.json`

---

## Phase 2: Foundational (blocking)

**Purpose**: LAN gate and shared Mac-side modules every story uses

- [X] T006 Implement the pure LAN-gate decision in `src/lib/tv/access.ts`: `isLoopback(address)` (IPv4, IPv6, IPv4-mapped) and `allowRequest({ remote, path, tvAccess })` → loopback: all; other: only `/api/tv/v1/` paths and only when `tvAccess` (research T1)
- [X] T007 [P] Unit tests for T006 in `tests/unit/tv-access.test.ts` (loopback forms, LAN address with access on/off, `/`, `/settings`, `/art/…`, server-action POST to `/`, path traversal like `/api/tv/v1/../../settings`)
- [X] T008 Create `server.ts`: `next({ dev })` + `http.createServer`, apply `allowRequest` using `req.socket.remoteAddress` and the `tv_access` setting (cached ~2 s), `404` empty body when refused, listen on `0.0.0.0` and `PORT` (default 3000), keep `NEXT_TELEMETRY_DISABLED=1` (depends on T006)
- [X] T009 Add `tv_access` to the `setting.key` CHECK and change the `setting` marker in `REBUILT_TABLES` to `'tv_access'` in `src/lib/db/schema.ts`; mirror in `db/postgres/schema.sql`; getter/setter in `src/lib/db/settings.ts` (data-model.md `setting`)
- [X] T010 [P] Implement `src/lib/tv/present.ts`: map catalog rows to contract `ConcertSummary` / `ConcertDetail` / `PlayableFile` (contracts/tv-api.md), never including paths, source ids/names or notes (FR-010); quality via `src/lib/resolution-tone.ts`
- [X] T011 [P] Unit test `tests/unit/tv-present.test.ts`: serialized output of a fixture concert contains no `rel_path`, source path, source name or notes
- [X] T012 [P] Implement `src/lib/tv/range.ts` (single-range parse incl. `a-`, `-n`, unsatisfiable → 416 info; content type by extension) and `tests/unit/tv-range.test.ts` (research T3)
- [X] T013 [P] Implement `src/lib/tv/playlist.ts` `tvPlaylist(files)`: Blu-ray folder → largest `BDMV/STREAM` file; otherwise natural order (reuse sort from `src/lib/play/vlc.ts`), and `tests/unit/tv-playlist.test.ts` (research T4)
- [X] T014 [P] Implement `src/lib/tv/keep-awake.ts`: reference-counted `caffeinate -i` via `execFile`, released 2 min after the last stream ends, no-op off macOS (research T10, FR-012)
- [X] T015 [P] Extract artwork file serving from `src/app/art/[id]/[size]/route.ts` into `src/lib/artwork/serve.ts` and use it there (shared with the TV art route)
- [X] T016 Create the API helper `src/app/api/tv/v1/_lib/respond.ts`: JSON error shape `{ error }`, `requireDevice(request)` placeholder that (until US1-B) accepts only `Bearer $CONCERT_VAULT_TV_DEV_TOKEN` when `NODE_ENV !== "production"` (research T15, T13)
- [X] T017 `GET /api/tv/v1/info` in `src/app/api/tv/v1/info/route.ts` → `{ app: "concert-vault", api: 1 }` (contracts/tv-api.md)

**Checkpoint**: `pnpm dev:tv`; from another machine `/` → 404 and `/api/tv/v1/info` → JSON (with `tv_access` on).

---

## Phase 3: User Story 1-A — Playback test on the real TV (Priority: P1) 🎯 Phase 0

**Goal**: prove SC-002 on the Chromecast with Google TV + receiver before building UI.

**Independent test**: quickstart.md → "Phase 0"; results in `specs/002-google-tv-app/phase0-results.md`.

- [X] T018 [US1] `GET|HEAD /api/tv/v1/media/[fileId]` in `src/app/api/tv/v1/media/[fileId]/route.ts`: resolve file via DB + `absoluteTargets` guard, offline/missing → 404 `unavailable`, ranges via T012, `Readable.toWeb(createReadStream)`, hold keep-awake (T014) for the stream's lifetime
- [X] T019 [P] [US1] `GET /api/tv/v1/art/[id]/[size]` in `src/app/api/tv/v1/art/[id]/[size]/route.ts` using `src/lib/artwork/serve.ts`
- [X] T020 [US1] Dev-only `GET /api/tv/v1/dev/samples` in `src/app/api/tv/v1/dev/samples/route.ts`: one `ConcertDetail` per container × video codec × audio codec combination present (query `media_file`), 404 in production
- [X] T021 [P] [US1] TV data layer: `tv/…/data/Settings.kt` (DataStore: address, token, audio mode), `tv/…/data/Models.kt` (contract types, kotlinx.serialization), `tv/…/data/Api.kt` (OkHttp client adding `Authorization`, base URL from settings, `info`, `devSamples`, `concert`)
- [X] T022 [P] [US1] `tv/…/player/PlayerFactory.kt`: ExoPlayer with `DefaultRenderersFactory` + `EXTENSION_RENDERER_MODE_ON` and the FFmpeg audio renderer, `OkHttpDataSource.Factory` with the bearer header, audio mode "Automatic / Always decode on TV" (research T5)
- [X] T023 [US1] `tv/…/player/PlayerScreen.kt`: `PlayerView` in `AndroidView`, playlist from `ConcertDetail.playlist`, remote play/pause/seek/back (FR-017), clear error overlay naming the failing codec/container (spec edge case), shows current audio format for the test log
- [X] T024 [US1] `tv/…/ui/ConnectScreen.kt` (address + token fields, calls `info`, checks `api == 1` per FR-013) and a minimal sample list screen; wire navigation in `tv/…/App.kt` and `tv/…/MainActivity.kt`; strings in `tv/app/src/main/res/values/strings.xml` (FR-019)
- [ ] T025 [US1] Run quickstart.md "Phase 0" on the TV; record every sample in `specs/002-google-tv-app/phase0-results.md`; update research.md T5–T7 with the outcome — *partial 2026-11-30: DTS + DD pass through; TrueHD, PCM, M2TS still to test*

**Checkpoint / gate**: DTS and TrueHD play with sound in at least one audio mode → continue. Otherwise stop and revisit research T5/T6.

---

## Phase 4: User Story 2 — Watch list in the web app (Priority: P1)

**Goal**: My list on the Mac, working in production mode, backed up, never published.

**Independent test**: quickstart.md → "Watch list".

- [X] T026 [US2] Add `watchlist_entry` (data-model.md `watchlist_entry.concert_id`, `watchlist_entry.added_at`) to `TABLES` in `src/lib/db/schema.ts` and `db/postgres/schema.sql`
- [X] T027 [US2] `src/lib/db/watchlist.ts`: `addToList` (idempotent, keeps original `added_at`), `removeFromList`, `isInList`, `listIds`, per data-model.md `watchlist_entry`
- [X] T028 [P] [US2] `tests/unit/watchlist.test.ts`: idempotent add/remove, cascade on concert delete, missing concert keeps entry
- [X] T029 [US2] Add `list: boolean` to `CatalogState` (parse `list=1`, serialize, default false) in `src/lib/search/url-state.ts`; apply as a join in `catalogQuery` in `src/lib/db/queries.ts`; make `queryPublished` in `src/lib/publish/catalog.ts` ignore it (data-model.md "Catalog URL state")
- [X] T030 [P] [US2] Extend `tests/unit/catalog-query.test.ts` with `list=1` combined with `q` and sort
- [X] T031 [US2] Add a "My list" shelf (newest first, hidden when empty, links to `/catalog?list=1`) to `src/lib/shelves/home.ts`
- [X] T032 [US2] Server action `src/actions/watchlist.ts` (`setInMyList({ concertId, inList })` — explicit state, so retries are idempotent), **without** the `EDITING_ENABLED` gate (research T12), revalidating home, catalog and concert paths
- [X] T033 [US2] `src/components/MyListButton/{MyListButton.tsx, MyListButton.module.scss, index.ts}` (load `frontend-rules` + modern-web-guidance first; optimistic toggle, `aria-pressed`, copy from `messages/en.json`); place it in `ConcertHero` and on poster cards
- [X] T034 [P] [US2] Catalog toolbar control for the My list filter, reflected in the URL (constitution V), in the existing `CatalogToolbar` component
- [X] T035 [US2] Add `watchlist_entry` to `EXPORTED_TABLES` in `src/lib/backup/format.ts`; make it optional in `validateBackup` / `importCatalog` in `src/lib/backup/import.ts` (research T11)
- [X] T036 [P] [US2] Extend `tests/unit/backup.test.ts` (round-trip with My list; old backup without the table imports), `tests/unit/portability.test.ts` (Postgres parity) and `tests/unit/publish.test.ts` (no watch list data in the snapshot)
- [X] T037 [P] [US2] Copy for My list button, shelf and filter in `messages/en.json`; note the viewing-data exception next to the dev-only editing rule in `CLAUDE.md` and `src/lib/edit-mode.ts` comment

**Checkpoint**: watch list works in `pnpm build && pnpm start`.

---

## Phase 5: User Story 1-B — Pairing and access control (Priority: P1)

**Goal**: real pairing replaces the dev token (FR-006–FR-010, SC-001, SC-006).

**Independent test**: quickstart.md → "Pairing and access".

- [X] T038 [US1] Add `paired_device` (data-model.md `paired_device.id`, `.name`, `.token_hash`, `.paired_at`, `.last_seen_at`) to `src/lib/db/schema.ts` and `db/postgres/schema.sql`; keep it out of `EXPORTED_TABLES` (FR-022)
- [X] T039 [US1] `src/lib/tv/auth.ts`: in-memory pairing code per data-model.md "Pairing code" (`code`, `expiresAt`, `attempts`), `pair(code, name)` → token (32 bytes base64url, store SHA-256), `verify(token)` with `timingSafeEqual`, `last_seen_at` throttled to 1/min, `removeDevice`, `listDevices` (research T2)
- [X] T040 [P] [US1] `tests/unit/tv-auth.test.ts`: expiry, single use, 5-attempt lockout (423), revoked token rejected, token never stored in clear, `paired_device` absent from backup export
- [X] T041 [US1] `POST /api/tv/v1/pair` in `src/app/api/tv/v1/pair/route.ts` (400/409/423 per contracts/tv-api.md); switch `requireDevice` in `src/app/api/tv/v1/_lib/respond.ts` to `verify`; delete `src/app/api/tv/v1/dev/samples/route.ts` and the dev-token path — *dev token removed; `dev/samples` kept (dev only, paired devices only) until US3 replaces the playback-test screen*
- [X] T042 [P] [US1] `src/lib/tv/addresses.ts`: non-internal IPv4 addresses + port for display (research T14)
- [X] T043 [US1] Server actions `src/actions/tv.ts`: toggle `tv_access`, generate code, remove device
- [X] T044 [US1] Settings → TV page `src/app/settings/tv/page.tsx` (access toggle, addresses to type, code with countdown, devices table with remove) using `SettingsGroup`/`SettingsRow`; add "TV" to `SettingsNav`; copy in `messages/en.json` (load `frontend-rules` + modern-web-guidance first)
- [X] T045 [US1] TV: pairing flow in `tv/…/ui/ConnectScreen.kt` (address + 6-digit code + device name → store token), "Not paired" / "Can't reach the Mac" states with Retry and Change address (spec edge cases), 401 anywhere → back to Connect — *a 401 anywhere, including during playback, returns to pairing*

**Checkpoint**: pair the Chromecast in under a minute; remove it → it must pair again.

---

## Phase 6: User Story 3 — Browse the catalog on the TV (Priority: P2)

**Goal**: home rows, concert page, My list toggle on the TV (FR-009, FR-018).

**Independent test**: quickstart.md → "TV app".

- [X] T046 [US3] `GET /api/tv/v1/home` in `src/app/api/tv/v1/home/route.ts`: featured + shelves from `src/lib/shelves/home.ts` with titles rendered from `messages/en.json` via next-intl (research T9), My list first, ≤ 24 items
- [X] T047 [P] [US3] `GET /api/tv/v1/concerts/[id]` in `src/app/api/tv/v1/concerts/[id]/route.ts` (detail + `tvPlaylist` + `inMyList`)
- [X] T048 [P] [US3] `PUT|DELETE /api/tv/v1/watchlist/[concertId]` in `src/app/api/tv/v1/watchlist/[concertId]/route.ts` using `src/lib/db/watchlist.ts`
- [X] T049 [US3] TV theme in `tv/…/ui/theme/` from `src/styles/tokens.scss` colors (dark), focus scale/glow — *Phase 0 Palette kept (same tokens); focus = scale 1.1 + light ring on cards*
- [X] T050 [US3] `tv/…/ui/HomeScreen.kt`: immersive featured backdrop + `LazyColumn` of `LazyRow` poster cards (2:3), Coil with auth header, focus restore on Back
- [X] T051 [US3] `tv/…/ui/ConcertScreen.kt`: backdrop, artist/title/date/venue/city/duration/quality/plot, Play, My list toggle, unavailable state with Play disabled
- [X] T052 [P] [US3] `tv/…/ui/SettingsScreen.kt`: Mac address, audio mode, unpair; reachable from Home

**Checkpoint**: browse, open, add to My list on TV → visible on the Mac after reload (SC-005).

---

## Phase 7: User Story 4 — Search on the TV (Priority: P2)

**Independent test**: same query on TV and web returns the same concerts.

- [X] T053 [US4] `GET /api/tv/v1/catalog` in `src/app/api/tv/v1/catalog/route.ts`: `parseCatalogState` + `catalogQuery` with grouping off, `present.ts` mapping
- [X] T054 [US4] `tv/…/ui/SearchScreen.kt`: text field (on-screen keyboard / voice typing), debounced query, results grid, "No results" state; entry point on Home

---

## Phase 8: User Story 5 — Resume, watched, Continue watching (Priority: P3)

**Independent test**: quickstart.md → "Resume and watched".

- [X] T055 [US5] Add `playback_progress` (data-model.md `playback_progress.concert_id`, `.media_file_id`, `.position_seconds`, `.played_seconds`, `.duration_seconds`, `.watched`, `.watched_at`, `.updated_at`) to `src/lib/db/schema.ts` and `db/postgres/schema.sql`
- [X] T056 [US5] `src/lib/db/progress.ts`: `report` (90% rule, state transitions per data-model.md `playback_progress`), `clear`, `markWatched`, `continueWatching` (≥ 30 s, < 90%, newest first), `resumeFor`
- [X] T057 [P] [US5] `tests/unit/progress.test.ts`: transitions, 90% threshold, Continue watching filter/order, cascade and SET NULL on file removal
- [X] T058 [US5] Add `playback_progress` to `EXPORTED_TABLES` (optional on import) in `src/lib/backup/format.ts` / `import.ts`; extend `tests/unit/backup.test.ts` and `tests/unit/publish.test.ts`
- [X] T059 [US5] Routes `src/app/api/tv/v1/progress/[concertId]/route.ts` (PUT, DELETE) and `src/app/api/tv/v1/progress/[concertId]/watched/route.ts` (POST); include `progress`/`resume` in `present.ts` output
- [X] T060 [US5] "Continue watching" shelf (first) in `src/lib/shelves/home.ts` (web + TV home); web actions `src/actions/progress.ts` (mark watched / unwatched, no `EDITING_ENABLED` gate) with a control on the concert page; copy in `messages/en.json`
- [X] T061 [US5] `tv/…/player/ProgressReporter.kt`: report every 15 s, on pause and on stop; Resume / Start over prompt in `tv/…/ui/ConcertScreen.kt`; watched badge on cards

---

## Phase 9: Polish & cross-cutting

- [X] T065 Cinematic TV UI (owner request 2026-11-30, inspired by Cinaura's player/feel, own design): immersive Home (backdrop follows focus, band logo + details above clean poster rows), cinematic concert page with setlist row, Figtree font (OFL, bundled; `tv/licenses/`) and a quieter type scale, compact pill buttons; API adds `backdrop`/`logo`/`color` to summaries
- [X] T066 Songs/chapters: API adds `title` (one file per song) and named `chapters` to `PlayableFile` (reusing `src/lib/setlist.ts`); TV player with own controls (song ticks on the bar, previous/next song, remote media keys), setlist side panel with "Now playing", song toast, optional Stats overlay; start playback from any song
- [X] T067 Web-style TV Home (owner request 2026-12-01): header like the web (brand, Home · Concerts, Search and Settings icons), "Featured tonight" spotlight, and a **Concerts** grid of the whole catalog paged from `GET /catalog?page=` (`tv/…/ui/ConcertsScreen.kt`)
- [X] T068 Netflix-style row cards (`tv/…/ui/ShelfCard.kt`): after a short pause the focused poster pops up over its neighbours as a wide card (backdrop, logo, show, year · length, quality badge; Play/Resume, My list, More info buttons chosen with Down/Left/Right/OK while focus stays on the card); rows don't reflow or pivot (scroll only at the edges); cards near the right edge open leftwards; the spotlight folds away while in the rows; quality badge only on the open card
- [X] T069 YouTube-style player controls: frosted pills under a thin chaptered bar (play/pause, time, current song ›; previous, next, setlist and stats grouped on the right), red seek thumb
- [X] T070 Chapter previews: `GET /thumbs/:fileId?t=` (`src/lib/tv/thumbs.ts`, ffmpeg, one at a time, cached in `<data>/thumbs/`; contract in `contracts/tv-api.md`, tests `tests/unit/tv-thumbs.test.ts`); frames in the player's setlist panel and as gradient song cards on the concert page (`previewSecond` in `tv/…/data/Setlist.kt`)
- [X] T071 Netflix-TV style rails: focused card pinned left and open, the row slides under it, the page slides so the focused rail sits at the top; cards are fixed-size and only moved, clipped and faded (`tv/…/ui/Rail.kt`, `RailStack.kt`, used by Home)
- [X] T072 Concerts tab like the web catalog: sort, group by band (one rail per band), My list and genre chips over the same rails; `GET /browse` (`src/lib/tv/browse.ts`, contract in `contracts/tv-api.md`, tests `tests/unit/tv-browse.test.ts`; `tv/…/ui/ConcertsScreen.kt`)
- [X] T062 [P] Update `README.md` (running with TV access, `pnpm dev:tv`, `pnpm tv:install`) and `specs/002-google-tv-app/quickstart.md` with anything learned
- [ ] T063 [P] Performance pass against SC-003/SC-004 on the Chromecast (image sizes `sm` for rows, prefetch next row, player buffer settings); note results in `phase0-results.md`
- [X] T064 Run gates: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `cd tv && ./gradlew lint assembleRelease`; run the whole quickstart.md on the TV

---

## Dependencies & execution order

- **Setup (T001–T005)** → **Foundational (T006–T017)** → **US1-A (T018–T025, gate)**.
- **US2 (T026–T037)** depends only on Foundational; it can run in parallel with US1-A on the Mac side.
- **US1-B (T038–T045)** after US1-A (replaces the dev token).
- **US3 (T046–T052)** after US1-B and US2 (needs pairing and the watch list).
- **US4 (T053–T054)** after US3 (Home entry point; API part can start after US1-B).
- **US5 (T055–T061)** after US3 (player + concert screen).
- **Polish** last.

```
Setup → Foundational → US1-A (gate) ─┬─▶ US1-B ─▶ US3 ─┬─▶ US4
                     └─▶ US2 ────────┘                 └─▶ US5 ─▶ Polish
```

## Parallel examples

- **Foundational**: T007, T010+T011, T012, T013, T014, T015 together after T006.
- **US1-A**: T019 (art route) ∥ T021 (TV data) ∥ T022 (player factory), then T023–T024.
- **US2**: T028, T030, T034, T036, T037 in parallel once T026–T027 and T029 are in.
- **US3**: T047 ∥ T048 on the Mac while T049–T050 are built on the TV side.

## Implementation strategy

1. **MVP = US1-A**: a working player on the real TV, which answers the one question that could sink
   the project (do DTS/TrueHD/M2TS play).
2. **US2** next: the watch list is useful in the web app on its own.
3. **US1-B → US3 → US4**: a real, paired TV app.
4. **US5** last: resume and Continue watching.
5. After each phase: its quickstart section, `pnpm typecheck && pnpm lint && pnpm test`, commit.

---

description: "Task list for the Concert Catalog feature"
---

# Tasks: Concert Catalog

**Input**: Design documents from `/specs/001-concert-catalog/`

**Prerequisites**: plan.md, spec.md, research.md (R1–R15), data-model.md, contracts/
(url-state, server-interface, ui-screens, export-format, postgres-export), quickstart.md

**Tests**: the spec doesn't ask for tests. Following the constitution ("code that could damage
data SHOULD have automated tests") and research R8, only data-risk code gets unit tests: name
parsing, concert recognition, the source-overlap check, sync merging, artwork ranking, duplicate
grouping, single-concert refresh and bulk rename, the export–import round trip, and Postgres
portability. They run with `node --test`. Everything else, including all visual work, is checked
by hand with quickstart.md.

**Organization**: tasks are grouped by user story, in priority order: US1 (P1), then US2 and US6
(P2), then US3, US4, US5 and US7 (P3).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependencies on unfinished tasks)
- **[Story]**: which user story the task belongs to (US1–US7)
- Paths follow plan.md (`src/`, `db/`, `tests/`, `scripts/` at the repository root)
- **Every UI task** (any component, page or SCSS):
  1. Load the owner's `frontend-rules` skill (the boats-web rules) and follow `css-styling.mdc`,
     `html-rules.mdc` and `component-patterns.mdc`.
  2. Run Google's `modern-web-guidance` (`npx -y modern-web-guidance@latest search …`, then
     `retrieve`) for the guide named in the task. The guides used here are `carousel`, `hovercard`,
     `dialog`, `navigation-drawer`, `animate-to-from-top-layer`, `same-document-transitions`,
     `optimize-image-priority`, `motion` and `accessibility`.
  3. Where they disagree, `frontend-rules` wins: no `!important`, no polyfill packages, and newer
     features only as progressive enhancement (research R13).
- **Component paths**: `src/components/[ui/]Name/Name.tsx` and `Name.module.scss` always come with
  an `index.ts` in the same folder (`component-patterns.mdc`). **No Storybook and no `.stories.tsx`
  files**: the owner decided this, overriding that rule.
- **Copy**: every visible string is a key in `messages/en.json`, read with `useTranslations()` or
  `getTranslations()`. There's no hardcoded text.
- **Pages** (`src/app/**/page.tsx`) only fetch data and render wrapper `<div>`s plus components
  (`html-rules.mdc` → Page Structure). Every task that says "build the X page" means a page file
  plus the components it delegates to.

---

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Create the Next.js 16 App Router project at the repository root with TypeScript strict mode and a `src/` directory, keeping existing `.specify/` and `.claude/` intact: `package.json` (`"engines": { "node": ">=22.18" }`), `tsconfig.json` (`@/*` → `src/*`), `next.config.ts` (with `sharp` and `music-metadata` in `serverExternalPackages`, and the next-intl plugin), `src/app/layout.tsx`. Also create `CLAUDE.md`, which instructs agents to load the `frontend-rules` skill and run `modern-web-guidance` (search → retrieve) before any UI work, states that `frontend-rules` wins conflicts except where the owner overrides it (no Storybook or `.stories.tsx` files in this project), and records the browser policy from research R13
- [X] T002 Install dependencies `music-metadata`, `sharp`, `next-intl` and `lucide-react`, and dev dependencies `sass`, `eslint`, `eslint-config-next`, and `@types/node`, in `package.json` (plan.md Complexity Tracking — no others, and no polyfill packages, per research R13)
- [X] T003 [P] Configure ESLint with `eslint-config-next` in `eslint.config.mjs`; next-intl single-locale mode in `src/i18n/request.ts` with `messages/en.json`; and the scripts `dev`, `build`, `start`, `typecheck` (`tsc --noEmit`), `lint`, `test` (`node --test tests/unit/`), `fixture`, `fixture:hash` in `package.json`
- [X] T004 [P] Create `.gitignore` covering `node_modules/`, `.next/`, `data/`, `fixtures/`
- [X] T005 [P] Create the semantic tokens (`--background`, `--on-background`, `--surface`, `--surface-container`, `--surface-container-high`, `--on-surface`, `--on-surface-variant`, `--outline`, `--primary`, `--on-primary`, `--error`, `--on-error`, plus radius, spacing, motion and z-index tokens, with the dark values from research R13) in `src/styles/tokens.scss`; the `typo.*` mixins (`hero`, `h1`–`h5`, `body`, `meta`) in `src/styles/_typo.scss`; the mixins (focus-visible ring with the `--primary` token, line clamp, visually hidden) in `src/styles/mixins.scss`; and the global styles (system font stack, no web fonts, `color-scheme: dark`, `interpolate-size: allow-keywords` on `:root`, a body on `--background`) in `src/styles/globals.scss`. There are no literal colors outside `tokens.scss` (`css-styling.mdc`)

---

## Phase 2: Foundational (Blocking Prerequisites)

**⚠️ CRITICAL**: no user story work can begin until this phase is complete.

- [X] T006 Implement the database connection module with `node:sqlite` `DatabaseSync`, opening `<CONCERT_VAULT_DATA_DIR or ./data>/concert-vault.db` (creating the directory and `artwork/`), enabling WAL mode and foreign keys, and exporting a single shared instance across hot reloads, in `src/lib/db/connection.ts` (research R1)
- [X] T007 Create the schema (run idempotently at connection time) in `src/lib/db/schema.ts` with the tables `source`, `concert`, `media_file`, `artwork`, `artist_lookup`, `setting`, `duplicate_dismissal`, `sync_run` and `sync_source`, matching every field in data-model.md and its portability rules (UUID `TEXT` keys; only `TEXT`/`INTEGER`/`REAL`; no `AUTOINCREMENT` or `WITHOUT ROWID`). This includes the unique constraints on data-model.md `source.path`, `source.name` (ignoring case), (`concert.source_id`, `concert.rel_path`), (`media_file.concert_id`, `media_file.rel_path`), `artist_lookup.id`, (`artwork.concert_id`, `artwork.origin`, `artwork.source_ref`, `artwork.role`) and (`duplicate_dismissal.dup_key`, `duplicate_dismissal.members_signature`). It adds CHECK constraints for the enumerations `concert.kind`, `concert.media_type`, `concert.status`, `concert.is_preferred`, `artwork.origin`, `artwork.role` (with `logo` only for artist artwork), the exactly-one rule on `artwork.concert_id`/`artwork.artist_key`, `artist_lookup.state`, `artist_lookup.pinned`, `sync_run.scope`, `sync_run.state` and `sync_source.state`. It sets the defaults for `concert.notes`, `concert.is_preferred`, `artist_lookup.pinned` and `sync_source.skipped`. It uses cascading deletes from `concert.source_id`, `media_file.concert_id`, `artwork.concert_id` and `sync_source.run_id`; sets `sync_source.source_id`, `concert.poster_artwork_id` and `concert.backdrop_artwork_id` to null when their target is deleted; and creates the indexes listed under data-model.md `concert` and `artwork`
- [X] T008 [P] Write the Postgres schema `db/postgres/schema.sql` declaring the same tables, columns, constraints and indexes as T007, using the type map in contracts/postgres-export.md (`uuid`, `text`, `bigint`, `double precision`, `boolean`, `timestamptz`, `jsonb`), with `CREATE TABLE IF NOT EXISTS`
- [X] T009 [P] Implement the type map in `src/lib/portability/types.ts`, as the single source for each column's portable type (data-model.md types → SQLite and Postgres; contracts/postgres-export.md). It is used by T007, the SQL export and the parity test
- [X] T010 [P] Implement text normalization (lowercase, NFD, strip combining marks, trim, collapse whitespace) and `sortKeyArtist` (drops a leading "the ", "a " or "an "; FR-015) in `src/lib/search/normalize.ts` (research R5)
- [X] T011 [P] Implement the date helpers in `src/lib/parse/date.ts`: validate the formats allowed for data-model.md `concert.scanned_date` and `concert.date_override` (including real-calendar checks), derive data-model.md `concert.sort_date`, extract the year and decade, and report whether a date is a full date
- [X] T012 [P] Implement `artistKey(name)` for data-model.md `concert.artist_key` and `artist_lookup.artist_key`, `dupKey(artistKey, date)` for data-model.md `concert.dup_key` (null unless the date is a full date; research R10), and `membersSignature(members)` for data-model.md `duplicate_dismissal.members_signature`, in `src/lib/duplicates/keys.ts`, using T010 and T011
- [X] T013 Implement the concert write helper in `src/lib/db/concerts.ts`. It generates UUIDs, computes the effective values (data-model.md "Effective value"), and recomputes the derived fields data-model.md `concert.search_text`, `concert.sort_date`, `concert.sort_artist`, `concert.artist_key` and `concert.dup_key` on every insert or update. It resets data-model.md `concert.is_preferred` when `dup_key` changes. It also provides `getConcert(id)`, `listMediaFiles(concertId)` and `setOverrides(id, partial)`
- [X] T014 [P] Implement the source repository in `src/lib/db/sources.ts`: list, add, rename, relocate and remove (the cascade removes concerts, media files and concert artwork, deletes those artwork cache files, and deletes dismissals whose signature names the source); `isOnline(source)` (computed, per data-model.md `source`); and per-source counts of concerts and concerts with notes
- [X] T015 [P] Implement the settings repository for the keys and defaults allowed in data-model.md `setting.key` in `src/lib/db/settings.ts`, and the shared result type and readable-error helper in `src/lib/result.ts` (contracts/server-interface.md)
- [X] T016 [P] Build the shared components required by `html-rules.mdc`, adapted to this project (contracts/ui-screens.md "Shared components"), each in its own folder under `src/components/ui/` with `.tsx`, `.module.scss` and `index.ts`: `Heading` (`as`/`size`), `Button` (`label`, `variant` primary, secondary, ghost or danger, `icon`/`iconAfter` as Lucide names, `href` renders a `Link`, `size`), `Input`, `Select` and `Textarea` (with a `label` prop and `full`), `Modal` (a native `<dialog>` with `showModal()`, `aria-labelledby`, a `closedby` prop, a `cancel` guard, and `@starting-style` entry and exit — guides `dialog` and `animate-to-from-top-layer`), `Section`, `EmptyState` (`icon`, `title`, `description`, `action`, `bordered`), `Chip` and `Skeleton`
- [X] T017 [P] Build `GeneratedPoster` (an SVG 2:3 poster with artist, date and venue on a two-color gradient chosen from a 12-pair AA-safe palette by a hash of the artist key; research R11) in `src/components/ui/GeneratedPoster/GeneratedPoster.tsx` and `src/components/ui/GeneratedPoster/GeneratedPoster.module.scss`
- [X] T018 Build `Poster` (2:3; takes an optional artwork `{ id, dominantColor, placeholder }` and falls back to `GeneratedPoster`; dominant-color background, blurred placeholder, fade-in, fixed box so there's no layout shift; badges for Missing, Offline and the duplicate count; never shows a broken image, swapping to the fallback on error) in `src/components/ui/Poster/Poster.tsx` and `src/components/ui/Poster/Poster.module.scss` (FR-039, FR-043, SC-011)
- [X] T019 Build the app shell: `TopBar` (transparent → blurred after scrolling, pill navigation Home, Catalog, Duplicates, Sources, a search icon that expands, a sync indicator and Settings) and `OfflineBanner` (lists offline sources), in `src/app/layout.tsx`, `src/components/TopBar/TopBar.tsx`, `src/components/TopBar/TopBar.module.scss`, `src/components/OfflineBanner/OfflineBanner.tsx` and `src/components/OfflineBanner/OfflineBanner.module.scss`

**Checkpoint**: the database opens, both schemas exist, and the shell and poster primitives
render.

---

## Phase 3: User Story 1 - Add my source folders, sync, and see the catalog (Priority: P1) 🎯 MVP

**Goal**: add several source folders, sync all of them or one, watch progress, and see every
concert as a poster grid (generated posters for now) with its source. Offline sources are
skipped safely, and files are never touched.

**Independent Test**: quickstart.md scenarios 1–5 and 20.

### Tests for User Story 1 (data-risk only) ⚠️

- [X] T020 [P] [US1] Unit tests for name parsing in `tests/unit/parse-name.test.ts`, covering every pattern in research R3 (separators, partial dates, taper shorthand `gd77-05-08` giving a date only, and unparseable names giving all fields null)
- [X] T021 [P] [US1] Unit tests for concert recognition in `tests/unit/recognize.test.ts`, covering FR-002 rules 1–3 in order, merging of disc subfolders (`CD1`, `Disc 2`, `VIDEO_TS`) and ignoring non-media files, using an in-memory directory listing
- [X] T022 [P] [US1] Unit tests for the source-overlap check in `tests/unit/source-paths.test.ts`, covering equal, inside, containing, sibling-with-shared-prefix (allowed), trailing slashes, symlinks resolved through realpath, and relocating a source to its own path (allowed)
- [X] T023 [P] [US1] Unit tests for sync merging in `tests/unit/merge.test.ts`. A sync changes only the fields listed under data-model.md "State transitions", and never changes `concert.artist_override`, `concert.date_override`, `concert.venue_override`, `concert.city_override`, `concert.notes`, `concert.added_at`, `concert.poster_artwork_id`, `concert.backdrop_artwork_id` or (when `dup_key` is unchanged) `concert.is_preferred`. They also cover present → missing → present; an offline source and an interrupted walk marking 0 concerts missing (SC-009); a one-source sync leaving other sources untouched; relocating keeping concerts and their ids; and new concerts getting UUID ids. They run against a database in a temporary data directory

### Implementation for User Story 1

- [X] T024 [P] [US1] Implement the name parser in `src/lib/parse/name.ts` (research R3), using T011. T020 must pass
- [X] T025 [P] [US1] Define the media extension lists (FR-003), the image extensions and name rankings (research R11), and the disc-folder pattern (research R3) in `src/lib/scan/media-types.ts`
- [X] T026 [P] [US1] Implement source path validation and the overlap rule for data-model.md `source.path` (whole-segment comparison, realpath, optionally excluding one source id; research R2) in `src/lib/sources/paths.ts`. T022 must pass
- [X] T027 [US1] Implement the pure concert-recognition function (tree → `{ relPath, kind, mediaFiles[], imageFiles[] }`) in `src/lib/scan/recognize.ts`, applying FR-002 rules 1–3. It produces data-model.md `concert.rel_path` and `concert.kind`, and collects the image files that US6 will use. T021 must pass
- [X] T028 [US1] Implement the read-only folder walker in `src/lib/scan/walk.ts`, using `fs.promises.opendir` and `stat` only (Principle IV, FR-012). It skips hidden entries, collects unreadable paths for data-model.md `sync_source.skipped`, and reports whether the walk completed
- [X] T029 [P] [US1] Implement tag and duration reading with `music-metadata` in `src/lib/scan/tags.ts`: full tags (artist, date, venue, city and the first embedded picture, returned for later use) for the first 3 media files of a concert, and header-only durations (`duration: false`, `skipCovers: true`) for every media file, giving data-model.md `media_file.duration_seconds` (research R3)
- [X] T030 [US1] Implement the concert-details resolver in `src/lib/scan/details.ts`: tags, then name, then null for each field. It derives data-model.md `concert.format`, `concert.media_type`, `concert.total_bytes` and `concert.duration_seconds` (the sum of known durations, or null)
- [X] T031 [US1] Implement the per-source sync merge in `src/lib/scan/merge.ts`. It upserts by (data-model.md `concert.source_id`, `concert.rel_path`), writing only the scan-owned fields through T013, sets `concert.status` and `concert.scanned_at`, replaces `media_file` rows, and sets `concert.added_at` only on insert. Only after a completed walk does it mark unseen concerts `missing`. It uses transactions of 200 (research R4), and exposes a hook that runs after each concert is merged (used by US6's artwork step). T023 must pass
- [X] T032 [US1] Implement the sync runner in `src/lib/scan/runner.ts`: a single `running` data-model.md `sync_run` at a time; leftover runs marked `interrupted` at startup; one `sync_source` row per source in scope; sources processed one at a time, with offline sources marked `offline` and left unchanged; progress counters; `done` or `failed`; `source.last_synced_at` updated; and only the last 20 runs kept (research R4). It also exports `syncPaths(sourceId, relPaths[])` for US7's single-concert refresh
- [X] T033 [P] [US1] Implement the server actions `listFolders` (with `/Volumes` shortcuts), `addSource`, `renameSource` (validating data-model.md `source.name`), `relocateSource`, `removeSource` (report, then confirm) and `getSources` in `src/actions/sources.ts` (contracts/server-interface.md "Sources")
- [X] T034 [P] [US1] Implement the `startSync` action in `src/actions/sync.ts`, and the `GET` route in `src/app/api/sync/status/route.ts` (contracts/server-interface.md "Syncing")
- [X] T035 [US1] Build the folder picker modal (home and `/Volumes` shortcuts, subfolders, parent, path field, validation and overlap errors) in `src/components/FolderPicker/FolderPicker.tsx` and `src/components/FolderPicker/FolderPicker.module.scss`, using `Modal` (T016)
- [X] T036 [US1] Build the Sources page in `src/app/sources/page.tsx` (now `src/app/settings/sources/page.tsx`, FR-070), `src/components/SourceCard/SourceCard.tsx` and `src/components/SourceCard/SourceCard.module.scss` (contracts/ui-screens.md "Sources"). It has the online dot, count and last sync; rename, change location, remove (with a confirmation stating the concerts and notes that will be lost) and "Sync this source"; and "Add source" and "Sync all". `/`, `/catalog` and `/duplicates` redirect here when no sources exist (acceptance scenario 1.1)
- [X] T037 [US1] Build the sync panel (progress per source, polled every second; a summary of added, updated, missing, skipped with reasons, or Offline; FR-010) in `src/components/SyncPanel/SyncPanel.tsx` and `src/components/SyncPanel/SyncPanel.module.scss`, and connect the TopBar sync indicator in `src/components/TopBar/TopBar.tsx` *(implemented: panel on Catalog and Sources; the TopBar indicator is deferred to the TopBar actions work in US6)*
- [X] T038 [US1] Implement the basic catalog query (all sources, newest first, 60 per page, total count, joined to the source name and online state) in `src/lib/db/queries.ts`
- [X] T039 [US1] Build the catalog page `src/app/catalog/page.tsx` with `src/components/PosterGrid/PosterGrid.tsx` and `src/components/PosterGrid/PosterGrid.module.scss`: an auto-fill grid of `Poster` (T018), each with the artist, date and source under it; pagination; the empty state before the first sync; and the SyncPanel. Until US6, `src/app/page.tsx` redirects to `/catalog`
- [X] T040 [US1] Build the fixture script in `scripts/fixture.ts`: `fixtures/source-a/` and `fixtures/source-b/` exactly as in the quickstart.md tables, with media stubs, a `folder.jpg`, embedded cover art in the Sigur Rós FLACs, and 10-second ffmpeg color-bar MKVs (or a stub file plus a warning when ffmpeg is missing); `--large` for 10,000 concerts in `fixtures/source-large/`; and `fixture:hash` printing a sorted SHA-256 list (SC-006)

**Checkpoint**: quickstart.md scenarios 1–5 and 20 pass. This is the MVP.

---

## Phase 4: User Story 2 - Find a concert with search, sort and filter (Priority: P2)

**Goal**: search, sort (ignoring a leading article), every filter, grid and list views, and the
whole state in the URL.

**Independent Test**: quickstart.md scenario 17.

- [X] T041 [P] [US2] Implement URL-state parsing and serializing for every `/catalog` parameter in contracts/url-state.md (including `view` and `incomplete`, with `dups` reserved for US5; invalid values ignored) in `src/lib/search/url-state.ts`
- [X] T042 [US2] Extend `src/lib/db/queries.ts` with search (`LIKE` per normalized word on data-model.md `concert.search_text`; research R5), sorting (`sort_date`, `sort_artist`, effective venue or `added_at`, nulls last), every filter in contracts/url-state.md (`incomplete` = data-model.md `concert.artist_key` or `concert.sort_date` is null), the total count, and the distinct facet values for the filter sheet. All values are bound parameters. Page size depends on the view (60 or 100)
- [X] T043 [P] [US2] Build the catalog toolbar (search field with a 200 ms debounce, sort select, grid/list toggle, filter button and "Clear all") in `src/components/CatalogToolbar/CatalogToolbar.tsx` and `src/components/CatalogToolbar/CatalogToolbar.module.scss`, sticky under the TopBar
- [X] T044 [P] [US2] Build the filter sheet as a drawer-only `Modal` sliding in from the inline end (guide `navigation-drawer`), with every FR-016 filter built from `Select`/`Input` and a live result count, in `src/components/FilterSheet/FilterSheet.tsx` and `src/components/FilterSheet/FilterSheet.module.scss` *(built as the inline catalog toolbar instead of a side sheet)*
- [X] T045 [P] [US2] Build the list view (a 48 px poster thumbnail, artist with a dimmed leading article, date, venue, city, format, source, duration and badges) in `src/components/ConcertTable/ConcertTable.tsx` and `src/components/ConcertTable/ConcertTable.module.scss` (FR-040) *(src/components/ConcertTable; `view=list` in the URL, toggle in the toolbar, also in the published copy)*
- [X] T046 [US2] Connect `src/app/catalog/page.tsx` to the URL state (T041 → T042): the toolbar, the result count, grid or list per `view` (defaulting to data-model.md `setting.key` `default_view`), the "No concerts match" state with clear-all, pagination that keeps the parameters, and concert links carrying `back`. Make the TopBar search submit to `/catalog?q=`

**Checkpoint**: US1 and US2 work. A bookmarked URL restores the view.

---

## Phase 5: User Story 6 - Browse my collection like a streaming service (Priority: P2)

**Goal**: real artwork for every concert (folder, embedded, video frame, opt-in online, then
generated), the home screen with a hero and shelves, hover cards, and the full-bleed detail page.

**Independent Test**: quickstart.md scenarios 6–13.

### Tests for User Story 6 (data-risk only) ⚠️

- [X] T047 [P] [US6] Unit tests for artwork selection in `tests/unit/artwork-choice.test.ts`. They cover name ranking for folder images (poster > folder > cover > front > other, and the backdrop names), and the full precedence under data-model.md "Automatic poster" (the owner's choice → manual → folder → embedded → video_frame → artist manual → online → generated), including the backdrop fallback, a chosen artwork disappearing (falling back to the automatic choice), and the rule that `concert.poster_artwork_id` must refer to the concert's or its artist's artwork. The tests use plain records, not files

### Implementation for User Story 6

- [X] T048 [P] [US6] Implement image processing in `src/lib/artwork/process.ts`: `sharp` resizes to the two sizes per role, writes WebP to `<data dir>/artwork/<cache_key>-<size>.webp`, and computes the dominant color for data-model.md `artwork.dominant_color` and the under-1 KB placeholder for data-model.md `artwork.placeholder`. It accepts a file path or a buffer, rejects unreadable images, and never writes outside the data directory (research R11, FR-034)
- [X] T049 [P] [US6] Implement ffmpeg frame extraction in `src/lib/artwork/ffmpeg.ts`: detect `ffmpeg` on `PATH` once and cache the result (with the version); `execFile` extracts the frame at 15% of the duration into a temporary file in the data directory, then hands it to T048 (research R11)
- [X] T050 [US6] Implement the artwork repository and selection in `src/lib/artwork/repo.ts` and `src/lib/artwork/choose.ts`. It upserts by (data-model.md `artwork.concert_id`, `artwork.origin`, `artwork.source_ref`, `artwork.role`), uses `artwork.source_size` and `artwork.source_mtime` for change detection, and removes stale rows and their cache files. It resolves the poster and backdrop for a concert, or for many concerts in one query, using data-model.md "Automatic poster", `concert.poster_artwork_id` and `concert.backdrop_artwork_id`. T047 must pass
- [X] T051 [US6] Implement the sync artwork step in `src/lib/artwork/collect.ts` and connect it through the T031 hook. It ranks folder images (T025), processes embedded pictures from T029 and video frames (T049) for video concerts without images, and runs it only when sources changed. Show a one-time notice when ffmpeg is unavailable (`getFfmpegStatus`)
- [X] T052 [P] [US6] Implement the artwork route `src/app/art/[id]/[size]/route.ts`: it streams the cached WebP with immutable caching headers, returns 404 when missing, and validates that `id` is a UUID and `size` is `sm` or `lg` (contracts/server-interface.md)
- [X] T053 [P] [US6] Implement the online clients in `src/lib/online/theaudiodb.ts` (search by name, lookup by MusicBrainz id; returning portrait, fanart, wide thumbnail and logo URLs; using `THEAUDIODB_API_KEY` or the free key) and `src/lib/online/http.ts` (a generic `User-Agent: concert-vault/<version>`, no cookies, a 15-second timeout, a 20 MB cap, a 1-request-per-second queue per host). They refuse to run unless data-model.md `setting.key` `online_artwork` is on (research R12, FR-035) *(built as src/lib/online/providers.ts + http.ts)*
- [X] T054 [US6] Implement the online fetch job in `src/lib/online/fetch-artists.ts`. For each `artist_key` without a pinned or rejected data-model.md `artist_lookup` row (or one given artist), it sends only the display name, matches by normalized name, records `artist_lookup.state`, `provider_artist_id`, `musicbrainz_id` and `looked_up_at`, downloads the images through T048 as `origin = online` artist artwork, and reports progress *(built as src/lib/online/fetch.ts)*
- [X] T055 [P] [US6] Implement the actions `getSettings`, `saveSetting`, `fetchArtistImages`, `rejectArtistMatch`, `chooseArtwork` and `getFfmpegStatus` in `src/actions/artwork.ts`, and the `GET` route `src/app/api/artwork/status/route.ts` (contracts/server-interface.md "Artwork and settings") *(built as src/actions/online.ts)*
- [X] T056 [US6] Extend `src/lib/db/queries.ts` and `src/components/ui/Poster/Poster.tsx` so every grid, list and shelf item carries its resolved poster (T050) in the same query, so there's no N+1 query and no client waterfall
- [X] T057 [P] [US6] Build `HoverCard` following guide `hovercard` and research R13: a `popover="hint"` `role="tooltip"` card with the stable id `hint-<concertId>`, triggered by `interestfor` on the poster link (with `aria-describedby` and no `aria-expanded`). It is positioned with `position-area` and `position-try-fallbacks`, and the whole feature is gated behind `@supports (position-area: block-end)`. Entry and exit use `@starting-style`, `allow-discrete` and `overlay`, inside `no-preference` motion only. A fallback script of under 40 lines calls `showPopover()`/`hidePopover()` on pointer and focus with a 500 ms delay where `interestForElement` is missing, and does nothing where anchor positioning is missing. It shows the backdrop, artist (with the article dimmed), `date · venue, city`, and format, media type and duration chips. It contains no interactive content and never takes focus. Write it in `src/components/ui/HoverCard/HoverCard.tsx` and `src/components/ui/HoverCard/HoverCard.module.scss` (FR-039), and attach it to `PosterGrid` and `Shelf`
- [X] T058 [P] [US6] Build `Shelf` following guide `carousel` and research R13: a named `region` with `aria-roledescription="carousel"` and items as `role="group"` with "N of M" labels from `messages/en.json`; a title (`Heading`) and "See all ›" (`Button` with `href`); a native track with `scroll-snap-type: x mandatory`, `overscroll-behavior-x: contain` and `scrollbar-width: none`; and previous and next `Button`s that are finite, disabled at the ends with focus moved to the opposite button, updated on `scrollend` with a debounced `scroll` fallback. There are no custom arrow keys. Posters beyond the first screen get `loading="lazy"` and `fetchpriority="low"`. At most 30 items. Write it in `src/components/ui/Shelf/Shelf.tsx` and `src/components/ui/Shelf/Shelf.module.scss`
- [X] T059 [P] [US6] Build `Hero` (70vh; a full-bleed backdrop `<img>` with `fetchpriority="high"` and never lazy, as the only high-priority image on the page per guide `optimize-image-priority`; gradients from the `--background` token; a logo or `Heading` title; chips; a 2-line notes excerpt; and a "View details" `Button`) in `src/components/ui/Hero/Hero.tsx` and `src/components/ui/Hero/Hero.module.scss` *(built as HomeHero/ConcertHero/BandHero)*
- [X] T060 [US6] Implement the shelf queries and the featured-concert pick in `src/lib/shelves/home.ts`: Recently added, Needs details, Video, Audio, decades (newest first), and the top 5 artists by count. Each returns at most 30 items with resolved posters, and empty shelves are dropped. The featured concert is chosen from concerts with non-generated artwork, seeded by the current date. Each shelf also returns its `/catalog` URL (contracts/url-state.md) (FR-038)
- [X] T061 [US6] Build the home page `src/app/page.tsx` with `src/app/page.module.scss`, replacing the T039 redirect: the Hero followed by the Shelves, server-rendered, with skeleton shelves while the first sync runs (contracts/ui-screens.md "Home")
- [X] T062 [US6] Build the concert detail page `src/app/concerts/[id]/page.tsx` with `src/app/concerts/[id]/page.module.scss`: the full-bleed backdrop with gradient, the logo or title, chips (date, venue, city, format, media type, duration, size, source and online state), the media file list, the not-found state for unknown UUIDs, and the back link via `back` (FR-041, FR-019). It includes placeholder slots for the Notes and Details sections (US3), Artwork (this story), and Duplicates (US5)
- [X] T063 [US6] Build the Artwork section of the detail page (all available images as small cards labelled by origin, "Use as poster", "Use as backdrop", and "Reject artist match" on online images) in `src/components/ArtworkPicker/ArtworkPicker.tsx` and `src/components/ArtworkPicker/ArtworkPicker.module.scss` (FR-036) *(covered by the FixModal Artwork tab)*
- [X] T064 [US6] Build the Settings page `src/app/settings/page.tsx` with `src/app/settings/page.module.scss`: the online artwork toggle with the exact disclosure of what is sent, "Fetch artist images" with polled progress and per-artist results, the default view, the ffmpeg status, and a Backup section placeholder (US4) (contracts/ui-screens.md "Settings") *(built as src/app/settings + SettingsView)*
- [X] T065 [US6] Add the poster → detail morph following guide `same-document-transitions`: wrap the navigation in `document.startViewTransition` when it exists (otherwise navigate directly); set temporary `view-transition-name: poster-<id>` on the clicked poster and the detail backdrop only, and remove them when `finished` resolves; give text `width: fit-content`; move focus to the detail page's `h1` (`tabindex="-1"`) afterwards; and declare the animations only inside `@media (prefers-reduced-motion: no-preference)`, with no `!important`. Write it in `src/components/ui/Poster/Poster.tsx`, `src/components/ui/Poster/Poster.module.scss` and `src/app/concerts/[id]/page.module.scss` *(src/lib/view-transition.ts + ViewTransitionTarget; skipped under reduced motion instead of a CSS `!important` override)*

**Checkpoint**: US1, US2 and US6 work. The app looks and feels like the reference.

---

## Phase 6: User Story 3 - Keep personal notes and correct details (Priority: P3)

**Goal**: notes that save automatically and revertible corrections on the detail page, kept
across syncs.

**Independent Test**: quickstart.md scenario 18 (the notes and corrections part).

- [X] T066 [P] [US3] Implement the actions `saveNotes` (the length limit on data-model.md `concert.notes`; sets `concert.notes_updated_at`), `saveCorrection` (trimming; empty clears it; dates validated with T011; writes data-model.md `concert.artist_override`, `concert.date_override`, `concert.venue_override` or `concert.city_override` through T013) and `removeConcert` (only when data-model.md `concert.status = missing`; FR-022) in `src/actions/concerts.ts` *(src/actions/concerts.ts)*
- [X] T067 [P] [US3] Build the notes editor (saves 800 ms after typing stops and on blur, with Saved and error states) in `src/components/NotesEditor/NotesEditor.tsx` and `src/components/NotesEditor/NotesEditor.module.scss` (FR-020) *(src/components/NotesEditor)*
- [X] T068 [P] [US3] Build the inline correction fields (scanned vs corrected indicator, revert, date hint and validation) in `src/components/CorrectionField/CorrectionField.tsx` and `src/components/CorrectionField/CorrectionField.module.scss` (FR-021) *(built as src/components/CorrectionsPanel)*
- [X] T069 [US3] Add the Notes and Details sections, and a "Remove from catalog" button for missing concerts (with confirmation and a redirect to `/catalog`), to `src/app/concerts/[id]/page.tsx`, using `src/components/RemoveConcertButton/RemoveConcertButton.tsx` and `src/components/RemoveConcertButton/RemoveConcertButton.module.scss` *(on concerts/[slug]; uses the shared Modal for confirmation)*

**Checkpoint**: corrections and notes survive syncs, and corrected values drive shelves and
artwork lookups.

---

## Phase 7: User Story 4 - Back up, restore and prepare for Supabase (Priority: P3)

**Goal**: a JSON export and import that keep every UUID, and a Postgres/Supabase SQL export.

**Independent Test**: quickstart.md scenario 19.

### Tests for User Story 4 (data-risk only) ⚠️

- [X] T070 [P] [US4] Unit tests for the JSON round trip in `tests/unit/backup.test.ts`. Export → import into an empty database → export gives an identical file apart from `exportedAt`, with all ids kept. They also check that each rejection rule in contracts/export-format.md fires (bad or duplicate UUID, overlapping sources, dangling references, duplicate (`sourceId`, `relPath`), absolute or `..` paths, two preferred copies, artwork with both or neither owner, unknown `formatVersion`, malformed JSON), and that a rejected import changes nothing *(tests/unit/backup.test.ts)*
- [X] T071 [P] [US4] Unit tests for portability in `tests/unit/portability.test.ts`. The tables and columns declared by `src/lib/db/schema.ts` and `db/postgres/schema.sql` match one for one, with types consistent with `src/lib/portability/types.ts`. The SQL export of a seeded database escapes quotes, writes booleans as `true`/`false`, casts JSON to `::jsonb`, follows the dependency order and batch size in contracts/postgres-export.md, and is wrapped in `BEGIN;`/`COMMIT;`. When `PG_TEST_URL` is set, it also loads into that Postgres with `psql -v ON_ERROR_STOP=1` and compares the counts (SC-014) *(tests/unit/portability.test.ts)*

### Implementation for User Story 4

- [X] T072 [US4] Implement the JSON export to the contracts/export-format.md version 1 structure in `src/lib/backup/export.ts` (all records with their UUIDs; `overrides` holds only the non-null `concert.*_override` fields; artwork records without `artwork.placeholder`; dismissal signatures turned back into members) *(table-based body generated from schema.ts; contract amended)*
- [X] T073 [US4] Implement the JSON import in `src/lib/backup/import.ts`. It validates every contracts/export-format.md rule (using T026's overlap rule without requiring the paths to exist, T011 for dates, and the length limit on data-model.md `concert.notes`), reports counts without writing unless `confirm` is set, and then replaces everything in one transaction through T013, keeping the ids and rebuilding `duplicate_dismissal.members_signature`. Artwork whose cache files are missing is regenerated by the next sync or fetch. T070 must pass *(src/lib/backup/import.ts)*
- [X] T074 [US4] Implement the Postgres SQL export in `src/lib/portability/sql-export.ts`: a header comment with the artwork folder path, `BEGIN;`, the verbatim `db/postgres/schema.sql`, `INSERT`s in batches of 500 in dependency order (setting, source, artist_lookup, concert without its artwork choices, media_file, artwork, then an `UPDATE` setting `concert.poster_artwork_id`/`backdrop_artwork_id`, then duplicate_dismissal), the literal rules from contracts/postgres-export.md, and `COMMIT;`. It streams, so 10,000 concerts don't build one huge string. T071 must pass *(src/lib/portability/sql-export.ts (generator))*
- [X] T075 [P] [US4] Implement the routes `src/app/api/export/route.ts` (JSON) and `src/app/api/export/postgres/route.ts` (SQL), each with a `Content-Disposition` filename, and the `importCatalog` action in `src/actions/backup.ts` *(src/actions/backup.ts is importBackup)*
- [X] T076 [US4] Build the Backup section of Settings (Export JSON; "Export for Supabase / Postgres" with a notice that the file contains local paths and notes, and that artwork files are separate; import with a file picker, validation summary, offline-path warnings and a "replaces your catalog" confirmation) in `src/components/BackupPanel/BackupPanel.tsx` and `src/components/BackupPanel/BackupPanel.module.scss`, placed in `src/app/settings/page.tsx` *(import only in dev mode)*

**Checkpoint**: a catalog survives a full wipe, and the SQL file loads into Postgres or
Supabase.

---

## Phase 8: User Story 5 - Find duplicate concerts (Priority: P3)

**Goal**: the Duplicates view with preferred copies and dismissals, plus duplicate filters and
markers.

**Independent Test**: quickstart.md scenario 18 (the duplicates part).

### Tests for User Story 5 (data-risk only) ⚠️

- [X] T077 [P] [US5] Unit tests for duplicate detection in `tests/unit/duplicates.test.ts`, covering grouping across sources; differences only in case, accents or spaces; no grouping for an unknown artist or a partial date (SC-008); a correction creating and breaking a group; preferred-copy exclusivity and the reset on a `dup_key` change; and dismissal until the members change *(tests/unit/duplicates.test.ts)*

### Implementation for User Story 5

- [X] T078 [US5] Implement the duplicate queries in `src/lib/duplicates/queries.ts`: groups via `GROUP BY` data-model.md `concert.dup_key` `HAVING COUNT(*) > 1`, sorted by artist then date, with each member's resolved poster, source, format, media type, size, location and status; dismissed groups excluded (or returned only, with `dismissed=1`); the source filter; `duplicatesOf(concertId)`; and the open-group count. T077 must pass *(src/lib/duplicates/queries.ts)*
- [X] T079 [US5] Implement `setPreferred` (data-model.md `concert.is_preferred`, one per group), `dismissGroup` (data-model.md `duplicate_dismissal.members_signature` via T012) and `undismissGroup` in `src/actions/duplicates.ts` *(src/actions/duplicates.ts (choosePreferred / markNotDuplicates / restoreGroup), dev-only)*
- [X] T080 [US5] Build the Duplicates page `src/app/duplicates/page.tsx` with `src/components/DuplicateGroup/DuplicateGroup.tsx` and `src/components/DuplicateGroup/DuplicateGroup.module.scss` (contracts/ui-screens.md "Duplicates"): side-by-side Posters, a Preferred radio, "Not duplicates", the source filter, the dismissed view with Restore, and the empty state *(plus src/components/DuplicatesToolbar)*
- [X] T081 [US5] Add the `dups` parameter to `src/lib/search/url-state.ts`, `src/lib/db/queries.ts` and `src/components/FilterSheet/FilterSheet.tsx`; the duplicate-count badge to `src/components/ui/Poster/Poster.tsx`; the open-group count to the Duplicates pill in `src/components/TopBar/TopBar.tsx`; and the "Also in your collection" shelf to `src/app/concerts/[id]/page.tsx` (FR-013, FR-016, FR-019) *(dups select in CatalogToolbar (no FilterSheet); pill shown only when groups exist; "Also in your collection" shelf)*

**Checkpoint**: duplicates can be found and decided on, and nothing on disk changes.

---

## Phase 9: User Story 7 - Fix a wrong match (Priority: P3)

**Goal**: Kodi-style fixes: refresh one concert, identify the artist from candidates (pinned),
supply your own artwork, reset corrections, and rename an artist everywhere.

**Independent Test**: quickstart.md scenarios 14–16.

### Tests for User Story 7 (data-risk only) ⚠️

- [X] T082 [P] [US7] Unit tests for fixes in `tests/unit/fix-match.test.ts`. Single-concert refresh changes only scan-owned fields and returns the right before/after diff. A refresh whose recognition no longer matches reports `needsSourceSync` and writes nothing. `resetCorrections` clears exactly the four override fields. Bulk rename affects exactly the concerts with that data-model.md `concert.artist_key`, in one transaction. "Fetch all" skips artists where data-model.md `artist_lookup.pinned` = 1 or `state = rejected`. Removing manual artwork deletes its cache files *(tests/unit/fix-match.test.ts)*

### Implementation for User Story 7

- [X] T083 [P] [US7] Implement the MusicBrainz client (`searchArtists(query)`: at most 10 results with name, disambiguation, country, life span and type; 1 request per second; generic User-Agent; gated by `online_artwork`) in `src/lib/online/musicbrainz.ts` (research R15) *(in src/lib/online/providers.ts (musicbrainzArtists) via http.ts pacing)*
- [X] T084 [US7] Implement the actions `refreshConcert` (using T032 `syncPaths` for one concert; rejected while offline or missing), `resetCorrections`, `previewArtistRename` and `renameArtist` in `src/actions/fix.ts`. T082 must pass *(src/actions/fix.ts + src/lib/fix/local.ts)*
- [X] T085 [US7] Implement the actions `searchArtistCandidates`, `pickArtistCandidate` (fetches images by MusicBrainz id through T053 and T048, replaces the online artwork, and sets data-model.md `artist_lookup.pinned`, `artist_lookup.musicbrainz_id` and `artist_lookup.query`; `null` sets `no_match` and pins), `unpinArtist`, `uploadArtwork`, `artworkFromUrl` (http(s) only, 20 MB, 15-second timeout, image content types) and `removeArtwork` (manual only) in `src/actions/identify.ts`, plus the candidate-image route `src/app/api/artist-candidate-image/route.ts`. Make T054 skip pinned artists *(pickBand / pickConcertCover in src/actions/fix.ts)*
- [X] T086 [US7] Build the Identify artist modal (prefilled search, candidate rows with lazy images, a "Current" marker, "None of these", and a per-row pending state) in `src/components/IdentifyArtistModal/IdentifyArtistModal.tsx` and `src/components/IdentifyArtistModal/IdentifyArtistModal.module.scss` (contracts/ui-screens.md) *(combined into src/components/FixModal (Band and Concert cover tabs))*
- [X] T087 [US7] Build the Choose artwork modal (tabs for Poster, Backdrop and Logo; images labelled by origin; the current one ticked; an "Add your own" drop zone, file picker and paste-address field; remove for manual images) in `src/components/ChooseArtworkModal/ChooseArtworkModal.tsx` and `src/components/ChooseArtworkModal/ChooseArtworkModal.module.scss`, replacing the inline `ArtworkPicker` actions where they overlap *(combined into src/components/FixModal (Artwork tab))*
- [X] T088 [US7] Add the "⋯" menu to `src/app/concerts/[id]/page.tsx` (Refresh from files with a change summary toast; Identify artist…; Choose artwork…; Rename artist everywhere… with a preview count; Reset to scanned details with confirmation), with items disabled and explained when online artwork is off or the source is offline, in `src/components/ConcertActionsMenu/ConcertActionsMenu.tsx` and `src/components/ConcertActionsMenu/ConcertActionsMenu.module.scss` *("Fix details & artwork" button opening FixModal)*

**Checkpoint**: every wrong match can be fixed without leaving the concert page, and fixes survive
syncs and fetches.

---

## Phase 9b: Amendment: official covers, Netflix quality, band info, Kodi sidecars

**Goal**: FR-050–FR-055 (constitution v2.0.0). **Independent test**: re-sync HD Ext. Badges
match ffprobe; posters come from TMDb or Cover Art Archive when a key is set; the band section
shows a bio and logo; "Save to folder" writes Kodi files that Kodi or Jellyfin read; no media
checksum changes.

- [X] T095 [P] Add the quality columns from data-model.md (media_file `width`, `height`, `video_codec`, `video_bit_depth`, `frame_rate`, `hdr`, `audio_codec`, `audio_profile`, `audio_channels`, `sample_rate`, `bit_depth`, `bitrate`, `lossless`; concert `quality`, `title`, `plot`, `match_provider`, `match_id`, `match_pinned`; artist_lookup `biography`, `genre`, `origin_place`, `formed_year`, `website`, `bio_source`; source `write_sidecars`) and the `sidecar_file` table to `src/lib/db/schema.ts` (ADDED_COLUMNS migrations) and `db/postgres/schema.sql`
- [X] T096 [P] Unit tests for the quality summary in `tests/unit/quality.test.ts`: ffprobe stream JSON → resolution class, HDR10/HLG/DV, Atmos/DTS:X, channel layout; audio format → Lossless/Hi-Res label (research R16)
- [X] T097 Implement stream probing and the quality summary in `src/lib/scan/probe.ts` and `src/lib/scan/quality.ts`, writing the data-model.md `media_file` quality columns and `concert.quality` during sync. T096 must pass
- [X] T098 Build `QualityBadges` (Netflix-style badges) in `src/components/ui/QualityBadges/`, and add the resolution badge to `Poster` and full technical details to `ConcertFiles` (FR-051, FR-052)
- [X] T099 [P] Unit tests for NFO parsing and sidecar naming in `tests/unit/sidecar.test.ts` (Kodi `<movie>` fields, `uniqueid`, malformed XML; the folder and file naming from research R17)
- [X] T100 Implement NFO and sidecar reading in `src/lib/scan/nfo.ts` and the sidecar artwork origin in `src/lib/artwork/collect.ts`, so NFO values rank above names and tags (FR-055). T099 must pass
- [X] T101 Implement online concert covers (TMDb with the owner's key, then MusicBrainz → Cover Art Archive) in `src/lib/online/tmdb.ts`, `src/lib/online/coverart.ts` and `src/lib/online/fetch-concerts.ts`; the `tmdb_api_key` setting UI; storing `concert.match_*`, `concert.title` and `concert.plot` (FR-050)
- [X] T102 Implement band information (TheAudioDB with a Wikipedia fallback) in `src/lib/online/theaudiodb.ts` and `src/lib/online/wikipedia.ts`, saved to the data-model.md `artist_lookup` information columns, and build the `AboutBand` section and the logo-as-title on the concert page (FR-053)
- [X] T103 Add the "More from this band" shelf to the concert page (FR-054)
- [X] T104 Implement sidecar writing in `src/lib/sidecar/write.ts`: the per-source `write_sidecars` toggle, "Save to folder" on the concert page, the overwrite guard via data-model.md `sidecar_file.sha256`, atomic rename, and never writing to offline sources (FR-055, Principle IV v2.0.0)

## Phase 9c: Amendment: Bands view, Home, search and sorting (FR-038, FR-056, FR-057)

- [X] T105 Extend the catalog query with search (title included in `search_text`), sorts (date, artist, title, added) and genre/media filters, plus genre facets, in `src/lib/db/queries.ts`; recompute derived fields for existing rows through a `user_version` migration in `src/lib/db/connection.ts`
- [X] T106 Build the Bands query and pages: `src/lib/db/bands.ts`, `src/app/artists/page.tsx`, `src/app/artists/[slug]/page.tsx`, `src/components/BandGrid/` (round photos), and a `BandHero`
- [X] T107 Build the catalog toolbar (search, sort, genre, media) with URL state in `src/components/CatalogToolbar/` and `src/lib/search/url-state.ts`
- [X] T108 Build the Home screen (featured hero and shelves: Recently added, Bands, decades, genres, 4K/HDR, Needs details) in `src/app/page.tsx`, `src/lib/shelves/home.ts` and `src/components/HomeHero/`
- [X] T109 Add the TopBar search field and the Bands nav item

## Phase 9d: User Story 8 - Publish a read-only copy to Netlify (Priority: P3)

**Goal**: FR-058–FR-062 (constitution v3.0.0). **Independent Test**: the US8 acceptance scenarios and
SC-019.

- [X] T110 [P] [US8] Implement the snapshot writer in `scripts/snapshot.ts` (and the pure mapper in `src/lib/publish/snapshot.ts`): concerts (effective fields, title, plot, notes, quality, dates, artist keys and slugs), bands and their information, and posters/backdrops/logos resolved through the same precedence. It must exclude `source.path`, `source.name`, `concert.rel_path` and `media_file.*`, and copy the referenced cached artwork to `publish/public/art/<id>/{sm,lg}` *(snapshot = sanitized SQLite copy (src/lib/publish/sanitize.ts) instead of JSON, so pages reuse the local queries)*
- [X] T111 [P] [US8] Unit tests in `tests/unit/publish.test.ts`: the snapshot contains no paths or source names; the browser-side catalog filter/sort/group (`src/lib/publish/catalog.ts`) returns the same ids, in the same order, as `catalogQuery` for a seeded catalog *(tests/unit/publish.test.ts)*
- [X] T112 [US8] Add the publish build mode to `next.config.ts` (`output: "export"`, publish `pageExtensions`, `distDir`), plus `src/app/layout.publish.tsx` (TopBar without Sources/Settings, client-side search) *(distDir publish/out)*
- [X] T113 [US8] Add the published pages `src/app/page.publish.tsx`, `src/app/catalog/page.publish.tsx` (client-side search/sort/filter/group), `src/app/concerts/[slug]/page.publish.tsx` and `src/app/artists/[slug]/page.publish.tsx`, each with `generateStaticParams`, reusing the existing components *(plus src/app/artists/page.publish.tsx)*
- [X] T114 [US8] Add Netlify configuration: `netlify.toml` (publish dir, edge function), `netlify/edge-functions/auth.ts` (Basic auth against `PUBLISH_PASSWORD_HASH`) and `publish/public/_headers` (WebP content type, immutable caching) *(_headers written by the publish script)*
- [X] T115 [US8] Add the `pnpm publish:site` script in `scripts/publish.ts`: snapshot → build → privacy scan (abort on any source path or name) → `pnpm dlx netlify-cli deploy --dir=publish/out --prod`; print the URL; `--set-password` sets `PUBLISH_PASSWORD_HASH` via `netlify env:set` *(scripts/publish.ts)*
- [X] T116 [US8] Add a Publish section to Settings (last published time and URL, "Publish now" running the same pipeline with progress, and a one-time setup guide for linking Netlify) *(src/components/PublishPanel + src/actions/publish.ts)*
- [X] T117 [US8] Document publishing in `README.md`, and add the published-site scenarios to `quickstart.md` *(README.md, quickstart 22–23)*

## Phase 9e: Artists — smart recognition and combining (FR-063, FR-064)

- [X] T118 Parent-folder artist rule and disc markers in `src/lib/scan/runner.ts` (`nameFor`) and `src/lib/parse/name.ts` (`stripDiscMarker`, `discNumber`); tests in `tests/unit/media-read.test.ts` and `tests/unit/parse-name.test.ts`
- [X] T119 Known-artist pass after each source sync in `src/lib/scan/known-artists.ts` (collaborations skipped, smaller → bigger only); tests in `tests/unit/known-artists.test.ts`
- [X] T120 Merge + suggestions + dismissals in `src/lib/fix/merge.ts`, table `artist_merge_dismissal` (schema.ts, db/postgres/schema.sql, backup), actions in `src/actions/bands.ts`
- [X] T121 UI: `MergeBandModal` ("Same artist as…" on band pages), `MergeSuggestions` (Bands page), band-name suggestions in `CorrectionsPanel`; all dev-only

## Phase 9f: Setlist from chapters (FR-065, FR-066)

- [X] T122 Read chapters in the existing ffprobe call (`-show_chapters`, `src/lib/scan/probe.ts`), store them in `media_file.chapters` (schema.ts, db/postgres/schema.sql)
- [X] T123 `src/lib/setlist.ts` (named chapters or numbered files, OGM text, NFO setlist text) and the `Setlist` section on local and published concert pages; the publish sanitizer keeps only cleaned song titles, durations and chapters
- [X] T124 Sidecars: `<video>.chapters.txt` (kind `chapters`, `sidecar_file` rebuilt for the new CHECK) and the setlist appended to the NFO plot, stripped again by `parseNfo`; tests in `tests/unit/setlist.test.ts` and `tests/unit/sidecar.test.ts`

## Phase 9g: Stats, Play in VLC, Settings area and polish (FR-067–FR-078)

- [X] T125 `src/lib/stats/library.ts` (`libraryStats`, `concertIdsMissing`; completeness = artist, date, venue, cover, band info) and the `missing=` catalog filter in `src/lib/search/url-state.ts` and `src/lib/db/queries.ts`; tests in `tests/unit/stats.test.ts`
- [X] T126 Stats page (now `src/app/settings/stats/page.tsx`, FR-070; was `/stats`) with `StatTile` and `BarList` (restyled native `<progress>`), a Stats menu item, and the removable "missing" filter in `CatalogToolbar`
- [X] T127 "Play in VLC" (FR-069): `src/lib/play/vlc.ts` (`findVlc`, `playTargets`, `absoluteTargets`, `open -a` via execFile), `src/actions/play.ts`, `PlayButton` in the concert hero; tests in `tests/unit/play.test.ts`
- [X] T128 Stats polish (FR-067): hand-built SVG charts (`SegmentedBar`, `ColumnChart`), `MeterList`, `InfoTip` popovers, per-item muted tints and staggered/scroll-driven motion (`src/styles/_motion.scss`)
- [X] T129 Settings area (FR-070): `src/app/settings/layout.tsx` + `SettingsNav`, pages `sources`, `stats`, `online`, `backup`, `publish`; `SettingsGroup`/`SettingsRow`; redirects in `next.config.ts`
- [X] T130 Fix modal artwork (FR-046, FR-072): one upload or web image used as poster and/or backdrop (`addOwnArtwork` in `src/actions/fix.ts`, each cropped and put in use); `ArtworkPicker` (per-use rows, click to use, "In use"/"Pick automatically", drop zone with both-shape preview); 4 MB limit in `src/lib/upload-limits.ts`
- [X] T131 fanart.tv + shape-aware fitting (FR-071): `fanartArtist`/`fanartKeyValid` in `src/lib/online/providers.ts`, `fetchFanart`/`refitArtwork` in `src/lib/online/fetch.ts`, `fitFor` + blurred fill in `src/lib/artwork/process.ts`, `artwork.fit` and `artist_lookup.fanart_checked_at` columns, `fanart_api_key` setting (secret), backdrop ranking in `choose.ts`; tests in `artwork-choice.test.ts`
- [X] T132 "Find online images" in Fix → Artwork (FR-072): `onlineArtworkOptions` (TMDb `/movie/{id}/images` for the matched film, fanart.tv backgrounds/photos/album cover for the identified band) and `pickOnlineArtwork` in `src/actions/fix.ts`; on demand only; previews shrunk by `/api/online/thumb`
- [X] T133 Band images (FR-073, FR-074; dev only): `BandArtworkModal` on the band page, `src/actions/band-art.ts`; picks in `artist_lookup.photo_artwork_id` / `backdrop_artwork_id`, honoured by `artistArtFor` (catalog band card, Bands list, band hero, About); resolution shown as 3 tiers (4K · HD · SD) via `src/lib/resolution-tone.ts`; a picked concert cover is put in use
- [X] T134 Catalog polish (FR-075): toolbar in two rows (search · sort pill · duplicates · group/view; genre chips with counts in a snapping row · active filters), media filter control removed (URL param still honoured); posters: staggered entrance, hover lift + own-colour glow + sheen, band stacks fan out
- [X] T135 Brand (FR-077): vinyl logo (design/logo direction F). Sources in `design/brand/`, `pnpm brand:icons` (`scripts/brand-icons.ts`) renders `public/favicon.ico` (16/32/48), `icon.svg`, `apple-touch-icon.png`, `icon-192/512.png`, `icon-maskable-512.png`; `public/manifest.webmanifest`; `public/brand/logo-{dark,light}.svg`; metadata in both layouts via `src/lib/brand.ts`; `ui/Logo` in the top bar
- [X] T136 Band search fallback (FR-078): `tryJson` in `src/lib/online/http.ts` (a failed lookup ≠ an empty answer, logged as `[online] host …`), `audiodbArtists` in `src/lib/online/providers.ts`, `searchBands` falls back and returns `bandSearchFailed`
- [X] T137 Loading states (FR-072): `Button` `loading` prop (spinner, disabled, `aria-busy`); Fix modal searches show placeholders, saves show a spinner on the button or tile; `Skeleton` placeholders in Find online images
- [X] T138 Upload limit 4 MB: `src/lib/upload-limits.ts` (`UPLOAD_BODY_LIMIT` for `next.config.ts` `serverActions.bodySizeLimit`, `MAX_IMAGE_BYTES` checked in the browser and on the server). Known gap: a backup over 4 MB can't be restored through the server action (needs a route handler)
- [X] T139 Concert page (FR-076): `ui/Breadcrumbs` (nav, ordered list, `aria-current`); `ConcertHero` reorganised (logo + show title, one facts line, one actions row, quiet file line); catalog toolbar pressed states scoped so they win over the shared Button styles
- [X] T140 Docs: spec (Clarifications 2026-11-30, FR-072–FR-078), contracts (`url-state.md` routes, `ui-screens.md`, `server-interface.md`), `data-model.md` and `research.md` (R20) brought up to date

## Phase 10: Polish & Cross-Cutting Concerns

- [X] T089 [P] Write `README.md` covering requirements (Node ≥ 22.18, optional ffmpeg), setup, `pnpm build && npm start`, the data and artwork locations, `CONCERT_VAULT_DATA_DIR` and `THEAUDIODB_API_KEY`, what online artwork sends, external drives, backup, and how to load the Postgres export into Supabase (and that moving there needs a constitution amendment) *(README.md)*
- [X] T090 Check performance with the `--large` fixture: catalog queries under 200 ms (SC-003), Duplicates and the home screen's first shelves under 1 s (SC-010, SC-012), and no long tasks while hovering or scrolling shelves in the browser's Performance panel. Adjust indexes in `src/lib/db/schema.ts` and `db/postgres/schema.sql` together if needed *(synthetic 10,000 concerts: worst catalog query 96 ms; see quickstart audit notes; browser long-task check still by hand)*
- [X] T091 Audit privacy and offline behavior: no outbound calls outside `src/lib/online/` (search `src/` for `fetch(`, `http`, `https`); everything in `src/lib/online/` gated by `online_artwork`; no CDN or web fonts; no filesystem writes outside the data directory (search for `fs.write*`, `rename`, `unlink`, `rm`, `copyFile`, and the ffmpeg output paths). Record the result in the notes of `specs/001-concert-catalog/quickstart.md` *(clean; see quickstart audit notes)*
- [X] T092 Audit accessibility and the frontend rules: run the `accessibility` guide from `modern-web-guidance`, then check every component folder has an `index.ts` (and no `.stories.tsx`), there are no raw `<h1>`–`<h5>`, `<button>`, `<input>` or `<select>` outside `src/components/ui/`, no literal colors outside `tokens.scss`, no `!important`, no inline styles, and no hardcoded copy. Then do a keyboard-only pass on every screen and modal, visible focus everywhere, AA contrast for text over images and gradients (checked on the lightest fixture backdrop), reduced motion, and alt text (artist, date and venue) on posters. Fix issues in the affected component files *(automated checks clean, skip link + forced-colors focus added; keyboard/contrast pass in a browser still by hand)*
- [X] T093 Run `pnpm typecheck`, `pnpm lint` and `pnpm test`, and fix any failures *(typecheck, lint and 124 tests pass)*
- [ ] T094 Work through all of quickstart.md scenarios 1–21 by hand, and fix any problems found

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup → Foundational** block everything.
- **US1** depends on Foundational. It is the MVP: generated posters and the grid.
- **US2** depends on US1's catalog page (T038 and T039).
- **US6** depends on US1 (the sync hook T031, the grid T039, the runner T032). It doesn't need US2,
  but T056 touches `queries.ts` after US2's T042, so do US2 first or merge carefully.
- **US3** depends on US6's detail page (T062).
- **US4** depends on Foundational and T026. Its tests seed their own data. T076 slots into US6's
  Settings page (T064).
- **US5** depends on US1. T081 touches US2's and US6's files.
- **US7** depends on US6 (online clients, artwork pipeline, detail page) and US1's T032.
- **Polish** comes last.

### Key Task Dependencies

- T006 → T007 → T013, T014, T015; T009 → T007, T008; T010, T011 → T012 → T013
- T016, T017 → T018 → T019
- T024, T025 → T027 → T028; T029, T024 → T030; T013 → T031; T028, T030, T031 → T032
- T026 → T033 → T035 → T036; T032 → T034 → T037; T038 → T039
- T041 → T042 → T046; T043, T044, T045 → T046
- T048, T049, T050 → T051 → T056; T050 → T052; T053 → T054 → T055; T057, T058, T059, T060 → T061; T062 → T063; T055 → T064
- T062 → T066 → T067, T068 → T069
- T026, T013 → T072, T073; T008, T009 → T074; T072–T074 → T075 → T076
- T012 → T078 → T079 → T080; T042, T044 → T081
- T053 → T083 → T085; T032 → T084; T085 → T086, T087; T084–T087 → T088

## Parallel Examples

```bash
# Foundational, together:
Task: "Postgres schema in db/postgres/schema.sql"
Task: "Type map in src/lib/portability/types.ts"
Task: "Normalization in src/lib/search/normalize.ts"
Task: "Date helpers in src/lib/parse/date.ts"
Task: "UI primitives in src/components/ui/"
Task: "GeneratedPoster in src/components/ui/GeneratedPoster/GeneratedPoster.tsx"

# US1 tests, together:
Task: "tests/unit/parse-name.test.ts"   Task: "tests/unit/recognize.test.ts"
Task: "tests/unit/source-paths.test.ts" Task: "tests/unit/merge.test.ts"

# US6 building blocks, together:
Task: "Image processing in src/lib/artwork/process.ts"
Task: "ffmpeg frames in src/lib/artwork/ffmpeg.ts"
Task: "TheAudioDB client in src/lib/online/theaudiodb.ts"
Task: "HoverCard"   Task: "Shelf"   Task: "Hero"
```

## Implementation Strategy

### MVP First

1. Setup and Foundational, then **US1** → validate scenarios 1–5 and 20 on your real drives
   (check the concert rules and offline handling).
2. **US2 + US6** (both P2) → this is where it starts to look like the reference. Validate
   scenarios 6–13 and 17.
3. **US3 → US4 → US5 → US7** → validate their scenarios. Do US4 before relying on notes, and
   before any Supabase experiment.
4. Polish.

## Notes

- [P] tasks touch different files and don't depend on unfinished tasks.
- Nothing outside `src/lib/artwork/process.ts` and `src/lib/artwork/ffmpeg.ts` writes files, and
  only into the data directory (Principle IV). T091 audits this.
- Nothing outside `src/lib/online/` makes network calls (Principle I). T091 audits this.
- Commit after each task or logical group, and stop at any checkpoint to validate.

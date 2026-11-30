# Research: Concert Catalog

Phase 0 output for [plan.md](./plan.md). Each item resolves an unknown from the Technical Context.

## R1. Local storage

- **Decision**: SQLite through Node's built-in `node:sqlite` module (`DatabaseSync`). One
  database file in the app's data directory (default `./data/concert-vault.db`, which is
  git-ignored; can be overridden with the `CONCERT_VAULT_DATA_DIR` environment variable).
- **Rationale**: it is embedded and file-based, which the constitution requires. It needs no
  dependency and no native build step, and its synchronous API fits short local queries. It was
  verified on the installed Node 22.23 (SQLite 3.53.4, FTS5 available). The module still prints an
  "experimental" warning. That is acceptable for a local tool, and all access goes through one
  module (`src/lib/db/`), so swapping it later only touches that module. That module is also the
  seam for a later move to Postgres or Supabase (R14).
- **Alternatives considered**: `better-sqlite3` (mature, but a native dependency that has to be
  rebuilt when Node is upgraded); a JSON file (simple, but rewrites everything on each change and
  makes 10,000-row queries harder); IndexedDB in the browser (the browser can't read the library
  folder, so data would be split across two places).

## R2. How the owner adds source folders

- **Decision**: the server reads the filesystem. The UI offers a folder browser that the server
  supplies: it starts at the home directory, lists subfolders (including `/Volumes` on macOS, for
  external drives), and has a path field for pasting an absolute path. The server checks that the
  path exists, is a directory and is readable. It then resolves the path with `fs.realpath` and
  rejects it if it is equal to, inside, or contains another source's resolved path, comparing
  whole path segments, so `/a/b` doesn't overlap `/a/bc` (FR-006). The same check applies when a
  source's location is changed (FR-005), excluding the source itself.
- **Rationale**: a browser can't give a web page the real path of a chosen folder (the File System
  Access API returns handles, not paths, and isn't available in every browser). The app runs on
  the owner's machine, so the server can read local paths directly.
- **Alternatives considered**: a browser directory picker (`showDirectoryPicker`): no path, and
  the handle would have to be granted again in each session. A setting in a configuration file
  only: workable, but it fails acceptance scenario 1.1.

## R3. Recognizing concerts (FR-002) and their details (FR-004)

- **Decision**:
  - Folder rules follow FR-002. Disc subfolders match
    `^(cd|disc|disk|dvd|set)\s*\d+$|^video_ts$` (ignoring case) and are merged into their parent.
  - Details are taken in this order: embedded tags (artist, date/year, and venue or city when
    present in album or comment fields), then the folder name (or file name for single-file
    concerts), then "Unknown".
  - The name parser accepts the common patterns `Artist - YYYY-MM-DD - Venue, City`,
    `YYYY-MM-DD Artist - Venue`, and `Artist YYYY.MM.DD Venue`. Dates may use `-`, `.`, `_` or
    `/` as separators and may be partial (`YYYY`, `YYYY-MM`). Taper shorthand like `gd77-05-08`
    (two-letter artist code + two-digit year) is recognized for the date only.
  - Tags (artist, date, venue, city, embedded cover art) are read with `music-metadata` for at
    most the first 3 media files of each concert, to keep scans fast. Durations, which the cards
    need (FR-039), are read for every media file from container headers only (`duration: false`,
    `skipCovers: true`), which takes milliseconds per file. When no duration is available in the
    header, it is left unknown rather than decoding the whole file.
- **Rationale**: SC-002 targets 95% correct artist and date for conventionally named folders.
  Names are the most reliable source for downloaded shows. Tags fill gaps, and manual correction
  (FR-021) covers the rest.
- **Alternatives considered**: configurable parsing patterns (rejected under YAGNI; the spec
  assumes manual correction instead); reading tags from every file (slow for large libraries
  and little benefit, since tracks in a show share their tags).

- **Amendment (2026-11-29, from a real 8 TB video library)**: the JS tag parser could take more
  than 90 s on a single 8–21 GB MKV, and reading 200 concerts in parallel kept an external HDD
  seeking for hours with no progress. Changes:
  - Video files are read with `ffprobe` (header only, about 0.2 s each). If it isn't installed,
    video tags are skipped. Audio still uses `music-metadata`. Every file is read once.
  - At most 4 file reads run at once, audio reads time out after 15 s, and batches hold 25
    concerts. Progress records the total, the item currently being read, and the concerts just
    added. The owner can cancel a sync.
  - For video, the name wins over tags, because encoders write junk like "VideoProc Converter AI".
    Encoder names are never accepted as an artist.
  - Names fall back from the concert's own name, to its single file, to the folders above it
    (nearest first), and finally to the folder's own name as the artist. Also supported:
    `Artist - Title [Year]`, `Artist - Title` without a date, day-first or month-first dates
    (`19.12.2021`, `8-14-2012`), dotted release names, release-group tags (`HDTV…1080p.x264`),
    and Blu-ray `BDMV` folders.
  - Result on the owner's HD Ext folder: 142 concerts in 9 s (cold disk) or 2 s (warm), every one
    with a duration, and 1 unknown artist.

## R4. Running syncs

- **Decision**: a sync runs inside the Next.js server process, started by a server action, for
  all sources or one. It processes sources one after another. For each source it first checks
  that the source is reachable. If it isn't, it records "offline" for that source and moves on
  without marking anything missing (FR-009). Otherwise it walks the folder with
  `fs.promises.opendir`, writes concerts to the database in batches of 200, and records progress in
  a `sync_run` row plus one `sync_source` row per source. The UI polls a status route every second
  while a sync is running. At most one sync runs at a time. If a `running` row is found at startup,
  it is marked `interrupted`. Missing-marking for a source happens only after that source's walk
  finishes without interruption.
- **Rationale**: one process, no queue or worker service (Principle III). Batched writes keep the
  catalog usable during a sync (acceptance scenario 1.5). Processing sources one at a time keeps
  disk access simple; concurrent walks over different drives aren't worth the extra complexity at
  this scale.
- **Alternatives considered**: a worker thread (unnecessary at this scale); a separate worker
  process or job queue (violates "one process"); server-sent events for progress (polling is
  simpler and enough for a progress counter).

## R5. Search, sort and filter performance (FR-014–FR-018, SC-003)

- **Decision**: `sort_artist` drops a leading "the ", "a " or "an " before lowercasing
  (FR-015). Each concert also stores a `search_text` column: its effective artist, venue, city and
  notes, lowercased, with accents removed (Unicode NFD, combining marks stripped). Search
  normalizes the query the same way and matches each word with `LIKE '%word%'` (all words must
  match). Sort and filter are SQL `ORDER BY` and `WHERE` clauses on indexed columns. Results are
  paginated 100 per page, with the page number in the URL.
- **Rationale**: a scan of 10,000 short rows with `LIKE` runs in single-digit milliseconds, well
  under the 200 ms target, and it supports partial-word matching, which FTS5 does not (FTS5 only
  matches word prefixes). Pagination avoids rendering 10,000 rows and needs no virtualization
  library.
- **Alternatives considered**: FTS5 (faster at millions of rows, but no infix matching and more
  moving parts); filtering in the browser (would need all 10,000 rows in memory on the client and
  their own sorting rules); virtualized scrolling (an extra dependency for little gain).

## R6. Keeping view state in the URL (FR-018)

- **Decision**: the catalog page is a server component that reads `searchParams` (`q`, `sort`,
  `dir`, `artist`, `yearFrom`, `yearTo`, `format`, `media`, `source`, `notes`, `missing`, `dups`,
  `page`) and
  queries the database directly. Client controls update the URL with `router.replace`. Search
  input changes are debounced by 200 ms. The parameters are defined in
  [contracts/url-state.md](./contracts/url-state.md).
- **Rationale**: the URL is the only state, so bookmarking and reloading restore the view without
  extra code.

## R7. Export and import format (FR-029, FR-030)

- **Decision**: a single pretty-printed JSON file with a `formatVersion` field, the sources, one
  entry per concert (source, identity, scanned details, corrections, notes, status, preferred
  flag), and the duplicate dismissals, where each copy is identified by source key and relative
  path rather than by database id. Import
  validates the file, replaces all catalog data in one transaction after the owner confirms, and
  leaves every source folder untouched. The structure is defined in
  [contracts/export-format.md](./contracts/export-format.md).
- **Rationale**: JSON is readable in a text editor, as Principle IV and FR-029 require, and it
  needs no dependency.

## R8. Testing approach

- **Decision**: following the constitution, testing is pragmatic. Automated tests cover only the
  code that could lose data or give wrong results: the concert-recognition and name-parsing
  rules, sync merging (corrections, notes and duplicate decisions are kept; offline sources are
  never marked missing), the source-overlap check, duplicate grouping and dismissal signatures,
  artwork ranking (FR-033), the export–import round trip, and the Postgres portability checks
  (the schema parity test from R14, and an export whose statements are all valid Postgres
  syntax — checked against a real Postgres only if one is available, so it isn't required). They run with Node's
  built-in test runner (`node --test`) using its native TypeScript type stripping, so there is no
  test dependency. The UI is checked by hand with [quickstart.md](./quickstart.md).
- **Alternatives considered**: Vitest or Jest (an extra dependency that isn't needed for a handful
  of unit tests); end-to-end browser tests (not required by the constitution).

## R9. Styling and quality gates

- **Decision**: SCSS modules (`sass` dev dependency) following the owner's `frontend-rules` skill.
  No web fonts: the UI uses the system font stack, so nothing is downloaded (Principle II).
  Quality gates are `tsc --noEmit` and ESLint with `eslint-config-next`.

## R10. Detecting duplicates (FR-023–FR-027)

- **Decision**: each concert stores a derived `dup_key`: the normalized effective artist (R5
  normalization, trimmed) plus `|` plus the effective date. It is null when the artist is unknown
  or the date isn't a full `YYYY-MM-DD` date. It is indexed and recomputed on every concert write,
  like `search_text`. Duplicate groups are a query rather than stored data:
  `GROUP BY dup_key HAVING COUNT(*) > 1`.
  - **Preferred copy**: a boolean on the concert. Setting it clears the flag on the other concerts
    with the same `dup_key`. If a concert's `dup_key` changes (a correction or a sync), its
    preferred flag is cleared.
  - **Dismissal**: a row storing `dup_key` plus a `members_signature`, which is the sorted list of
    the members' identities (`sourceId:relPath`). A group is hidden only while its current
    signature equals a stored one, so adding or removing a copy brings it back (FR-026).
  - **Hide non-preferred**: the list filter excludes concerts whose group has a preferred copy
    when they aren't that copy.
- **Rationale**: a derived, indexed key makes detection always up to date (FR-027) at no extra
  cost, and the grouping query takes milliseconds at 10,000 rows (SC-010). Using identities
  instead of database ids keeps dismissals valid after an export–import round trip.
- **Alternatives considered**: storing groups in a table (has to be kept in sync on every write,
  which is error-prone); fuzzy artist matching such as edit distance (more false positives, and
  corrections already handle spelling differences); content hashing (the owner chose show-level
  matching; it would also be slow over large libraries).

## R11. Artwork pipeline (FR-033, FR-034, FR-036)

- **Decision**: artwork is collected during sync, right after a concert's details are resolved,
  and processed with `sharp` (already installed as part of Next.js; listed explicitly because the
  code imports it).
  - **Folder images**: `.jpg`, `.jpeg`, `.png` and `.webp` files in the concert folder (and its disc
    subfolders). They are ranked by name (`poster` > `folder` > `cover` > `front` > any other image)
    for posters, and (`backdrop`, `fanart`, `background`) for backdrops. A landscape image is
    preferred as the backdrop when there's no named one.
  - **Embedded covers**: the first `picture` that `music-metadata` returns from the tag reads in
    R3, so there are no extra file reads.
  - **Video frames**: `ffmpeg` (found on `PATH` at startup; 9.0.2 is installed) extracts one frame
    at 15% of the video's duration, run with `execFile`, writing only to the artwork cache. If
    `ffmpeg` is missing, this step is skipped and the app shows a one-time notice.
  - **Cache**: images are written to `<data dir>/artwork/<artwork id>-<size>.webp` in two sizes
    (poster 342×513 and 780×1170; backdrop 1280×720 and 1920×1080). They are never written into
    source folders. Each record stores the dominant color (from `sharp().stats()`) and a 16-pixel
    blurred placeholder as a data URI, for progressive loading without layout shift (FR-043).
  - **Change detection**: an image is reprocessed only when the source file's size or modification
    time changes, so a re-sync with no changes costs one `stat` per image.
  - **Serving**: a route handler `/art/[id]/[size]` streams cached files with long-lived
    `Cache-Control` headers (immutable, because the file name changes when the image changes).
    `next/image` is not used, so images aren't optimized twice.
  - **Generated posters**: an SVG component renders the artist, date and venue. Two gradient colors
    come from a hash of the normalized artist name, mapped into a curated palette of 12 pairs
    that pass AA contrast with white text. Nothing is stored on disk.
- **Rationale**: the poster wall is the core of the requested look (SC-011), and most downloaded
  shows only have local sources of imagery. A local cache keeps artwork fast and available while
  drives are offline (FR-034).
- **Alternatives considered**: reading images straight from source folders on every request (slow
  on external drives and broken when they're offline); `next/image` optimization (it caches in
  `.next/` and is cleared on rebuilds); bundling an ffmpeg npm package (a 70 MB binary dependency,
  when a system ffmpeg is already installed and the feature is optional).

## R12. Online artist images (FR-035)

- **Decision**: TheAudioDB's artist search
  (`https://www.theaudiodb.com/api/v1/json/<key>/search.php?s=<artist>`), which returns a portrait
  (`strArtistThumb`), a wide backdrop (`strArtistFanart`, 1280×720), a wide thumbnail and a
  transparent logo (`strArtistLogo`), which suits the logo titles of the Cinaura detail page. It
  uses the free public key by default, and `THEAUDIODB_API_KEY` can be set to a personal key.
  - The fetch is off unless the setting `online_artwork` is on, and it only runs from an explicit
    "Fetch artist images" action (for all artists without online images, or for one artist).
  - The only data sent is the artist name in the query string. No cookies are sent, and the
    request uses a generic User-Agent (`concert-vault`).
  - Requests run one at a time with a 1-second gap, to respect the free tier. Results (including
    "no match") are stored per normalized artist, so the same artist isn't asked about twice
    unless the owner asks again.
  - Images are downloaded once, processed through R11 into the cache, and served locally from
    then on.
  - Matching uses the first result whose normalized name equals the normalized artist name.
    Otherwise it is recorded as "no match". The owner can reject a match (FR-036), which deletes
    the images and records the artist as `rejected`.
- **Rationale**: one free, keyless-by-default provider covers all three image types the design
  needs. It complies with Principle I: opt-in, triggered by the owner, and only the minimum query.
- **Alternatives considered**: fanart.tv (better imagery, but it requires a personal API key and
  a MusicBrainz ID lookup first, which means two services); Deezer (portraits only, with no
  backdrops or logos); fetching concert-specific posters (no reliable source exists for bootleg
  recordings).

## R13. Visual design system and frontend rules (FR-037–FR-043)

Two skills govern every UI task, as the owner requires:

1. The owner's **`frontend-rules`** skill (copies of `boats-web/rules`: `css-styling.mdc`,
   `html-rules.mdc` and `component-patterns.mdc`) decides **how the code is written**.
2. Google's **`modern-web-guidance`** skill decides **which platform feature to use**. Where the
   two disagree, `frontend-rules` wins (its own "Modern Platform Features" rule).

Implementers load both before writing any component (`Skill: frontend-rules`, and
`npx -y modern-web-guidance@latest retrieve <id>` for the guides listed below).

- **Browser support policy** (from `css-styling.mdc` → "Modern Platform Features"): only Baseline
  Widely available features are required. Anything newer is progressive enhancement, the page
  must still work without it, and **no polyfill packages** are used. The target is the owner's
  current Chrome and Safari on macOS; Firefox must work, but without the enhancements.
- **Conventions adopted from `frontend-rules`, adapted to this project**:
  - **Folders**: one folder per component (`Name/Name.tsx`, `Name.module.scss`, `index.ts`),
    with props as `type`. **No Storybook**: the owner decided this project doesn't use it, which
    overrides the `.stories.tsx` rule in `component-patterns.mdc`. `"use client"` only when needed. Page
    files only fetch data and render wrapper `<div>`s (`component-patterns.mdc`, `html-rules.mdc`
    → Page Structure).
  - **Shared components**: `Heading` (`as`/`size`), `Button` (`label`, `variant`, `icon` as a
    Lucide name, `href`), `Input`, `Select`, `Textarea`, `Modal` (native `<dialog>`),
    `EmptyState` (`icon`, `title`, `description`, `action`, `bordered`) and `Section`. Raw
    `<h1>`–`<h5>`, `<button>`, `<input>` and `<select>` are never used outside them
    (`html-rules.mdc`). Icons come from `lucide-react`.
  - **Copy**: no hardcoded text. `next-intl` runs in its single-locale mode (no locale routing),
    with `messages/en.json`. Config arrays store keys and resolve labels with `t()`. ICU is used
    for counts (`html-rules.mdc` → Text & Translations).
  - **CSS**: CSS Modules with BEM (`.poster`, `.poster__badge`, `.poster--missing`); no
    `!important`; no inline styles; no literal colors. Every state, media query or container
    change reassigns a `--_` private variable instead of overriding the property. States are
    styled from `aria-*` or `data-*="true"`. Stacked layouts use `display: grid; gap`. Safari
    rules apply (`color-mix(in srgb …)`, not relative color syntax; `flex-shrink: 0` on icons;
    explicit sizes for square buttons). Scrollbars use standard properties first
    (`css-styling.mdc`).
  - **Tokens**: the semantic names from `css-styling.mdc` (`--background`, `--on-background`,
    `--surface`, `--surface-container`, `--surface-container-high`, `--on-surface`,
    `--on-surface-variant`, `--outline`, `--primary`, `--on-primary`, `--error`, `--on-error`), set
    to dark values in `src/styles/tokens.scss`: background `#0b0b0d`, surface container
    `#16161a`, text `#f5f5f7` and muted `#a1a1aa` (both AA on the background), primary (accent)
    `#e5484d`, plus a radius scale (6 px cards, 999 px pills), a 4 px spacing scale, and motion
    tokens (200 ms hover, 300 ms pages, `cubic-bezier(.2,.8,.2,1)`). The app is dark only, so the
    dark values are the base values. Typography uses `@include typo.*` mixins (`typo.hero`,
    `typo.h1`–`typo.h5`, `typo.body`, `typo.meta`) on the system font stack, with no web fonts
    (Principle II).
  - **Motion**: always inside `@media (prefers-reduced-motion: no-preference)`. This is also how
    view-transition animations are turned off, instead of the guide's `!important` reset, which
    `css-styling.mdc` forbids.
  - **IDs**: stable ids derived from record UUIDs (for example `hint-<concertId>`), never
    `useId()`, for anything rendered on both server and client (`component-patterns.mdc`). This also
    satisfies the guides' need for unique per-instance ids and anchor names.
- **Platform decisions from `modern-web-guidance`**:
  - **Shelves** (guide `carousel`): a native horizontally scrollable track with
    `scroll-snap-type: x mandatory` (Widely available), `overscroll-behavior-x: contain` (never the
    shorthand), and `scrollbar-width: none`. It is a named `region` with
    `aria-roledescription="carousel"`, and items are `role="group"` with "N of M" labels.
    Previous and next are real `Button`s with accessible names and 24 px minimum targets. Shelves
    are finite, so the buttons are disabled at the ends, and focus moves to the opposite button when
    one becomes disabled. Button state is updated after scrolling settles (`scrollend`, with a
    debounced `scroll` fallback). There is **no custom arrow-key handling**: native Tab and
    scrolling are preserved, because the guide says "do not intercept keys" without a defined
    need.
  - **Hover card** (guide `hovercard`): a poster link with `interestfor="hint-<id>"` targeting
    a `<div popover="hint" role="tooltip">` (the guide's rule for a trigger that navigates),
    with `aria-describedby` on the link and no `aria-expanded`. It is positioned with CSS anchor
    positioning (`position-area` + `position-try-fallbacks: flip-block, flip-inline`) and
    animated with `@starting-style`, `transition-behavior: allow-discrete` and `overlay`. All of
    these are newer than Widely available, so per the policy this is **progressive enhancement
    with no polyfills**:
    - Where interest invokers are missing (Safari), a small client script (under 40 lines) calls
      `showPopover()`/`hidePopover()` on `pointerenter`/`focus` with a 500 ms delay, and closes on
      leave, blur and Escape.
    - Where anchor positioning is missing (Firefox), the whole feature is gated behind
      `@supports (position-area: block-end)` and the script does nothing, so the poster stays a
      plain link with its caption.
    - The card never receives focus (WCAG 3.2.1), and it only repeats information available on the
      detail page. Because it is in the top layer, the shelf's horizontal scroll container can't
      clip it, which is the classic Netflix problem.
  - **Modals** (guides `dialog`, `animate-to-from-top-layer`): the shared `Modal` is a native
    `<dialog>` opened with `showModal()` (no `role="dialog"`/`aria-modal`) and labelled with
    `aria-labelledby`. The pickers (folder, identify artist, choose artwork) use
    `closedby="any"`. Forms with unsaved input use `closedby="none"` plus a `cancel` handler.
    Scroll is contained with `overscroll-behavior: contain` on the dialog, never with
    `overflow: hidden` on `body`. Entry and exit use `@starting-style` and `allow-discrete`; exits
    are instant where `overlay` is unsupported.
  - **Filter sheet** (guide `navigation-drawer`): a drawer-only `<dialog>` opened with
    `showModal()`, sliding in from the inline end. The scroll-driven backdrop fade is progressive
    enhancement.
  - **Poster → detail morph** (guide `same-document-transitions`): the App Router navigates within
    one document, so this is a same-document view transition. The navigation is wrapped in
    `document.startViewTransition` when it exists (otherwise it navigates directly). Temporary
    `view-transition-name: poster-<id>` names go on the clicked poster and the detail backdrop
    only, and are removed when `finished` resolves. Focus then moves to the detail page's `h1`
    (`tabindex="-1"`). The animations are declared only under `no-preference` motion.
  - **Images** (guide `optimize-image-priority`): only the hero backdrop gets
    `fetchpriority="high"` (never `loading="lazy"`). Shelf and grid posters use `loading="lazy"`,
    plus `fetchpriority="low"` for items beyond the first visible screen of a shelf. All have
    explicit `width`/`height` or `aspect-ratio`, a dominant-color background and the blurred
    placeholder (FR-043).
  - **Motion** (guide `motion`): only `transform`, `opacity` and individual transform
    properties are animated. Nothing animates automatically for long periods, so no pause control
    is needed. The hero doesn't auto-rotate.
- **Rationale**: the reference screenshots (Cinaura browse and detail) are this pattern: a black
  canvas, poster shelves, a focus card that expands into a wide one, and full-bleed detail
  backdrops. The owner's rules keep the code consistent with their other projects, and the
  platform features remove a carousel library, a popover library and a modal library.
- **Alternatives considered**: a component library such as MUI or Chakra (conflicts with SCSS
  modules and the rules); the `interestfor`, `@oddbird/popover-polyfill` and
  `@oddbird/css-anchor-positioning` polyfills (forbidden by the rules); a CSS-only hover card
  inside the poster (clipped by the shelf's scroll container); a JS portal with manual
  positioning (more code than the native top layer).

## R14. Postgres / Supabase portability (FR-031, FR-032)

- **Decision**: make the local schema a strict subset of what Postgres accepts, and add a SQL
  export.
  - **Identifiers**: every table's primary key is a UUID stored as `TEXT` (generated with
    `crypto.randomUUID()`), never an auto-incremented integer. Foreign keys refer to UUIDs. In
    Postgres they become `uuid` columns.
  - **Types**: only `TEXT`, `INTEGER`, `REAL` and booleans stored as `INTEGER` 0/1. Each maps to
    `text`, `bigint`, `double precision` and `boolean` in a type map in one file
    (`src/lib/portability/types.ts`). Timestamps are ISO 8601 UTC strings that Postgres
    `timestamptz` parses. JSON arrays (`sync_source.skipped`) become `jsonb`.
  - **SQL features**: no SQLite-only features in the schema (no `WITHOUT ROWID`, no
    `AUTOINCREMENT`, no virtual tables). Constraints are written as standard `CHECK`, `UNIQUE` and
    `REFERENCES … ON DELETE CASCADE / SET NULL`. Derived columns (`search_text`, `sort_date`,
    `sort_artist`, `dup_key`) are ordinary columns maintained by the app. They are exported as
    data, so Postgres has nothing extra to compute.
  - **Postgres schema**: `db/postgres/schema.sql` is the Postgres version of the schema, written
    by hand and kept in step with `src/lib/db/schema.ts`. A unit test compares their table and
    column lists so they can't drift apart.
  - **Export**: "Export for Supabase / Postgres" produces one `.sql` file: `BEGIN;`, the
    contents of `schema.sql` (`CREATE TABLE IF NOT EXISTS …`), then `INSERT` statements in
    batches of 500 rows per table in dependency order (with literals escaped by doubling quotes,
    `E''` not used), then `COMMIT;`. It can be pasted or uploaded into Supabase's SQL editor or
    run with `psql`. Artwork files aren't included; the export page shows the artwork folder's
    path and notes that the `artwork.cache_key` names are ready to upload to a storage bucket.
  - Machine-specific values (`source.path`) are exported as they are. A future move decides how to
    map them.
- **Rationale**: the expensive part of a later migration is identity and type mismatches. UUIDs
  and a Postgres-safe type subset remove both now, at almost no cost. A plain SQL file needs no
  dependency and no Supabase account, and doesn't conflict with Principle I.
- **Alternatives considered**: an ORM with multiple database drivers (such as Drizzle or Prisma),
  which is heavier and premature (YAGNI) before the move is decided; a CSV per table (Supabase can
  import CSVs, but table by table and without the schema); running Postgres locally now (a
  separate server process, which breaks "one process").

## R15. Fixing wrong matches, Kodi-style (FR-044–FR-049)

- **Decision**:
  - **Identify artist** uses the MusicBrainz artist search
    (`https://musicbrainz.org/ws/2/artist?query=<text>&limit=10&fmt=json`), which returns ranked
    candidates with `name`, `disambiguation` (for example "US alt-country band"), `country`,
    `life-span` and `type`. This is the same source Kodi uses for music. It needs no key. Requests
    send a generic `User-Agent: concert-vault/<version>` without personal contact details, and are
    limited to 1 per second, as MusicBrainz requires.
  - **Candidate images** come from TheAudioDB by MusicBrainz id
    (`artist-mb.php?i=<mbid>`), loaded one at a time for the visible candidates. The list doesn't
    wait for them.
  - **Picking a candidate** stores its MusicBrainz id and fetches its images through TheAudioDB
    by that id, replacing the artist's previous online artwork. It sets
    `artist_lookup.pinned = 1`. "None of these" stores `state = no_match` and `pinned = 1`.
    "Fetch all" (R12) skips pinned artists.
  - The automatic "Fetch all" stays name-based (R12), but when TheAudioDB returns a MusicBrainz id
    it is stored, so a later "Identify" can show which candidate is current.
  - **Owner-supplied artwork**: an upload uses a form `<input type="file" accept="image/*">`, sent
    to a server action and limited to 4 MB (amended 2026-11-30: the server-action body limit is 4 MB,
    `src/lib/upload-limits.ts`, and the browser checks the size first). A web address is downloaded
    once by the server with a 15-second timeout, and only `http(s)`, with the content type checked. Both go
    through the R11 pipeline with `origin = manual`, so they are resized, cached, and get a
    placeholder and dominant color. Manual artwork is ranked above every automatic origin.
  - **Refresh from files** runs the R4 sync steps (walk → recognize → details → artwork → merge)
    for a single concert folder or file. It returns a before-and-after diff of the `scanned_*`
    fields for the UI. If recognition now produces a different set of concerts (for example
    because files were split), it tells the owner to run a source sync instead.
  - **Rename artist across concerts** finds concerts by `artist_key` (normalized), shows the count,
    and applies `artist_override` in one transaction through the concert write helper, so
    `dup_key` and the shelves update.
- **Rationale**: this mirrors the Kodi workflow the owner asked for (refresh, choose from a list,
  or set it yourself). Name-only lookups can't tell same-name artists apart, and the MusicBrainz
  disambiguation text exists precisely for that. Pinning stops automatic fetches from undoing the
  owner's work.
- **Alternatives considered**: candidates from TheAudioDB's name search only (it usually returns a
  single artist, so there's nothing to choose from); Discogs (requires a personal token); pasting
  a provider URL instead of searching (worse experience, though web-address artwork covers the
  manual case).

## R16. Quality badges (FR-051, FR-052)

- **Decision**: read stream properties locally. Video uses `ffprobe -show_streams -show_format`
  (header only, the same call as R3's duration probe). Audio uses `music-metadata` `format`
  (codec, lossless, bitsPerSample, sampleRate, numberOfChannels, bitrate). Properties are stored
  per media file and summarized per concert as JSON (`concert.quality`), so posters can show a
  badge without extra queries.
  - **Resolution class**: by height. ≥ 2000 is 4K, ≥ 1000 Full HD, ≥ 700 HD, otherwise SD.
  - **HDR**: `color_transfer` = `smpte2084` is HDR10, `arib-std-b67` is HLG. A DOVI
    configuration record in the stream's side data, or a `dvhe`/`dvh1` codec tag, is Dolby Vision.
  - **Atmos**: an audio `profile` containing "Atmos" (TrueHD/Atmos, E-AC-3 JOC). **DTS:X**: a
    `profile` containing "DTS:X". Channels come from `channels` and `channel_layout` (7.1, 5.1,
    stereo).
  - **Audio files**: "Lossless" when the codec is lossless (FLAC, ALAC, WAV, APE, WavPack).
    "Hi-Res" when bit depth > 16 or sample rate > 48 kHz. The badge reads like
    "Lossless 24-bit/96 kHz".
- **Rationale**: this is how Netflix and Plex derive their badges, and it costs no network access
  and no extra disk reads beyond R3's header probe.

## R17. Sidecar files: Kodi/Jellyfin NFO and artwork (FR-055, Principle IV v2.0.0)

- **Decision**:
  - **Read** on every sync, always:
    - Folder concerts: `movie.nfo` or any single `*.nfo` in the folder. Single-file concerts:
      `<stem>.nfo`. Parsed as Kodi `<movie>` XML (`title`, `year`, `premiered`, `plot`, `genre`,
      `studio`, `uniqueid type="tmdb"`), using a small tolerant regex/XML reader with no new
      dependency.
    - Artwork: `poster.jpg`, `folder.jpg`, `cover.jpg` and `<stem>-poster.jpg` for posters;
      `fanart.jpg`, `backdrop.jpg` and `<stem>-fanart.jpg` for backdrops; `clearlogo.png` for the
      logo.
    - NFO values rank above names and tags (FR-055). An NFO's TMDb id pins the online match
      (Cinaura behaves the same way).
  - **Write** only when the source's `write_sidecars` setting is on, or on an explicit "Save to
    folder":
    - Folder concerts get `movie.nfo`, `poster.jpg`, `fanart.jpg` and `clearlogo.png`.
      Single-file concerts get `<stem>.nfo`, `<stem>-poster.jpg` and `<stem>-fanart.jpg`.
    - Each file is written to a temporary name in the same folder, then renamed atomically.
    - Before writing, the path is checked. If a file exists there and isn't recorded in
      `sidecar_file` as ours, it is skipped and reported ("exists, not ours").
    - Every write is recorded (path, kind, size, sha256). A file we wrote is replaced only if
      its current hash still matches our record, so edits made by the owner or another tool win.
    - Nothing is ever written to an offline or read-only source.
  - JPEG images are written at their original resolution, up to 2000 px on the long edge.
- **Rationale**: these are the conventions Kodi, Jellyfin, Emby and Cinaura all read, so the
  collection becomes portable. The ownership records make the amended Principle IV enforceable.
- **Alternatives considered**: Plex-only naming (fewer readers); a hidden `.concert-vault/`
  folder (other apps can't read it); writing always (rejected by the owner, who chose opt-in).

## R12a. Amendment: official covers and band information (FR-050, FR-053)

- **Decision**: still opt-in and still triggered by the owner (Principle I).
  - **TMDb** (the owner's v3 key, stored in `setting.tmdb_api_key`): `search/movie` with the
    title and year (artist + title when the title alone is ambiguous). It is matched by
    normalized title and a year within ±1. Images come from `w780` posters and `w1280`
    backdrops; the overview is kept as the plot.
  - **MusicBrainz → Cover Art Archive** fallback: a `release-group` search by artist and title
    (1 request per second, generic User-Agent), then `coverartarchive.org/release-group/<id>/front`.
  - **Band information**: TheAudioDB `search.php` (biography, genre, origin, formed year,
    thumbnail, fanart, logo), with the Wikipedia REST `page/summary/<artist>` as a fallback
    biography. Stored on `artist_lookup`.
  - Online concert artwork is stored as `origin = online` with `concert_id` set, so the artwork
    table now allows online artwork owned by either a concert or an artist.
- **Rationale**: tested on a public example (Metallica *S&M2*): Cover Art Archive returned the
  official cover, and TheAudioDB returned genre, formed year, origin, logo and fanart. TMDb gives
  the best concert-film posters, as Cinaura and Kodi show, but needs the owner's free key.

## R18. Artwork quality and match safety (amendment 2026-11-29)

- **Decision**:
  - TMDb images are downloaded at `original` size, and video frames at native resolution.
  - The cache keeps backdrops up to 2560×1440 and posters up to 1000×1500 (WebP q90/q82).
    Images are never upscaled.
  - `CACHE_VERSION` is part of each cache file name. Previous-version files keep being shown
    until a sync or fetch rebuilds them, then they are removed. TMDb covers that came from the
    old `w780`/`w1280` sizes are fetched again.
  - A TMDb match now also requires the artist to appear in the result's title or overview. A
    fetch clears an unpinned earlier match that no longer passes.
- **Rationale**: the owner noticed soft hero backdrops (TMDb's 1280 px image stretched to
  1920 px). Order-free word matching accepted the wrong film ("Us + Them" → the ballet
  "Them/Us").

## R19. Publishing a read-only snapshot to Netlify (FR-058–FR-062, constitution v3.0.0)

- **Decision**: a second build mode of the same Next.js app, producing a fully static site.
  - **Snapshot**: `scripts/snapshot.ts` reads the local SQLite catalog and writes
    `publish/snapshot.json`. It contains concerts with effective fields, show title, plot, notes,
    the quality summary and band information, and nothing else: no paths, no source names, no file
    lists. It also copies the cached artwork for referenced images to
    `publish/public/art/<id>/{sm,lg}` (WebP).
  - **Build mode**: `CONCERT_VAULT_PUBLISH=1 next build`. In `next.config.ts`, publish mode sets
    `output: "export"`, `distDir: "publish/.next"`, and `pageExtensions: ["publish.tsx",
    "publish.ts"]`, so only `page.publish.tsx` / `layout.publish.tsx` files form the site. These
    files reuse the existing UI components, and read the snapshot instead of the database. In
    normal mode they are ignored, because `page.publish.tsx` is not named `page.tsx`.
  - **Routes**: concert and band pages use `generateStaticParams` over the snapshot (same slugs as
    locally).
  - **Catalog**: search, sort, filters and grouping run in the browser over the snapshot, reusing
    the same rules as the server query. A pure TypeScript port is shared by both and unit-tested
    against `catalogQuery` results.
  - **Password**: a Netlify Edge Function (`netlify/edge-functions/auth.ts`) checks HTTP Basic
    auth on `/*` against the `PUBLISH_PASSWORD_HASH` environment variable (SHA-256, set with
    `netlify env:set`). This works on the free tier, and the password is never in the built files.
  - **Images**: images are served with `Content-Type: image/webp` through `_headers`, and are
    cached immutably (names change per snapshot version).
  - **Deploy**: `pnpm publish:site` runs the snapshot, the build and
    `netlify deploy --dir=publish/out --prod`, using netlify-cli run on demand with `pnpm dlx`. The
    first run links the site (`netlify link`/`init`), which the owner does once with their own
    Netlify login.
  - **Privacy check**: before deploying, the script scans the output for any configured source
    path or source name, and aborts if one is found (SC-019).
- **Rationale**: the owner's Mac remains the only place that reads drives and stores the master
  data (Principles I and IV). A static site needs no server, database or secrets on Netlify, costs
  nothing on the free tier, and is fast on phones. Reusing the components keeps the published
  copy visually identical.
- **Alternatives considered**:
  - SSR on Netlify Functions with SQLite: there is no persistent disk, so the database would have
    to ship with every deploy and be read in each function. That is slower, and it would expose a
    server.
  - Supabase as the backend (rejected by the owner for now; it remains possible later because the
    data is Postgres-ready, R14).
  - A tunnel to the local app (needs the Mac to be on).


## R20. Image shapes and fitting; fanart.tv (amendment 2026-11-30, FR-071–FR-074)

- **Decision**: fit each image to its slot by shape. Standard source shapes: TMDb posters 2:3 and
  backdrops 16:9; Cover Art Archive covers 1:1; TheAudioDB band photos 1:1, fanart 16:9, logos about
  800×310; fanart.tv `artistbackground` 1920×1080 (16:9), `artistthumb` and `albumcover` 1000×1000
  (1:1), `hdmusiclogo` 800×310; video frames 16:9. A source within ×/÷1.35 of the slot's shape is
  cropped (attention-based for posters); a farther one (a square in a 2:3 poster is 1.5 off) is placed
  whole on a blurred, darkened copy of itself. Video frames are always cropped.
- **fanart.tv**: `GET https://webservice.fanart.tv/v3/music/{mbid}?api_key=…` with the owner's
  personal key; only the MusicBrainz id is sent. Images sorted by likes; up to 4 backgrounds and 3
  photos kept per band, plus the HD logo. The key is checked with a fixed public artist id (401/403 =
  refused). Asked once per band (`fanart_checked_at`).
- **Backdrop ranking**: a band backdrop (yours or online) ranks above a concert's video frame, but
  below its own sidecar, embedded or online backdrop. Posters are unchanged.
- **Quality tiers**: shown as 4K · HD · SD (Full HD shown as HD), coloured with the Stats chart slots
  (`src/lib/resolution-tone.ts`); the stored measurement keeps Full HD.
- **Band search**: MusicBrainz first, TheAudioDB name search as the fallback (only artists carrying a
  MusicBrainz id are offered); failures are reported, not shown as "no results".
- **Alternatives considered**: always cropping (cuts titles and faces off square covers); letterboxing
  on a flat colour (looks unfinished next to full-bleed posters); scraping streaming services such as
  Qello (login-only, terms forbid it, and it would break the privacy rule on network access).

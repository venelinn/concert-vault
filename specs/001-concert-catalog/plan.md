# Implementation Plan: Concert Catalog

**Branch**: `001-concert-catalog` | **Date**: 2026-11-29 (amended for sources, sync and duplicates) | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/001-concert-catalog/spec.md`

## Summary

A local-only Next.js app that catalogs the owner's downloaded concerts across several **source**
folders. When the owner asks for a sync, the server scans every source (or one), read-only.
It recognizes concerts using FR-002's folder and file rules, takes artist, date, venue and city
from tags and names, skips offline sources without marking anything missing, and stores
everything in a local SQLite file through Node's built-in `node:sqlite`. The catalog page is a
server component driven entirely by URL parameters for search, sort and filter. Notes and
corrections are kept separate from the scanned values, so syncs never overwrite them.

Duplicates (same normalized artist and same full date) come from an indexed derived key rather
than stored groups. The owner can mark a preferred copy or dismiss a group, and files are never
touched. The whole catalog can be exported and imported as a JSON file.

The UI follows a dark, artwork-led streaming-service design (Netflix and Cinaura as references):
a hero, poster shelves, expanding hover cards, and full-bleed detail pages. It is built with
hand-written SCSS modules and design tokens. Every concert gets artwork, taken in order from its
folder images, embedded covers, ffmpeg video frames, opt-in online artist images
(TheAudioDB/MusicBrainz), or a generated poster. All artwork is cached locally with `sharp`.

Wrong matches are fixed the way Kodi does it: refresh a concert, identify the artist from a list
of candidates, or supply your own details and artwork, with pinning so automatic fetches never
undo them. Every key is a UUID and the schema uses only Postgres-compatible types, so a
one-click SQL export loads straight into Supabase when the owner decides to move. See
[research.md](./research.md) for the decisions (R1–R15).

## Technical Context

**Language/Version**: TypeScript 5.x (strict) on Node.js ≥ 22.18 (22.23 installed)

**Primary Dependencies**: Next.js 16 (App Router), React 19, `music-metadata` (tag reading and
embedded covers), `sharp` (artwork resizing; already installed with Next.js), `next-intl` (all UI
copy, single locale), `lucide-react` (icons) and `sass` (dev). There is no Storybook (the owner's decision, which overrides
the `.stories.tsx` rule in `component-patterns.mdc`).

**Frontend rules (mandatory for every UI task)**: the owner's `frontend-rules` skill (the
boats-web rules: `css-styling.mdc`, `html-rules.mdc` and `component-patterns.mdc`) and Google's
`modern-web-guidance` skill, both loaded before any component is written. `frontend-rules` wins
conflicts. The browser policy is Baseline Widely available, with newer features only as
progressive enhancement and no polyfill packages (research R13).
Storage uses the built-in `node:sqlite`, so there's no database dependency. The optional system
tool `ffmpeg` is used for video frames.

**External services (opt-in only)**: TheAudioDB (artist images) and MusicBrainz (artist
candidates), called only from owner-started actions, sending only artist names or ids.

**Storage**: SQLite file at `./data/concert-vault.db` (overridable with `CONCERT_VAULT_DATA_DIR`)

**Testing**: `node --test` with native type stripping, for data-risk code only (research R8). Manual
checks follow [quickstart.md](./quickstart.md).

**Target Platform**: the owner's machine (macOS, with sources on internal and external drives),
running `next start` on localhost in a current desktop browser

**Project Type**: a single local web application (UI and server in one Next.js process)

**Performance Goals**: search, sort and filter under 200 ms with 10,000 concerts; Duplicates
view and the home screen's first shelves under 1 s; smooth (60 fps) hover and scrolling; first
results from a 1,000-concert source in under 2 minutes

**Constraints**: works fully offline; no outbound network requests unless the owner turns on
online artwork and starts a fetch or search; never writes to any source folder (artwork is cached
in the data directory); one process; drives may disconnect at any time; schema limited to
Postgres-compatible types with UUID keys

**Scale/Scope**: one user; a handful of sources; up to roughly 10,000 concerts and 200,000 media
files in total; 6 screens (home, catalog, concert detail, duplicates, sources, settings) and
2 modals (identify artist, choose artwork), as listed in
[contracts/ui-screens.md](./contracts/ui-screens.md)

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check | Pre-research | Post-design |
|-----------|-------|--------------|-------------|
| I. Private by Default | Data stored only locally; no telemetry; third-party calls opt-in, owner-triggered and minimal | ✅ | ✅ Single SQLite file. TheAudioDB and MusicBrainz are called only when `online_artwork` is on and the owner starts a fetch or search, sending only artist names or ids with a generic User-Agent (R12, R15). The Postgres export is a file the owner downloads; nothing is uploaded (R14). |
| II. Offline-First | Core features work offline; no CDN assets | ✅ | ✅ No web fonts or CDN. Online images are downloaded once and served locally. Generated posters need nothing. Quickstart scenarios 12 and 21 check this. |
| III. Simplicity / YAGNI | One process; dependencies justified | ✅ | ✅ Manual sync with no watcher; derived duplicate groups; a hand-built design system with no UI library; SQL export instead of an ORM; `ffmpeg` is optional. New dependencies are justified below. |
| IV. Media Library Is Read-Only | No writes to media; edits stored in the app; exportable | ✅ | ✅ "Sync" means catalog ← disk only. Duplicates are report-only. All artwork, including uploads, goes to `<data dir>/artwork` (FR-034). ffmpeg writes only to the cache. Export v1 covers sources, notes, decisions and artwork choices. |
| V. Finding Is the Core Feature | Under 200 ms at 10,000 concerts; state in the URL | ✅ | ✅ Indexed columns plus `search_text` and `dup_key`. [url-state.md](./contracts/url-state.md) covers `view`, `source`, `dups` and `incomplete`, and every shelf maps to a catalog URL. |
| Tech constraints | Next.js App Router, strict TypeScript, SCSS modules, localhost, embedded store | ✅ | ✅ |
| Workflow | `tsc` and lint gates; tests for data-risk code | ✅ | ✅ Tests now also cover the overlap check, offline handling and duplicate grouping. |

**Result**: PASS. There are no violations. No constitution change is needed: sync is manual,
duplicates are report-only, online artwork is opt-in, and the Supabase work is preparation only.
**Note**: actually moving the catalog to Supabase later would conflict with Principles I and II
and the "Storage" technology constraint, so it will need a MAJOR constitution amendment first.

## Project Structure

### Documentation (this feature)

```text
specs/001-concert-catalog/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/
│   ├── url-state.md
│   ├── server-interface.md
│   ├── ui-screens.md
│   ├── export-format.md
│   └── postgres-export.md
└── tasks.md             # Phase 2 output (/speckit-tasks)
```

### Source Code (repository root)

```text
src/
├── app/
│   ├── layout.tsx                # TopBar, tokens, offline banner
│   ├── page.tsx                  # Home: hero + shelves
│   ├── catalog/page.tsx          # Grid/list with search, sort, filters (reads searchParams)
│   ├── concerts/[id]/page.tsx    # Detail, notes, corrections, artwork, files, duplicates, ⋯ menu
│   ├── duplicates/page.tsx       # Duplicate groups, preferred copy, dismiss
│   ├── sources/page.tsx          # Add, rename, relocate, remove sources; sync
│   ├── settings/page.tsx         # Online artwork, default view, backup and Postgres export
│   ├── art/[id]/[size]/route.ts  # Cached artwork
│   └── api/
│       ├── sync/status/route.ts
│       ├── artwork/status/route.ts
│       ├── artist-candidate-image/route.ts
│       ├── export/route.ts
│       └── export/postgres/route.ts
├── styles/                       # tokens.scss (semantic tokens), _typo.scss (typo.* mixins), mixins.scss, globals.scss
├── i18n/request.ts               # next-intl single-locale config
├── components/                   # One folder per component: Name/{Name.tsx, Name.module.scss, index.ts}
│   └── ui/                       # Design system: Heading, Button, Input, Select, Textarea, Modal, Section, EmptyState,
│                                 #   Chip, Skeleton, GeneratedPoster, Poster, HoverCard, Shelf, Hero
├── actions/                      # Server actions (contracts/server-interface.md)
└── lib/
    ├── db/                       # node:sqlite connection, schema, repositories, queries
    ├── sources/                  # Path validation and overlap check
    ├── scan/                     # Folder walk, recognition, tags, merge, sync runner, single-concert refresh
    ├── parse/                    # Name and date parsing
    ├── search/                   # Normalization, URL-state ⇄ query
    ├── duplicates/               # dup_key, grouping and dismissal signatures
    ├── artwork/                  # Image discovery and ranking, sharp processing, ffmpeg frames, cache, choice
    ├── online/                   # TheAudioDB + MusicBrainz clients (opt-in, rate-limited)
    ├── shelves/                  # Home shelves and featured-concert selection
    ├── portability/              # Postgres type map and SQL export
    └── backup/                   # JSON export and import
messages/
└── en.json                       # All UI copy (frontend-rules → Text & Translations)
CLAUDE.md                         # Project agent notes: load frontend-rules + modern-web-guidance before UI work
db/
└── postgres/schema.sql           # Postgres equivalent of src/lib/db/schema.ts (R14)
tests/
└── unit/                         # node --test
scripts/
└── fixture.ts                    # Builds fixtures/source-a, source-b (and --large), plus a hash command
data/                             # SQLite file and artwork/ cache (git-ignored)
```

**Structure Decision**: a single Next.js project at the repository root, using `src/`. The domain
logic in `src/lib/` has no Next.js imports and uses relative imports, so `node --test` can run it
directly.

## Complexity Tracking

There are no constitution violations. The new dependencies are justified here, as Principle III
requires.

| Addition | Why Needed | Simpler Alternative Rejected Because |
|----------|------------|-------------------------------------|
| `music-metadata` | Reads embedded tags from FLAC, MP3, M4A, OGG, WAV, MKV and MP4 (FR-004) | Writing tag parsers for 7 container formats by hand would be far larger and buggier. |
| `sass` (dev) | SCSS modules are required by the constitution's technology constraints | Plain CSS modules would break the stated styling constraint. |
| `sharp` (explicit) | Resizing, WebP conversion, dominant color and placeholders for artwork (R11) | It's already installed with Next.js. Listing it explicitly pins the version the code imports. Serving full-size originals would make shelves slow and fail when drives are offline. |
| `next-intl` | `frontend-rules` forbids hardcoded copy, and boats-web uses next-intl. It runs in single-locale mode, with no routing | A hand-written `t()` helper would drift from the owner's conventions, with little saved. |
| `lucide-react` | `frontend-rules` `Button` takes Lucide icon names | Inline SVGs per icon would be duplicated and inconsistent with the rules. |
| `ffmpeg` (optional system tool) | Video-frame posters (FR-033, step 3) | Not an npm dependency. If it's missing, video concerts fall back to the next artwork source. |
| Two opt-in web services | Artist images and identification (FR-035, FR-044) | Most downloaded shows have no artwork, and the requested streaming-service look depends on it. It is opt-in and minimal, as Principle I allows. |

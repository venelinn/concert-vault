# Implementation Plan: Band members with photos

**Branch**: `main` (work on main) | **Date**: 2026-12-25 | **Spec**: [spec.md](spec.md)
**Input**: Feature specification from `specs/017-band-members/spec.md`

## Summary

Show each band's members as a row of round photos with name and instruments: "In this concert" (the lineup
on the concert's date) on the web concert page and the TV concert screen, and "Members" (current, then
former members dimmed with their years) on the web band page. Members come from MusicBrainz `member of band`
relations (one call per band). Photos come from one Wikidata SPARQL query per band (MBID → P18), downloaded as
500 px Commons thumbnails and cached as a new square `portrait` artwork shape. They're stored in a new
`band_member` table and served through the existing `/art` route via a `getArtwork` fallback, so the TV API,
the NAS snapshot and the friends copy pick them up without new routes. The TV gets a `members` field on
`ConcertDetail` and a Cinaura-style row in 0.16.0.

## Technical Context

**Language/Version**: TypeScript 5.9 on Node ≥ 22.18 (Next.js 16.4, React server components); Kotlin
(Compose for TV) for the TV app.
**Primary Dependencies**: existing only: `sharp` 0.35 (image processing), `node:sqlite` via
`src/lib/db`, next-intl. TV: Coil (images), kotlinx.serialization. No new dependency.
**Storage**: SQLite in the data directory: new table `band_member`, new column
`artist_lookup.members_checked_at`. Cached webp files in the artwork folder. Postgres parity file updated.
**Testing**: `node --test` unit tests in `tests/unit/` (lineup rule, MusicBrainz/SPARQL parsing from
fixtures, repair keeps member and show keys, getArtwork fallback, backup round trip); `pnpm typecheck`,
`pnpm lint` (incl. `lint:styles`); TV checked on the device with screenshots.
**Target Platform**: the owner's Mac (dev server / `next start`), browsers with Baseline Widely available,
Google TV (Chromecast) for the app.
**Project Type**: local web app + thin Android TV client.
**Performance Goals**: no extra work while browsing (members are read from SQLite with the page's existing
queries; one indexed query per page); the backfill runs once in the background job (≈15–20 min for a few
hundred bands, set by the MusicBrainz 1.1 s pace).
**Constraints**: constitution I/II (opt-in online, minimal queries: only MBIDs/Wikidata ids and Commons file
names; images cached locally, never hotlinked); privacy rules in CLAUDE.md (all network through
`src/lib/online/http.ts`); FR-010 limit of 12 members per row.
**Scale/Scope**: a few hundred bands, typically 3–6 members each; up to about 2 thousand member photos at
240/480 px (around 50 MB of cache).

## Constitution Check

*GATE: checked before Phase 0 and again after Phase 1.*

| Principle | Check | Result |
|---|---|---|
| I. Private by Default | New calls go to MusicBrainz, Wikidata SPARQL and Wikimedia Commons, only during the owner-started online fetch, gated by `online_artwork`, through `http.ts`. They send band/member MBIDs and Commons file names: no names, paths or catalog data. Members are public facts, so publishing them adds no owner data. | Pass |
| II. Offline-First | Photos are downloaded once and served from the local cache; pages and the TV work offline with stored members. A failed lookup leaves pages as they were. | Pass |
| III. Simplicity | No new dependency, route, service or background process. It reuses the online job, the artwork cache and serve path, the TV detail and NAS snapshot. One new table (the `show_artwork` precedent) instead of rebuilding `artwork`. | Pass |
| IV. Media never modified | Writes only to the data directory (database and artwork cache). Nothing next to media. Members are exported in backups (JSON). | Pass |
| V. Finding is the core | No change to search, sort or filter; the catalog queries are untouched. | Pass |
| Tech constraints | Images self-hosted (no CDN at runtime). SQLite local. The TV stays a thin client (it renders server-made data). | Pass |

Post-design re-check (after data-model.md and contracts): unchanged, **Pass**. Complexity Tracking: none.

## Project Structure

### Documentation (this feature)

```text
specs/017-band-members/
├── spec.md
├── plan.md              # this file
├── research.md          # M1–M14
├── data-model.md        # band_member, artist_lookup.members_checked_at
├── quickstart.md        # how to check it end to end
├── contracts/members.md # ConcertDetail.members for the TV API and the NAS snapshot
├── checklists/requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/lib/
├── members/
│   ├── lineup.ts            # NEW: lineupFor, bandMembers, date ranges, years text (pure, node --test)
│   ├── store.ts             # NEW: read/replace a band's members (rows ↔ Member), photo reuse
│   └── fetch.ts             # NEW: fetchMembers(db, artistKey, mbid): MB → SPARQL → photos → store
├── online/
│   ├── providers.ts         # + musicbrainzMembers(mbid), wikidataPortraits(mbids); ARTWORK_HOSTS + Wikimedia
│   └── fetch.ts             # fetchBand / startOnlineFetch: members after band info + backfill pass
├── artwork/
│   ├── process.ts           # + "portrait" role (square 240/480, attention crop)
│   ├── repo.ts              # getArtwork → memberPhoto fallback; membersFor(db, artistKey)
│   └── repair.ts            # live keys include band_member and show_artwork
├── db/schema.ts             # + band_member table, + artist_lookup.members_checked_at (ADDED_COLUMNS)
├── backup/format.ts         # + band_member in EXPORTED_TABLES / OPTIONAL_TABLES
├── tv/present.ts, catalog.ts# ConcertDetail.members (TvMembers)
└── tvsync/snapshot.ts       # members[].photo → snapshotArt
db/postgres/schema.sql       # parity
src/components/MembersRow/   # NEW: MembersRow.tsx, MembersRow.module.scss, index.ts
src/app/concerts/[slug]/     # data.ts (+ members), page.tsx, page.publish.tsx (row before About the band)
src/app/artists/[slug]/view.tsx  # Members section (current, former)
messages/en.json             # Band.members.*
tests/unit/                  # members-lineup, members-parse, members-store, repair-keys, backup
tv/app/src/main/kotlin/app/concertvault/tv/
├── data/Models.kt           # TvMembers, TvMember; ConcertDetail.members = null
├── data/nas/NasSource.kt    # ConcertNas.members → detail (NAS photo paths)
├── ui/MembersRow.kt         # NEW: round photos row
└── ui/ConcertScreen.kt      # place the row
tv/app/src/main/res/values/strings.xml  # in_this_concert, members, and_n_more
tv/app/build.gradle.kts      # 0.16.0, versionCode 72
specs/002-google-tv-app/contracts/tv-api.md, specs/003-tv-nas-playback/contracts/nas-snapshot.md  # link contracts/members.md
CLAUDE.md                    # list spec 017
```

**Structure Decision**: the existing single Next.js app plus the `tv/` client. New code goes in
`src/lib/members/` (pure lib, relative `.ts` imports), one new UI component, and one new TV composable.

## Order of work

1. Schema, `portrait` role, getArtwork fallback, repair keys, backup tables (with tests).
2. Lineup rule (tests first), providers + parsing (fixture tests), `fetchMembers`, wired into the online job
   with the backfill.
3. Web: `MembersRow` on concert, band and published pages (`frontend-rules` + `modern-web-guidance` first).
4. TV API + NAS snapshot field, then the Kotlin row; 0.16.0 on the device with screenshots, Mac on and off.
5. Contracts, CLAUDE.md, quickstart run.

## Complexity Tracking

None: no constitution violations.

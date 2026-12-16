# Implementation Plan: Watch history, stats and smarter TV search

**Branch**: `main` (owner works on main) | **Date**: 2026-12-09 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/007-watch-history-search/spec.md`

## Summary

The TV records one **viewing** per playback (time actually played, songs reached, finished or not) in a
local `sessions.json`. Viewings reach the Mac the way viewing data already does: as a new `session` change
kind in the per-TV viewing file on the NAS (spec 003, format stays 1, older Macs skip it), or with a new
`POST /sessions` call when paired (spec 002). The Mac stores them, never merged away, in `watch_session` +
`watch_session_song`, and Settings → Stats gets a Watching section and a yearly summary.

On the TV, a **catalog index** (concerts with dates, places and songs) is built from the NAS snapshot, or
from a new `GET /index` when paired, and drives everything that must work with the Mac off: typo-tolerant
suggestions (artists, songs, places, years), song search that starts playback at the song, Song versions
(a playlist of clipped media items), "On this day" and "Recently watched". Paused concerts are published to
Google TV's **Watch Next** row through the TV provider with a deep link back into playback. A short press of
Left/Right on a clean picture jumps 10 s (was: a song; see research R8); holding still scrubs. Song names are matched through one
**song key** normalisation shared by the Mac (TypeScript) and the TV (Kotlin) via common test vectors.

## Technical Context

**Language/Version**: TypeScript 5.9 (strict) on Node ≥ 22.18 (Mac); Kotlin 2.4 (TV app in `tv/`)

**Primary Dependencies**: Mac: existing Next.js app, built-in SQLite, existing chart components; **no new
npm dependencies**. TV: existing Media3 1.9, Compose for TV, kotlinx.serialization, DataStore; **new**:
`androidx.tvprovider:tvprovider` (Watch Next) and JUnit 4 for JVM unit tests (test only)

**Storage**: Mac: two new tables (`watch_session`, `watch_session_song`), exported in backups, wiped on
publish. NAS: `session` changes inside `viewing/<deviceId>.json`; snapshot gains `playCount`/`lastPlayedAt`
per concert. TV: `files/sessions.json` (own viewings, delivered flag), one DataStore flag (Watch Next on/off)

**Testing**: `node --test` for `src/lib/history/**` (song key, merge of sessions, stats queries, week/month
buckets) and the extended `src/lib/tvsync/merge.ts`; JVM unit tests on the TV for `SongKey`, `SearchIndex`
matching/ranking, `SessionTracker`; both song-key suites read `tests/fixtures/song-keys.json`; manual
quickstart on the real TV and NAS

**Target Platform**: macOS (Mac app); Chromecast with Google TV, 2 GB (minSdk 28, targetSdk 37)

**Project Type**: existing web app + TV client (same repository)

**Performance Goals**: suggestions ≤ 0.5 s after a keypress with 3,000 concerts on the Chromecast (SC-003;
target < 50 ms matching); Stats with 5,000 viewings < 1 s (SC-008); resume from Watch Next ≤ 2 s (SC-006)

**Constraints**: viewing data stays on the home network (FR-024, Principle I); TV heap: the index must stay
small (target < 8 MB for 3,000 concerts); no new network calls from the Mac; voice only via the system
recogniser on a button press

**Scale/Scope**: ~3,000 concerts, ~45,000 songs, a few thousand viewings a year; 1–2 TVs

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check | Result |
|---|---|---|
| I. Private by default | History is owner viewing data, kept on the Mac/TV/NAS only, exported in backups, wiped from the published copy. Watch Next entries go only to the TV's own launcher (title, artist, poster, position). Voice goes to the system recogniser only on a button press; no catalog data is sent. | **Pass with amendment**: Principle I lists viewing data as "watch list, playback progress, watched marks"; add "watch history", and allow the TV's own home-screen row and the system recogniser (research R10). MINOR bump 3.5.0 → 3.6.0. |
| II. Offline-first | Search, suggestions, rows and history recording all work from the TV's local copy with the Mac and internet off; voice degrades to typing. | Pass |
| III. Simplicity | One normaliser per platform with shared vectors; clipping uses Media3's built-in `ClippingConfiguration`; no search library, no new server process. | Pass |
| IV. Media never modified | Read-only playback; nothing written next to media. | Pass |
| V. Finding is the core | Search suggestions and song search directly serve it. | Pass |
| Tech constraints | No CDN, no new npm deps, SQLite schema via `schema.ts`, `src/lib/**` pure with relative imports. | Pass |

Post-design re-check (after Phase 1): unchanged, all pass with the amendment listed in research R10.

## Project Structure

### Documentation (this feature)

```text
specs/007-watch-history-search/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── viewing-sessions.md   # session change kind (NAS), POST /sessions, GET /index, snapshot fields
│   ├── song-key.md           # song name normalisation, shared test vectors
│   └── tv-links.md           # deep link + Watch Next entry
└── tasks.md                  # /speckit-tasks
```

### Source Code (repository root)

```text
src/lib/history/
├── song-key.ts               # normalise song names, isSong()
├── sessions.ts               # validate + store sessions (shared by NAS merge and POST /sessions)
└── stats.ts                  # Watching queries: weeks, months, tops, unfinished, share seen, year summary
src/lib/db/schema.ts          # + watch_session, watch_session_song
src/lib/tvsync/merge.ts       # + "session" kind
src/lib/tvsync/snapshot.ts    # + playCount, lastPlayedAt per concert
src/lib/backup/format.ts      # + tables (optional)
src/lib/publish/sanitize.ts   # + wipe
src/lib/tv/index.ts           # GET /index payload (paired TVs)
src/app/api/tv/v1/sessions/route.ts
src/app/api/tv/v1/index/route.ts
src/app/settings/stats/page.tsx              # + Watching section
src/app/settings/stats/year/[year]/page.tsx  # year summary
src/actions/history.ts                       # clear history
src/components/WatchingStats/                # section UI (existing BarList/ColumnChart/StatTile inside)
messages/en.json                             # Stats.watching.*, Year.*
tests/unit/history/*.test.ts
tests/fixtures/song-keys.json

tv/app/src/main/kotlin/app/concertvault/tv/
├── data/history/SessionTracker.kt   # counts played time + songs reached from player ticks
├── data/history/SessionStore.kt     # files/sessions.json, delivery state
├── data/search/SongKey.kt           # same rules as song-key.ts
├── data/search/CatalogIndex.kt      # concerts, places, years, songs (from snapshot or GET /index)
├── data/search/SearchIndex.kt       # suggestions: prefix + fuzzy, ranking
├── data/watchnext/WatchNext.kt      # TV provider rows; ArtProvider.kt serves posters to the launcher
├── data/nas/ViewingLog.kt           # + session changes
├── data/Api.kt, data/CatalogSource.kt, data/nas/NasSource.kt  # + sessions, index
├── ui/SearchScreen.kt               # suggestions, voice button, song results
├── ui/SongVersionsScreen.kt
├── ui/HomeScreen.kt / Rail rows     # Recently watched, On this day; artist Most played
├── player/PlayerScreen.kt           # tracker hookup, tap = song jump
├── player/VersionsPlayer.kt         # clipped playlist
├── MainActivity.kt                  # deep link concertvault://play/<id>
└── AndroidManifest.xml              # <queries> RECOGNIZE_SPEECH, intent filter, ArtProvider
tv/app/src/test/kotlin/...           # SongKeyTest, SearchIndexTest, SessionTrackerTest
```

**Structure Decision**: existing two-part repository (Next.js app at the root, Kotlin TV app in `tv/`).
Pure logic lives in `src/lib/history/` (Node tests) and `tv/.../data/` (JVM tests); UI on top.

## Complexity Tracking

No violations needing justification. The constitution amendment (research R10) is a clarification of
existing viewing-data rules, recorded before implementation.

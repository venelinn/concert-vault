# Implementation Plan: TV plays from the NAS without the Mac

**Branch**: `003-tv-nas-playback` | **Date**: 2026-12-01 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/003-tv-nas-playback/spec.md`

## Summary

The Mac keeps organizing the catalog. While "Publish to NAS" is on, an in-process loop writes a
read-only snapshot (catalog JSON in the TV API's shapes, artwork, song previews, NAS locations of
media) into a sync folder on the NAS share it already mounts, and merges per-TV viewing files back
into the catalog. The TV app syncs that snapshot over SMB, browses it locally and plays media straight from
the owner's file shares (the NAS, and the Mac's shared drive), so the Mac can be off. A `CatalogSource` switch keeps
the spec 002 Mac route as a fallback, chosen in a new Connection section of TV Settings. Phase 0
proved streaming on the real NAS and TV first (Phase 0a WebDAV, then 0b SMB, which replaced it).

## Technical Context

**Language/Version**: TypeScript 5.9 (strict) on Node ≥ 22.18 (Mac); Kotlin (as in `tv/`) for the TV app

**Primary Dependencies**: Mac: existing Next.js app, built-in SQLite, system ffmpeg; **no new npm
dependencies**. TV: existing Media3, kotlinx.serialization, Coil 3, DataStore, plus **smbj** (SMB2/3
client, research N1)

**Storage**: Mac: existing SQLite plus two small tables (`viewing_removal`, `nas_device`) and two setting keys. NAS:
sync folder of JSON and image files (copies only, never the live database; constitution Storage).
TV: snapshot files in app-private storage; connection settings in DataStore

**Testing**: `node --test` for `src/lib/tvsync/**` (snapshot build, forbidden-content scan, NAS path
mapping, atomic publish order, merge rules incl. removals and watermarks); manual quickstart on the
real NAS and TV; Gradle lint for the TV app

**Target Platform**: macOS (publisher; File Sharing for drives on the Mac); Synology DS118, DSM 7 (SMB);
Chromecast with Google TV (minSdk 28)

**Project Type**: existing web app + TV client (same repository)

**Performance Goals**: play start ≤ 5 s and seek ≤ 3 s from the NAS (SC-002); Home ≤ 3 s from the local
copy (SC-004); small re-sync ≤ 30 s (SC-005); Mac publish tick invisible (< 1 s CPU per minute)

**Constraints**: home network only; nothing to third parties; media read-only (NAS user has read-only
access to media shares); snapshot free of Mac paths, keys and tokens; TV never edits the catalog

**Scale/Scope**: ~410 concerts / 666 files (design for 10,000); 1–3 TVs; ~1–2 MB catalog JSON plus
artwork (~tens of MB at card sizes) and previews

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.* Constitution **3.2.0**.

| Principle | Pre-research | Post-design |
|---|---|---|
| **I. Private by Default** | PASS: uses the 3.2.0 home-NAS exception (read-only snapshot on the owner's NAS, TV reads media from the NAS, writes only viewing data as per-device files, home network only) | PASS: snapshot built from spec 002 shapes (already free of source names and notes) plus NAS-relative locations; an automated scan rejects Mac paths, `/Volumes`, keys, tokens (SC-007); NAS password only in the TV's private storage |
| **II. Offline-First** | PASS: needs only the home network and the NAS | PASS: TV browses from its local copy even with the NAS down |
| **III. Simplicity / YAGNI** | PASS with one tracked item (publish loop) | PASS: no new npm or Android libraries; no daemon, no SMB library, no WorkManager; one interface on the TV |
| **IV. Media Never Modified** | PASS: publishing writes only in the sync folder | PASS: TV NAS user read-only on media shares; FR-007 unit-tested (writes confined to the sync folder) |
| **V. Finding Is Core** | PASS: Mac search unchanged | PASS: TV search/filter in memory over ≤ 10k items |
| Tech constraints | PASS: live DB stays on the Mac; NAS holds copies only; TV may run with the Mac off | PASS |

## Project Structure

### Documentation (this feature)

```text
specs/003-tv-nas-playback/
├── plan.md              # This file
├── research.md          # N1–N10
├── data-model.md        # Mac table/settings, snapshot entities, TV-side state
├── quickstart.md        # NAS setup + end-to-end validation
├── contracts/
│   └── nas-snapshot.md  # Sync folder layout, manifest, catalog JSON, viewing file
└── tasks.md             # /speckit-tasks (not created here)
```

### Source Code (repository root)

```text
instrumentation.ts                 # starts the publish loop (Node runtime only)
src/lib/tvsync/
├── nas-paths.ts                   # mount table → NAS location (N2)
├── snapshot.ts                    # builds catalog JSON + file list from the DB (N3)
├── publish.ts                     # writes files, then manifest last; prunes old files (FR-006/007)
├── merge.ts                       # reads viewing/*.json, applies newest-wins with removals (N6)
├── loop.ts                        # 60 s tick, status, "Update TV copy" (N5)
└── scan.ts                        # forbidden-content check used by tests and before publish (SC-007)
src/lib/db/
├── watchlist.ts, progress.ts      # record removals in viewing_removal
└── schema.ts                      # + viewing_removal, nas_device
src/app/settings/tv/               # + NAS group (N9)
src/actions/tvsync.ts              # save settings, "Update TV copy"
tests/unit/tvsync-*.test.ts

tv/app/src/main/kotlin/app/concertvault/tv/
├── data/CatalogSource.kt          # interface (N7)
├── data/MacSource.kt              # wraps existing Api
├── data/smb/                      # smbj: SmbShares (sessions), SmbDataSource (player), file reads/writes
├── data/nas/SnapshotStore.kt      # local copy, staging + switch (N4)
├── data/nas/NasSource.kt          # browse/search/home from the snapshot; viewing changes (N6)
├── data/nas/ViewingLog.kt         # local change list + upload
├── ui/ConnectionSettings.kt       # Connection section (N8, FR-015/016)
└── player/PlayerScreen.kt         # media URL + auth header from the source
```

**Structure Decision**: the existing single Next.js app gets one new `src/lib/tvsync` module and a
settings group; the TV app gets a data-source seam and a `data/nas` package. No new projects.

## Phases

- **Phase 0 (done)**: 0a enabled WebDAV on the DS118, created the TV user, and played
  the heaviest files (Blu-ray M2TS, TrueHD, DTS) from `http://10.0.1.12:5005/disk/…` with a throwaway
  NAS URL in the existing player: confirm range seeking, Basic auth, `PUT`/`MOVE` in a test folder and
  sustained bitrate. Record results in `phase0-results.md`. If it fails, switch to N1b before Phase 1.
- **Phase 1**: Mac publisher (snapshot, publish, NAS paths, scan, loop, settings) with unit tests.
- **Phase 2**: TV NAS source, sync, playback from the NAS, Connection settings.
- **Phase 3**: viewing data round trip (TV log, Mac merge with removals and watermarks).
- **Phase 4**: polish (status texts, edge cases from the spec, docs: README, quickstart, CLAUDE.md).

## Complexity Tracking

| Item | Why needed | Simpler alternative rejected because |
|------|------------|-------------------------------------|
| smbj (TV) | The TV reads shares on the NAS and the Mac over SMB (owner decision; research N1) | WebDAV: only the NAS serves it; streaming Mac-only concerts through the Mac app adds a second route |
| In-process publish loop (`instrumentation.ts`, 60 s) | FR-002: the TV copy must follow every catalog change without the owner doing anything | Hooks in every edit path: many call sites, easy to miss one; a separate daemon breaks "one process" |
| `viewing_removal` table | "Newest wins" (spec US3) needs the time of a removal, but removals delete rows today | Ignoring removal times: a stale TV change could re-add a removed My list entry |

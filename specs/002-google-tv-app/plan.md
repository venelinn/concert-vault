# Implementation Plan: Google TV App and Watch List

**Branch**: `002-google-tv-app` | **Date**: 2026-11-30 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/002-google-tv-app/spec.md`

## Summary

Add a watch list and playback progress to the local catalog (web UI included, working in production
mode), expose a small versioned TV API from the existing Next.js process to paired devices on the
home network, and build a native Google TV app that browses, searches, keeps My list and plays files
unchanged. A one-process custom server keeps the web UI local-only while `/api/tv/v1` is reachable
on the LAN (research T1). The player is Media3 with the FFmpeg audio decoder, because the primary
device (Chromecast with Google TV) likely cannot pass DTS/TrueHD through (research T5). Phase 0
proves playback on the real TV and receiver before any TV UI is built.

## Technical Context

**Language/Version**: TypeScript 5.9 (strict) on Node ≥ 22.18 (Mac side); Kotlin (current stable at
scaffold) for the TV app

**Primary Dependencies**: Mac — Next.js 16.4, next-intl, built-in SQLite (existing; no new npm
dependencies). TV — Jetpack Compose + `androidx.tv:tv-material` 1.1.0, Navigation Compose,
Media3 (exoplayer, ui, datasource-okhttp) pinned to the version of
`org.jellyfin.media3:media3-ffmpeg-decoder` (seen `1.9.0+1`), OkHttp, kotlinx.serialization,
Coil 3, DataStore Preferences

**Storage**: existing local SQLite store (3 new tables, one setting key); TV keeps only address,
token and audio preference in DataStore — no catalog copy (constitution, Clients)

**Testing**: `node --test` for `src/lib/**` (auth, range, playlist, sanitizing, watch list, progress,
backup round-trip, Postgres parity, publish exclusion); manual quickstart on the real TV; Gradle
`lint` for the TV app (TV unit tests optional)

**Target Platform**: macOS (server, `caffeinate` for keep-awake); Google TV / Android TV, minSdk 28,
primary device Chromecast with Google TV + AV receiver

**Project Type**: web app (existing) + TV client in the same repository

**Performance Goals**: playback start ≤ 5 s, seek ≤ 3 s, TV home ≤ 3 s (SC-003, SC-004); catalog/search
stay < 200 ms on the Mac (constitution V)

**Constraints**: no transcoding (FR-011); web UI and server actions never reachable from the LAN;
nothing to third parties; files opened read-only; offline (LAN only, no internet)

**Scale/Scope**: 1 owner, 1–3 TVs, ~410 concerts / 666 files (design for 10,000 concerts); ~10 API
endpoints; 5 TV screens (Connect, Home, Concert, Search, Player) + a small TV settings screen

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.* Constitution **3.1.0**.

| Principle | Pre-research | Post-design |
|---|---|---|
| **I. Private by Default** | PASS — uses the 3.1.0 paired-devices exception: off by default, one-time code, revocable, read-only except viewing data, no paths/source names, LAN only, nothing to third parties | PASS — T1 blocks everything but `/api/tv/v1` from the LAN; T2 hashed tokens; contract lists forbidden fields and a unit test enforces it |
| **II. Offline-First** | PASS — LAN only, no internet; web core features unchanged | PASS — TV app needs only the Mac |
| **III. Simplicity / YAGNI** | PASS with tracked items — TV client is the constitution's named justified second codebase; custom server justified below | PASS — no new npm deps; TV deps limited to mainstream AndroidX + 3 libraries; no mDNS, no transcoding, no MPLS parsing |
| **IV. Media Never Modified** | PASS — media streamed read-only; nothing written next to media | PASS — viewing data in the store and in the export; `paired_device` excluded by design (secret) |
| **V. Finding Is Core** | PASS — `list=1` reflected in URL; TV search uses the same `catalogQuery` | PASS — My list filter adds one indexed join |
| Tech constraints | PASS — Runtime: listens on LAN only when access is on; Clients: `tv/`, signing key outside repo | PASS |
| Workflow | PASS — tsc + lint gates; data-touching code (schema, backup) gets tests | PASS |

## Project Structure

### Documentation (this feature)

```text
specs/002-google-tv-app/
├── spec.md
├── plan.md              # this file
├── research.md          # T1–T15
├── data-model.md
├── quickstart.md
├── contracts/
│   └── tv-api.md
├── checklists/requirements.md
├── phase0-results.md    # written during Phase 0 on the real TV
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
server.ts                         # NEW custom server: Next handler + LAN gate (T1); `pnpm start`, `pnpm dev:tv`
src/
├── app/
│   ├── api/tv/v1/
│   │   ├── info/route.ts
│   │   ├── pair/route.ts
│   │   ├── home/route.ts
│   │   ├── catalog/route.ts
│   │   ├── concerts/[id]/route.ts
│   │   ├── watchlist/[concertId]/route.ts
│   │   ├── progress/[concertId]/route.ts
│   │   ├── progress/[concertId]/watched/route.ts
│   │   ├── media/[fileId]/route.ts
│   │   ├── art/[id]/[size]/route.ts
│   │   └── dev/samples/route.ts          # Phase 0 only, removed with pairing
│   └── settings/tv/page.tsx              # NEW: access toggle, addresses, pairing code, devices
├── actions/
│   ├── watchlist.ts                      # no EDITING_ENABLED gate (T12)
│   ├── progress.ts
│   └── tv.ts                             # toggle access, new code, remove device
├── components/
│   ├── MyListButton/                     # concert page + poster card
│   └── (SettingsNav gains "TV")
├── lib/
│   ├── db/schema.ts                      # + watchlist_entry, playback_progress, paired_device, tv_access
│   ├── db/watchlist.ts                   # NEW
│   ├── db/progress.ts                    # NEW (90% rule, Continue watching)
│   ├── db/queries.ts                     # catalogQuery: list filter
│   ├── search/url-state.ts               # + list
│   ├── shelves/home.ts                   # + Continue watching, My list
│   ├── backup/format.ts, import.ts       # + 2 tables, optional on import
│   ├── artwork/serve.ts                  # NEW: shared by /art and /api/tv/v1/art
│   └── tv/
│       ├── access.ts                     # LAN gate decision (pure), loopback detection
│       ├── auth.ts                       # pairing code, token issue/verify, last_seen
│       ├── range.ts                      # Range parsing, content types
│       ├── playlist.ts                   # T4
│       ├── present.ts                    # DB rows → API types; strips paths/sources (FR-010)
│       ├── keep-awake.ts                 # T10
│       └── addresses.ts                  # LAN IPv4s for Settings → TV
db/postgres/schema.sql                    # + 3 tables, setting check
messages/en.json                          # My list, Continue watching, Settings → TV copy
tests/unit/
├── tv-auth.test.ts  tv-range.test.ts  tv-playlist.test.ts  tv-present.test.ts  tv-access.test.ts
├── watchlist.test.ts  progress.test.ts
└── backup.test.ts / publish.test.ts / portability.test.ts   # extended

tv/                                       # Gradle project (Android Studio opens this folder)
├── settings.gradle.kts  build.gradle.kts  gradle/libs.versions.toml  gradlew
└── app/
    ├── build.gradle.kts                  # signing from local.properties → ~/.android/concert-vault.jks
    └── src/main/
        ├── AndroidManifest.xml           # leanback launcher, banner, cleartext to LAN only
        ├── res/values/strings.xml        # all TV copy (FR-019); res/xml/network_security_config.xml
        └── kotlin/app/concertvault/tv/
            ├── MainActivity.kt  App.kt (navigation)
            ├── data/   Api.kt  Models.kt  Settings.kt (DataStore)
            ├── player/ PlayerFactory.kt (FFmpeg renderer, audio mode)  PlayerScreen.kt  ProgressReporter.kt
            └── ui/     ConnectScreen.kt  HomeScreen.kt  ConcertScreen.kt  SearchScreen.kt  SettingsScreen.kt  theme/
```

**Structure Decision**: one repository. Mac-side logic in `src/lib/tv` and `src/lib/db` as plain
modules (relative `.ts` imports, no Next.js imports) so `node --test` covers them; route handlers are
thin. The TV app is a single-module Gradle project under `tv/`. `.gitignore` adds `tv/.gradle/`,
`tv/**/build/`, `tv/local.properties`, `*.jks`, `*.keystore`; ESLint ignores and tsconfig excludes add
`tv/**`. `package.json` adds `dev:tv` and `tv:install` (`cd tv && ./gradlew installRelease`).

**Delivery order** (each phase independently checkable via quickstart.md):

0. **Playback test** — `server.ts` + LAN gate, media + dev samples routes, keep-awake; `tv/` scaffold
   with Connect (address + dev token), sample list, player with FFmpeg + audio setting. Record
   `phase0-results.md`. Gate: SC-002 or revisit T5–T7.
1. **Watch list (web)** — schema, db module, actions, MyListButton, shelf, `list` filter, backup, tests.
2. **TV API + pairing** — remaining routes, auth, Settings → TV, remove dev token path, tests.
3. **TV app** — Home, Concert, Search, My list, error states.
4. **Resume & watched** — progress table/routes, reporter on TV, Continue watching on both, tests.

## Complexity Tracking

| Item | Why Needed | Simpler Alternative Rejected Because |
|---|---|---|
| Second codebase (`tv/`, Kotlin) | Playing the library on a TV with DTS/TrueHD needs a native player with the FFmpeg decoder; named as justified in constitution 3.1.0 (III) | Web app in a TV browser/WebView can't decode DTS/TrueHD; Expo's video player can't easily bundle the FFmpeg decoder |
| Custom server (`server.ts`) replacing `next start` | Only the TCP peer address can safely tell LAN from local, and the web UI + server actions must never be reachable from the LAN (I) | `next start -H 0.0.0.0` exposes everything; `proxy.ts` can't see the peer address and `Host` is spoofable; a second server/port duplicates auth |
| `caffeinate` child process during streams | FR-012: the Mac must not idle-sleep mid-concert | Asking the owner to change Energy settings is fragile and affects the whole Mac |
| FFmpeg decoder AAR (GPL-3.0, prebuilt by Jellyfin) | 138 DTS/TrueHD files; the primary device likely can't pass them through (T5) | Building `decoder_ffmpeg` from source needs the NDK and an FFmpeg build to maintain |

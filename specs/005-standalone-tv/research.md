# Research: Standalone TV app (spec 005)

Decisions S1–S12. Facts about today's code come from a read of `src/lib/scan/**`, `src/lib/parse/**`,
`src/lib/online/**` and `tv/app/src/main/kotlin/app/concertvault/tv/data/**` on 2026-12-30, and from
the emulator spike the same day (Samba in Docker → Google TV emulator: login, share list and folder
browsing work).

## S1. Local database on the TV

- **Decision**: one SQLite database in the app's private storage (`library.db`), opened with the
  framework's `android.database.sqlite` (`SQLiteOpenHelper`), no ORM. It holds the index only: library
  folders, scan state, concerts, files, sidecar values, lookup results and user fixes
  ([data-model.md](./data-model.md)). A new `LibrarySource : CatalogSource` reads it into the same
  in-memory models the UI already uses (`ConcertNas`-shaped rows → `ConcertSummary`/`ConcertDetail`),
  so Home, Concerts, filters and `SearchIndex` work unchanged.
- **Viewing data stays where it is**: `ViewingLog` (`nas-viewing.json`), `SessionStore`
  (`sessions.json`) and playlists in the log keep their files and formats, so they write to the
  Concertio folder exactly as they write to a catalog folder today (S3).
- **Rationale**: the index changes folder by folder during scans (insert/update/delete a few rows),
  must survive power loss mid-scan (transactions; spec edge case), and must scale to 10,000 concerts on
  2 GB (no whole-file rewrites per folder). Framework SQLite is a platform built-in (constitution III:
  prefer built-ins), adds no dependency and no annotation processor. ~8 tables don't need an ORM.
- **Alternatives**: *Room* — compile-time-checked queries and migration helpers, but adds KSP and two
  libraries for a handful of tables; rejected under III, reconsider if queries grow. *Write the index as
  a `catalog-*.json` and reuse `SnapshotStore`* — least new code, but every folder change rewrites a
  multi-MB file and there's no transactional scan state; rejected. *DataStore* — not for tabular data.

## S2. Keeping the TV's scanner rules in step with the Mac's

- **Decision**: port the rules to Kotlin (`tv/.../data/library/scan/`) as pure functions mirroring the
  TS modules one to one: `media-types` (extension sets, `DISC_FOLDER_RE`, `IGNORED_FOLDER_RE`),
  `recognize` (rules 1, 2, 3, 3a; not 2b episodes, see below), `parse/name` (`parseName`,
  `stripDiscMarker`, `discNumber`), `namesFrom` context rules (from `runner.ts:186-229`), `nfo`,
  `details.resolveDetails` (NFO > name > tags), `setlist` (`.chapters.txt`, generic-chapter regex), and
  `various.parsePerformers`. Both sides are checked against **one shared golden fixture**,
  `tests/fixtures/scan-golden/` ([contracts/scan-golden.md](./contracts/scan-golden.md)): a JSON list of
  folder trees (paths plus small sidecar contents) and the concerts each must produce. A Node test runs
  it through the Mac's `recognize` + `namesFrom` + `resolveDetails`; a JVM unit test runs it through the
  Kotlin port, reading the same file the way `SongKeyTest.kt` reads `tests/fixtures/song-keys.json`.
- **Rule for changes**: a scanner change on either side adds or edits a golden case first; both test
  suites must pass. `namesFrom` gets its first direct tests this way.
- **Gaps found**: the spec's "samples skipped" rule exists on neither side today. It is added to both
  with a golden case. It is name-only (durations aren't known without probing): a file or folder whose
  name without extension is `sample` or ends in `-sample`/`.sample`/`_sample`/` sample`,
  case-insensitive. TV-show episode rules (2b) and
  home-video mode stay Mac-only (out of the spec's scope; a TV treats them as ordinary concerts).
- **Rationale**: a port keeps the TV fast and offline; the shared fixture is the only thing that stops
  silent drift, and the repo already uses the pattern once.
- **Alternatives**: *rules as data (JSON regex tables) read by both* — regex dialects differ (JS vs
  Java: named groups, `\p{}`), and most logic is code, not tables; rejected. *Run the TS scanner on the
  TV (JS engine)* — heavy, new runtime; rejected. *Generate Kotlin from TS* — no maintained tool.

## S3. The Concertio folder and concert ids

- **Decision**: the Concertio folder is a spec 003 catalog folder without a Mac
  ([contracts/concertio-folder.md](./contracts/concertio-folder.md)): `viewing/<deviceId>.json` per TV
  and `tv-settings.json` (spec 007, gaining the library folders and the lookups switch), and **no
  `manifest.json`** until a Manager publishes there. A TV writes nothing else there: user fixes travel as
  a new viewing change kind `fix` in its own viewing file (S9), so no file is shared for writing between
  TVs and the constitution's list of TV-written files is unchanged.
- **One setting**: the Concertio folder *is* the existing sync-folder setting (`syncShare`); there is no
  second key. Today a folder without `manifest.json` gives `NasCheck.NoCatalog` and an error; with
  library folders configured, `NoCatalog` becomes the normal standalone state (browse `LibrarySource`,
  keep writing viewing files there) instead of an error.
- **Ids**: a scanned concert's id is `lib-` + the first 16 hex of SHA-256 of its location key: the
  concert's folder (or lone file) as `<share>/<path>` in NFC, lower-cased. Shares are server-independent
  (spec 003 N2), so two TVs on the same shares compute the same ids, and a reset TV restoring
  `viewing/*.json` finds its concerts again. A rename or move changes the id; FR-010's "recognisably
  the same" check (same video file names and sizes under the new path) carries viewing data to the new
  id by writing re-keyed changes.
- **Standalone restore and sharing**: with no Mac merging, each TV reads **all** `viewing/*.json` in the
  folder and applies them newest-wins (the same rules as the Mac's merge in `nas-snapshot.md`), then keeps
  writing only its own file. Two TVs therefore converge on each sync; the spec doesn't promise live
  sharing, but this costs nothing extra.
- **Upgrade to a Manager (FR-019a)**: when a `manifest.json` appears, the TV loads the catalog, maps
  each `lib-` id to the catalog concert whose `playlist[].location` set contains the scanned concert's
  files (first match by location, then by folder), rewrites its unmerged and restored changes with the
  catalog ids into its viewing file, and only then switches to `NasSource`. The Mac merges them as it
  merges any TV today (unknown ids are skipped, so un-mapped `lib-` changes are harmless). Other TVs'
  `lib-` files are re-keyed by each TV for itself. Checked in `src/lib/tvsync/publish.ts`: publishing
  into a folder that already has files works, and its clean-up deletes only old `catalog-*.json` and
  files in `art/`/`thumbs/` (`SUBDIRS`), never `viewing/`, `tv-settings.json` or anything else, so the
  Manager needs no change for the basic path.
- **Rationale**: reuses the exact files, writer and merge rules the TV already has; FR-005a asks for
  the same layout.
- **Alternatives**: *random ids* (as the Mac) — a reset TV couldn't match restored data; rejected.
  *Manager maps `lib-` ids itself* — puts TV logic on the Mac; kept as a fallback only.

## S4. `host:port` for SMB

- **Decision**: one parser for the address field (`SmbAddress.parse`: `host`, `host:port`, `[v6]:port`),
  kept as typed in `SmbServer.host` (so saved servers and every host-keyed map stay valid). The three
  `client.connect` calls in `SmbShares` (used by playback, sync and the picker) parse it and connect with
  `client.connect(host, port)`; `smb://host:port/…` URIs keep the port in the host key.
  `SmbDiscovery` still probes 445 only. Old saved servers have no port and mean 445.
- **Also from the spike**: `listShares` failures get logged like `test` failures, and the server form's
  default focus after the last field is Test, not Save.
- **Alternatives**: a separate Port field — more typing on a remote for a rare need; rejected.

## S5. Background scanning and lookups on a 2 GB Chromecast

- **Decision**: an in-process `LibraryScanner` on a single coroutine scope, like the existing 15-minute
  sync loop (no WorkManager, no service). Runs at app start if the last scan is older than 4 hours,
  on "Scan now", and after a library folder is added. It works folder by folder with at most 2 SMB
  requests in flight, writes each folder's result in one transaction, and publishes progress
  (`Scanning… 120 of ~500`) to Home. While the player is active it pauses between folders (the
  player's state flow gates it). Lookups (S6) run after the scan in the same scope, one request at a
  time per service with the Mac's pacing.
- **Change detection (FR-010, SC-003)**: per folder, the scan state keeps a fingerprint of its listing
  (names, sizes, modified times of direct children). A rescan lists each known folder once; equal
  fingerprint → skip its subtree's parsing. SMB servers don't update a parent's modified time reliably
  for deep changes, so a listing per folder is still needed; 500 concerts ≈ 1,500 listings, well under a
  minute on a home NAS.
- **Media reads**: the scan reads directory listings and sidecars (`.nfo`, `.chapters.txt`, images) only;
  it never opens videos. Resolution comes from the `.nfo` `<streamdetails>` or name tokens (`2160p`,
  `1080p`, `720p` → 4K / Full HD / HD; a `BDMV` folder → Full HD; `VIDEO_TS` or `DVD` → SD) (FR-008
  allows leaving it out).
- **Embedded chapters** (setlists inside MKV/MP4, US2 scenario 4): read in a later low-priority pass by a
  small chapter reader that fetches only the needed bytes over SMB (Matroska `Chapters` via `SeekHead`;
  MP4 `moov/udta/chpl` or a QuickTime chapter track). Until then a concert shows its `.chapters.txt`
  setlist or none. Built in its own phase so the core scan ships first: **the P1 release covers
  US2 scenario 4 for `.chapters.txt` setlists only**; setlists inside videos arrive with the chapter
  pass (plan phase 7).
- **Artwork**: local `poster.jpg`/`fanart.jpg`/`clearlogo.png` are copied once over SMB into
  `files/library-art/` resized to card and backdrop sizes (WebP), keyed by path + size + mtime; Coil loads
  them from disk. Concerts with no poster get a generated poster drawn in Compose (no file).
- **Alternatives**: *WorkManager* — would scan with the app closed, but the TV app is only useful open,
  and it adds a library and a second lifecycle; rejected (spec 003 made the same call). *Probe every
  video for resolution/chapters* — too slow over SMB on first scan; deferred to the chapter pass.

## S6. Online lookup services (no key needed)

- **Decision** (same services and queries as the Mac, `src/lib/online/**`):
  - Band: MusicBrainz artist search → MBID; TheAudioDB (`artist-mb.php`, free key `123` built in, as on
    the Mac) for photo, background, logo and bio; Wikipedia REST `page/summary` as bio fallback.
  - Concert poster: MusicBrainz release-group search (`artist` + `title`, score ≥ 85) → Cover Art Archive
    `front-1200`.
  - Optional keys typed on the TV: TMDb (film-style concerts, as the Mac's `fetchConcertCover`) and
    fanart.tv (HD backgrounds). Stored in the TV's private settings, never in `tv-settings.json` or the
    Concertio folder (constitution "TV online lookups").
  - Wikimedia hosts get a User-Agent with the repository URL (they answer 429 otherwise, as on the Mac);
    other hosts a generic one. Pacing per host as on the Mac (MusicBrainz ≈ 1.1 s).
  - Band members and Wikidata portraits: ~~not on a standalone TV (Q2: Manager-only)~~ added 2026-12-31 at the
    owner's request, the Mac's method (MusicBrainz relations + Wikidata P18 + Commons), during lookups.
- **Matching**: port `online/match.ts` scoring with its golden cases where it exists; otherwise accept
  only MusicBrainz score ≥ 85 and exact normalized artist.
- **One way out**: every internet request goes through `LibraryHttp`, which refuses when lookups are
  off. Online images are downloaded by `LibraryHttp` into `files/library-art/`; Coil is only ever given
  local file paths (or `smb://` art through the existing fetcher), never an `http(s)` URL, because its
  okhttp network module would fetch any URL it is handed. A unit test asserts `LibraryHttp` refuses with
  lookups off, and a lint-style test greps `data/library/` and `ui/` for other HTTP clients (SC-006).
- **Rationale**: same results as the Mac, nothing new to vet for privacy.

- **Follow-up (2026-12-31, owner report "no posters even with a TMDb key")**: Jellyfin "works without
  keys" only because it ships its own project keys (TMDb, TheAudioDB, fanart.tv in its source); it stores
  images in its own metadata folder and the paths in its database, as `library_art` does here, and asks again
  for missing metadata on later scans. Without an app key of our own (an owner decision: it would be
  published in every APK), the TV now: looks up bands first (TheAudioDB is reliable, one band covers all its
  concerts); adds Wikipedia search lead images as a keyless poster source; leaves a failing service out for
  the rest of a run instead of stopping; asks again for "nothing found" after 14 days and at once when a key
  changes; accepts TMDb v4 tokens. MusicBrainz answered 503 to most requests from a home IP during testing,
  so it is no longer the only keyless poster source.

## S7. Merging a Manager catalog with scanned folders (FR-019)

- **Decision**: when both exist, the catalog's concerts come first; a scanned concert is hidden if any
  of its files' locations appears in a catalog concert's `playlist[]` or `extras[]`. Scanned concerts
  outside the catalog's shares stay visible with their own details.

## S8. First run and navigation

- **Decision**: a new `Screen.Welcome` when nothing is configured (no servers, no catalog folder, not
  paired): "Add a file server" (primary), then "Use a Concertio Manager catalog" and "Pair with a Mac".
  After the first library folder is added, Home opens with the scanning status. `App.kt`'s start
  decision gains a third branch: library folders configured → `LibrarySource`.

## S9. Fixing a match (US5)

- **Decision**: "Fix match" on a concert page shows up to 6 lookup results (when lookups are on) and "Use
  folder name"; the choice is stored in `user_fix` keyed by concert id and applied after every scan, and
  logged as a viewing change of kind `fix` (`{ concertId, kind: "fix", choice, at }`) in the TV's own
  `viewing/<deviceId>.json`, so a restored or second TV applies it with the same newest-wins merge. The
  Mac skips unknown kinds (nas-snapshot.md), so a Manager ignores it.
- **Alternative rejected**: a shared `library.json` written by every TV — two TVs saving at once lose an
  update (read-modify-write over SMB), and it would be a new TV-written file outside the constitution's
  list.

## S10. Emulator test setup

- **Decision**: `scripts/tv-fake-nas.sh` builds the golden library as real files (short ffmpeg videos,
  like `scripts/fixture.ts`) and runs `dockurr/samba` (user `tv`, password `concerts`, share `Concerts`)
  on port **1445** of the Mac, so the emulator reaches it at `10.0.2.2:1445` with S4. Two shares, like
  the owner's real setup: `Concerts` read-only for user `tv` (so any write to a library folder fails
  loudly) and `ConcertioTV` read-write (the Concertio folder). Without S4 (or for
  a plain-445 check) the container's own address works (OrbStack routes it). Mac File Sharing holds
  445 on the owner's Mac, so 445 on the host is never used. See [quickstart.md](./quickstart.md).

## S11. Memory and size limits (FR-020)

- 10,000 concerts × ~1 KB of summary fields ≈ 10 MB on the heap, as the snapshot already costs; the
  database file stays under ~20 MB; library artwork at card size ≈ 40 KB each. No change to the
  in-memory search index design.

## S12. Naming

- The TV app is "Concertio" and the Mac app "Concertio Manager" in new copy only; renaming existing
  strings and the launcher label is spec 019. Technical ids stay (constitution 3.11.0).

# Research: TV plays from the NAS without the Mac

Decisions for spec 003. Each: **Decision**, **Rationale**, **Alternatives considered**. Facts checked
on 2026-12-01 against the owner's setup: Synology DS118 at `10.0.1.12` (`nas.local`), DSM 7; the Mac
mounts its `disk` share over SMB at `/Volumes/disk` (sources HD, DVDRips, Unplugged); the `8TB` source
is a USB drive on the Mac. WebDAV is **not** enabled yet (ports 5005/5006 refuse connections).

## N1 — How the TV reads files on the NAS

**Decision**: Synology's official **WebDAV Server** package, plain HTTP on port **5005** (HTTPS 5006
optional), with a DSM user made for the TV. The TV uses HTTP with Basic auth: `GET` with `Range` to
stream, `GET` for snapshot files, `PUT` + `MOVE` for its viewing file. Media and the sync folder are
reached as `http://<nas>:5005/<share>/<path>`.

**Rationale**: the TV's player (Media3 + OkHttp data source, spec 002) already streams HTTP with range
requests and custom headers, so no new library is needed. WebDAV is a Synology package, so nothing
unofficial runs on the DS118 (spec assumption). HTTP on the home network matches spec 002's plain-HTTP
TV API; HTTPS with the NAS's self-signed certificate would need trust handling on the TV for no gain
inside the home.

**Not confirmed by documentation** (Synology documents the ports, not range support or the auth
scheme): range requests, Basic auth, `MOVE`, and throughput for the biggest Blu-ray files. These are
proven on the real NAS and TV in Phase 0 (T-spike) before anything else is built, as spec 002 did.
If range or Basic auth fails, fall back to N1b.

**Alternatives considered**: SMB from the TV (needs an SMB client library such as smbj and a custom
Media3 data source; more code, harder to debug); NFS (Android can't mount it); DLNA/UPnP Media Server
(no stable paths, transcoding quirks); Synology Video Station/Photos APIs (proprietary, changes
between DSM versions).

**N1b (fallback only)**: SMB via smbj with a small custom data source.

## N2 — Where each file is on the NAS

**Decision**: The Mac maps a source folder to a NAS location from the **mount table**: for every
`smbfs` mount (`//user@host/share on /Volumes/x`), a path under `/Volumes/x/…` becomes
`<share>/…`. A source folder not under an SMB mount has no NAS location; its concerts are published
as "not on the NAS". The mount table is read with `mount` (output parsed), once per publish.

**Rationale**: zero setup for the owner's current sources (`/Volumes/disk/Music Video/HD` →
`disk/Music Video/HD`). WebDAV exposes shared folders by the same names SMB uses.

**Alternatives considered**: a per-source "NAS path" setting (extra setup, easy to get wrong; can be
added later if a share is mounted under a different name); scanning the NAS from the TV (out of scope).

## N3 — Snapshot format

**Decision**: **JSON, in the TV API's shapes (spec 002), plus immutable files.** The sync folder holds:

- `manifest.json` — small, replaced last: snapshot version, the catalog file's name, the list of every
  file in the snapshot (path, size, hash), and each TV's merge watermark (N6).
- `catalog-<hash>.json` — every concert as a `ConcertDetail` (summary fields, plot, playlist with NAS
  locations, setlist) plus the fields the TV needs to sort, filter, group and search on its own
  (`addedAt`, `sortDate`, `sortArtist`, `artistKey`, `genres`, `searchText`), the genre list, the
  featured concert id and the web home's shelves as id lists.
- `art/<artworkId>-<version>-<size>.jpg`, `thumbs/<fileId>-<second>.jpg` — content-addressed, never
  rewritten.

See [contracts/nas-snapshot.md](./contracts/nas-snapshot.md).

**Rationale**: the TV already parses these shapes, so its screens don't change. ~410 concerts is
about 1–2 MB of JSON; sorting, filtering, grouping and word search over that in memory on the TV is
instant. Immutable file names make incremental sync a set difference and make "old or new, never a
mix" (FR-006) trivial: files are written first, the manifest last.

**Alternatives considered**: copying the SQLite database (the TV would need the Mac's queries ported
to Kotlin SQL and its schema kept in step; it would also carry columns the TV must never see, such as
notes and source paths, unless sanitized); one big JSON with base64 artwork (no incremental sync).

## N4 — Incremental sync on the TV

**Decision**: The TV fetches `manifest.json` (a few KB), compares its file list with what it has, downloads
missing files into a staging folder, then switches its local manifest pointer in one step and deletes
files no longer listed. It checks on app start and every 15 minutes while open (FR-011), plus "Sync now".
If anything fails, the previous complete copy stays in use.

**Rationale**: simplest correct scheme with immutable names; no change log, no server.

**Alternatives considered**: `ETag`/`If-Modified-Since` per file (WebDAV support unverified; not needed
with immutable names); WorkManager background sync (the app only needs fresh data while open; YAGNI).

## N5 — When the Mac publishes

**Decision**: An in-process **publish loop** started from Next.js `instrumentation.ts` (Node runtime
only), so it runs under `pnpm dev`, `pnpm dev:tv` and `pnpm start`. Every 60 s while publishing is on:
merge TV viewing files (N6), build the catalog JSON, hash it, and publish only if the hash changed or
new artwork/previews exist. "Update TV copy" in Settings runs the same step immediately. Song previews
missing from the snapshot are made in the background, at most 100 per run, through the existing
one-at-a-time ffmpeg queue (`src/lib/tv/thumbs.ts`).

**Rationale**: one rule ("publish when what the TV would see changed") instead of wiring a hook into
every edit path (scan, fixes, artwork, removals, viewing data). Building the catalog takes well under a
second for this library; a 60 s tick is invisible on the Mac.

**Alternatives considered**: hooks in each server action and in the scanner (many call sites, easy to
miss one); filesystem watching of the database (fragile); a separate daemon (constitution III).

## N6 — Viewing data from TVs (merge rules)

**Decision**: Each TV owns `viewing/<deviceId>.json` in the sync folder: a list of **changes**, each
`{ concertId, kind, at, … }` with kind `list` (in/out), `progress` (file, position, played, duration) or
`watched` (on/off), timestamps from the TV clock. The TV adds a change locally at once and rewrites its
file on the NAS (PUT to a temporary name, then MOVE over the old one). The Mac merges every file each
run: a change applies if its `at` is newer than both the catalog's current value and the newest removal
recorded for that concert and kind. The Mac then publishes a per-device **watermark** (the newest `at`
it has merged) in the manifest; the TV drops changes at or before its watermark, so files stay small
and old changes are never re-applied.

To make "newest wins" correct for removals, the Mac records the time it removes a My list entry or
clears progress (`viewing_removal`, data-model.md), since those rows are deleted today.

**Rationale**: per-device files mean TVs never write the same file (spec edge case). Watermarks make
the merge idempotent. The Mac stays the only writer of the catalog (constitution).

**Alternatives considered**: TVs editing a shared file (write races); TVs writing into the snapshot
(breaks "Mac is the source of truth"); vector clocks (overkill for one owner and a few TVs).

## N7 — TV app structure

**Decision**: One `CatalogSource` interface with the calls the screens already use (home, browse,
search, concert, My list, progress, image and media URLs). `MacSource` wraps the existing `Api`
(spec 002, unchanged); `NasSource` serves the same results from the local snapshot and writes viewing
changes as in N6. Home's Continue watching and My list shelves are computed on the TV from the snapshot
plus that TV's unmerged changes, so they react at once. Images load from local files; media URLs point
at WebDAV with a Basic auth header added by the player's data source.

**Rationale**: screens stay as they are; the route is a setting (FR-016).

**Alternatives considered**: a second set of screens (duplication); a local HTTP server on the TV
emulating the Mac API (needless moving part).

## N8 — Connection settings on the TV

**Decision**: Settings gets a **Connection** section (FR-015, owner request): NAS address and user
(edit), "Test connection" (fetches the manifest and makes one ranged request on a media file), last sync
time and result, "Sync now", "Remove"; the Mac pairing with "Unpair"; and the route in use (NAS / Mac),
switching at once. The NAS password is kept in the app's private DataStore, like the spec 002 device
token; it is shown masked and never logged.

**Rationale**: one place to see why the TV can't play and to fix it without reinstalling.

**Alternatives considered**: separate setup-only screens (no way to fix a changed password later);
Android Keystore encryption for the password (adds complexity for a home-network-only, low-privilege
user; can be added if the owner asks).

## N9 — Mac settings

**Decision**: Settings → TV (existing page) gets a "NAS" group: sync folder (a path on a mounted share,
for example `/Volumes/ConcertVaultTV`, its own share so the TV user can write there and nowhere else), Publish on/off, last publish time and result, "Update TV
copy", and a list of TVs seen in `viewing/` with their last change time.

**Rationale**: keeps all TV-related settings together; no new page.

## N10 — Performance on the Chromecast

**Decision**: Same artwork sizes as the TV API after spec 002's speed work (card `sm`, details `lg`);
the catalog is parsed once on sync into memory; browse/search run in memory. Media streams straight
from the NAS (one hop instead of NAS → Mac → TV).

**Rationale**: SC-002/SC-004; the DS118 serves plain file reads, which it is good at.

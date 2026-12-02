# Research: TV plays from the NAS without the Mac

Decisions for spec 003. Each: **Decision**, **Rationale**, **Alternatives considered**. Facts checked
on 2026-12-01 against the owner's setup: Synology DS118 at `10.0.1.12` (`nas.local`), DSM 7; the Mac
mounts its `disk` share over SMB at `/Volumes/disk` (sources HD, DVDRips, Unplugged); the `8TB` source
is a USB drive on the Mac, which the Mac can share over SMB (File Sharing).

## N1 — How the TV reads files: SMB (revised 2026-12-01)

**Decision**: **SMB2/3 with smbj** (`com.hierynomus:smbj` 0.15.0) for everything the TV reads or writes:
the snapshot (sync folder), media, and its viewing file. A small Media3 data source
(`tv/…/data/smb/SmbDataSource.kt`) reads `smb://host/share/path` with a 1 MB read-ahead and seeks by
offset; sessions are kept per server and user and reconnect once after a dropped socket; a refused
login is never retried (DSM locks accounts). WebDAV is removed.

**Rationale**: the owner wants the TV to work like a network player: add shared folders, play. SMB is
what the NAS and macOS File Sharing both serve, so the Mac's shared 8TB drive works the same way as
the NAS with no Concert Vault server running. Proven on the Chromecast (phase0-results.md, Phase 0b).

**Alternatives considered**: WebDAV (Phase 0a: worked, but only the NAS serves it; the Mac's drive
would still need the Mac app); jcifs-ng (last release 2023, partial SMB3); a native SMB library (none
maintained for Android); streaming Mac-only concerts through the Mac app (a second route to break).

## N2 — Where each file is, by share (revised 2026-12-01)

**Decision**: locations are **server-independent**: `"<share>/<path inside share>"`. The Mac finds the
share for a source from (1) its SMB mounts (`mount`: `//user@host/share on /Volumes/x`) and (2) the
folders it shares itself (`sharing -l`: name and path, e.g. the 8TB drive). A source in neither has no
location. The TV finds which of its servers serves a share by asking each server for it (one
tree-connect per share, remembered), so the owner only adds servers.

**Rationale**: zero mapping for the owner; one rule for NAS and Mac shares.

**Alternatives considered**: a per-source "share path" setting on the Mac (manual, easy to get wrong);
locations with host names (break when an address changes).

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

**Alternatives considered**: per-file change checks (not needed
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
at `smb://<server>/<location>`, read by the SMB data source with that server's login.

**Rationale**: screens stay as they are; the route is a setting (FR-016).

**Alternatives considered**: a second set of screens (duplication); a local HTTP server on the TV
emulating the Mac API (needless moving part).

## N8 — Connection settings on the TV

**Decision**: Settings → **Connection** is a list of **file servers** (FR-015, owner request): add,
edit, remove, each with address, user, password and "Test connection" (one login, never retried).
Below it, the shares the catalog needs, each with the server that serves it or "missing" (so the owner
sees why a concert can't play), the sync folder (a share on one of the servers), last sync and "Sync
now". The Mac pairing (spec 002) stays listed with "Unpair". Server passwords are kept in the app's private DataStore, like the spec 002 device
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

## N11 — Later: cloud folders for the catalog (owner idea, not planned)

The TV reads the snapshot through a small `SyncFiles` interface (`text`, `download`, `write`), so a cloud
folder (Google Drive, Dropbox) could hold the catalog later without touching the rest. It would need a
constitution amendment first: catalog data in a third party's storage is outside Principle I today.

## N12 — Google TV home "Continue watching" row (owner request 2026-12-01)

**Decision**: publish in-progress concerts with the **Watch Next API** (`androidx.tvprovider`,
`WatchNextProgram`, type CONTINUE): poster, title, position, duration and an intent that opens the concert
and resumes. Add or update on pause/stop, remove when watched or "Start over"; on launch, re-publish from
the current viewing data. Test first whether Google TV on the owner's Chromecast shows entries from a
directly installed app.

**Rationale**: Watch Next is open to any app; the newer **Engage SDK** needs enrollment with Google and is
aimed at Play-distributed apps (the TV app is installed directly). Google states the Watch Next path
("continue watching 1.0") loses support in the second half of 2027, so this is a convenience while it
lasts, not something the app depends on.

**Alternatives considered**: Engage SDK (gated enrollment; revisit if the app is ever distributed via Play).

**Result (T046, 2026-12-01)**: not possible. Google TV's launcher hides Watch Next entries from apps it
hasn't verified ("Watch next verification data is empty"); a directly installed app never shows. Dropped.

## N13 — Folders without a catalog (US6, owner requirement 2026-12-01)

**Decision**: a **folder index** on the TV, built by scanning the concert folders the owner picks over
SMB: concerts found with the Mac scanner's main rules (`src/lib/scan`), metadata from Kodi sidecars in
the same formats the Mac's "Save to folder" writes (`movie.nfo` / `<stem>.nfo`, `poster.jpg`,
`fanart.jpg`, `clearlogo.png`, `<stem>.chapters.txt` in OGM format), kept as a local JSON index with
thumbnails cached on the TV, rescanned on demand and daily. It feeds `NasSource` through the same
`NasCatalog` shape, so screens and playback don't change. A catalog folder, when set, wins.

**Rationale**: the app must work without the Mac (owner requirement); Kodi sidecars are the portable
format the Mac already writes, and other tools (Kodi, Jellyfin, tinyMediaManager) read and write it too.
Reusing `NasCatalog` keeps one browse/play path.

**Limits**: no song previews (ffmpeg), no band logos/bios beyond `clearlogo.png`, quality from file names
and container only, no Mac fixes not yet saved to folders. First scan of a few hundred concerts over SMB
takes minutes on a Chromecast; later scans read only changed folders (modified time).

**Alternatives considered**: no fallback (catalog only: rejected, owner requirement); reading
directory names only (no artwork or setlists).

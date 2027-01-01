# Data model: Standalone TV app (spec 005)

All of this lives on the TV. The index is one SQLite file, `library.db`, in app-private storage
(research S1). Viewing data keeps its existing files (`nas-viewing.json`, `sessions.json`). Settings
stay in DataStore. Nothing here is ever written into a library folder (FR-003).

## Settings (DataStore, existing keys extended)

| Key | Change |
|---|---|
| `smb_servers` (JSON) | `SmbServer.host` holds the address as typed, `host` or `host:port` (`SmbAddress`; no port = 445, so saved servers are unchanged). Password stays in this private JSON only |
| `library_folders` (JSON, new) | `[{ id, share, path, addedAt }]`: mirrors the `library_folder` table for fast start-up decisions |
| `sync_share` (existing) | also the Concertio folder (FR-005a): one setting, research S3. No manifest there + library folders configured = standalone |
| `lookups_on` (new) | Boolean, default false (FR-013) |
| `tmdb_key`, `fanart_key` (new) | optional strings; never exported, never in `tv-settings.json` |
| `last_scan_at` (new) | ISO time; auto-scan when older than 4 h (FR-012) |

## `library.db` tables

### `library_folder`
| Column | Type | Notes |
|---|---|---|
| `id` | TEXT PK | `lf-` + hash of `share/path` |
| `share` | TEXT | share name (server-independent, spec 003 N2) |
| `path` | TEXT | path inside the share, `/`-separated, NFC |
| `added_at` | TEXT | ISO |
| `reachable` | INTEGER | 0/1 at the last scan (FR-011) |

Removing a folder deletes its concerts and their viewing data (spec edge case).

### `scan_dir` (scan state, FR-010)
| Column | Type | Notes |
|---|---|---|
| `folder_id` | TEXT FK | `library_folder.id` |
| `rel_path` | TEXT | directory inside the library folder |
| `fingerprint` | TEXT | SHA-256 of sorted `name|size|mtime` of direct children |
| `scanned_at` | TEXT | ISO |
| PK (`folder_id`, `rel_path`) | | |

### `concert`
| Column | Type | Notes |
|---|---|---|
| `id` | TEXT PK | `lib-` + 16 hex of SHA-256(location key) (research S3) |
| `folder_id` | TEXT FK | |
| `location` | TEXT | `<share>/<path>` of the concert folder or lone file |
| `kind` | TEXT | `folder` · `file` (recognize rules) |
| `media_type` | TEXT | `video` · `audio` |
| `artist`, `title`, `date`, `year`, `venue`, `city`, `plot` | TEXT/INT | resolved values (NFO > name > lookup; user fix on top) |
| `source_artist` … `source_city` | TEXT | where each value came from: `nfo` · `name` · `online` · `fix` |
| `performers` | TEXT | JSON array (from `.nfo`, `parsePerformers`) |
| `resolution` | TEXT | `4K` · `Full HD` · `HD` · `SD` · null (S5) |
| `poster`, `backdrop`, `logo` | TEXT | local art ids (`library_art.id`) or null |
| `band_id` | TEXT FK | `band.id` or null |
| `added_at` | TEXT | first seen |
| `seen_at` | TEXT | last scan that found it |
| `available` | INTEGER | 0 when its folder was unreachable (FR-011) |
| `search_text` | TEXT | normalized like the snapshot's `searchText` |

Lifecycle: *new* (first scan finds it) → *present* (each scan updates `seen_at`) → *unavailable*
(folder unreachable; kept) → *gone* (folder reached and the concert is missing: row and its viewing data
removed, unless the moved-check (S3) re-keys it).

### `media_file`
| Column | Type | Notes |
|---|---|---|
| `id` | TEXT PK | hash of location |
| `concert_id` | TEXT FK | |
| `location` | TEXT | `<share>/<path>` played through `SmbDataSource` |
| `role` | TEXT | `main` · `extra` (rule 3a) |
| `disc` | INTEGER | from `discNumber`; ordering by `naturalCompare` |
| `size`, `mtime` | INTEGER | moved-concert check (S3) |
| `chapters` | TEXT | JSON `[{ start, title }]` from `.chapters.txt` or the chapter pass (S5); null = not read yet |
| `chapters_read_at` | TEXT | when the chapter pass looked (null = pending) |

### `library_art`
| Column | Type | Notes |
|---|---|---|
| `id` | TEXT PK | hash of source + size + mtime (or URL) |
| `source` | TEXT | `local:<share>/<path>` or `online:<url>` |
| `file_sm`, `file_lg` | TEXT | WebP files under `files/library-art/` |

### `band`
| Column | Type | Notes |
|---|---|---|
| `id` | TEXT PK | normalized artist key |
| `name` | TEXT | |
| `mbid` | TEXT | MusicBrainz id or null |
| `photo`, `background`, `logo` | TEXT | `library_art.id` |
| `bio` | TEXT | TheAudioDB or Wikipedia summary |
| `looked_up_at` | TEXT | null = pending; set even when nothing was found (FR-016a: no repeat) |

### `lookup` (per concert)
| Column | Type | Notes |
|---|---|---|
| `concert_id` | TEXT PK | |
| `looked_up_at` | TEXT | null = pending |
| `result` | TEXT | JSON of the accepted match (service, id, score) or `none` |

### `user_fix` (US5, FR-017)
| Column | Type | Notes |
|---|---|---|
| `concert_id` | TEXT PK | |
| `choice` | TEXT | `folder-name` or `match:<service>:<id>` |
| `at` | TEXT | also logged as a viewing change of kind `fix` (contracts/concertio-folder.md) |

## In-memory projection

`LibrarySource` builds the same `ConcertNas`-shaped values `NasSource` uses (playlist from `media_file`
with `location`, art paths pointing at `library_art` files), so the UI, filters (`NasFilters.kt`) and
`SearchIndex` need no change. Songs for song search come from `media_file.chapters` through the existing
`toIndex()`. Collections are absent; Stats are worked out on the TV (`libraryStats`, FR-012a).

## Viewing data (unchanged formats)

`ViewingLog` changes and `SessionStore` sessions keep their kinds and shapes (spec 003 contract,
spec 007). Concert ids are `lib-…` for scanned concerts. Playlists reference the same ids.

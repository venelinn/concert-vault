# Contract: the NAS sync folder

Written by the Mac app (publisher), read by TVs over SMB; TVs write only `viewing/<deviceId>.json`.
Format version **1**. All JSON is UTF-8; times are ISO 8601 UTC (`2026-12-01T20:15:00.000Z`).

## Layout

```text
<sync folder>/                     e.g. its own share "ConcertVaultTV" (TV user: read/write here, read-only on media shares)
├── manifest.json                  replaced last, by rename (atomic for readers)
├── catalog-<sha256-16>.json       immutable
├── art/<artworkId>-<version>-<sm|lg>.webp      immutable (the Mac's cached artwork files)
├── thumbs/                        no longer written (song previews removed 2026-12-17); emptied on publish
└── viewing/<deviceId>.json        one per TV, written only by that TV
```

Publish order (FR-006): new `art/` and `catalog-*.json` files first → `manifest.json.tmp` →
rename to `manifest.json` → delete files referenced by neither the new nor the previous manifest.
A reader that loaded the previous manifest can still finish downloading its files.
Files already there aren't checked one by one: one listing per folder plus the previous manifest's sizes
(names are versioned, so a file never changes once written).

## `manifest.json`

```json
{
  "format": 1,
  "version": "2026-12-01T20:15:00.000Z",
  "catalog": "catalog-3f9a0c1e2b4d5a6f.json",
  "files": [
    { "path": "catalog-3f9a0c1e2b4d5a6f.json", "size": 1534221 },
    { "path": "art/9c1d…-1x2y3z-sm.webp", "size": 48211 }
  ],
  "merged": { "a1b2c3d4-…": "2026-12-01T20:10:41.120Z" }
}
```

- `files` lists every file of this snapshot except `manifest.json` and `viewing/`; names are immutable,
  so a TV downloads exactly the paths it doesn't have.
- `merged`: per TV device id, the newest viewing change the Mac has merged (research N6).
- A TV MUST ignore a manifest whose `format` it doesn't know, and say so in Connection settings.

## `catalog-<hash>.json`

```json
{
  "featuredId": "…" ,
  "featuredIds": ["…", "…", "…", "…"],
  "genres": [{ "genre": "Rock", "count": 63 }],
  "shelves": [{ "id": "recent", "title": "Recently added", "ids": ["…"] }],
  "concerts": [ConcertNas]
}
```

- `featuredIds` (spec 009 FR-012): the hero's concerts of the day, up to 4, the same as the web's;
  `featuredId` is its first (kept for older app versions).
- `shelves`: the web home's shelves (spec 002 `GET /home`) **except** Continue watching and My list,
  which the TV computes itself from `concerts` and its unmerged changes.
- `ConcertNas` = spec 002 `ConcertDetail` (contracts/tv-api.md of spec 002, including `inMyList` and
  `progress` as merged on the Mac) with these differences:
  - `poster`, `backdrop`, `logo` are snapshot paths (`art/…`), not API paths. `backdrop` is the large
    (`-lg`) image for the concert page; cards use the same path with `-sm` (shipped too when it exists).
  - `available`: the last scan found the files and every playlist file is on the NAS.
  - each `playlist[]` item has `location` instead of `url`: the file's place as
    `"<share>/<path inside share>"` (unencoded, `/`-separated) on an SMB share the Mac mounts or shares
    itself, or `null` when its source is on neither (the TV shows the concert as unavailable).
  - each `playlist[]` item has `previews`: always `{}` since 2026-12-17 (kept for TVs before 0.5.26).
  - `extras[]` (spec 001 FR-002 rule 3a) are shaped like `playlist[]` items; only those on the NAS are
    listed. Older snapshots have none (TVs before 0.12.0 ignore the field).
  - extra browse fields: `addedAt`, `sortDate`, `sortArtist`, `artistKey`, `genres` (string[]),
    `progressAt` and `listedAt` (when the Mac last saved progress / added to My list: shelf order),
    `searchText` (artist, show, venue, city and date, normalized like the Mac's search: NFD, marks
    removed, lower case, single spaces; never the Mac's `search_text`, which includes notes).
  - `ambient` (boolean, spec 008, additive; absent = false): the backdrop is good enough for the TV
    screensaver (`isAmbientBackdrop` in `src/lib/artwork/ambient.ts`).
  - `resolution` (`"4K"` · `"Full HD"` · `"HD"` · `"SD"` · null) and `film` (boolean), additive (absent =
    null / false): the Filters panel's Picture and Type (the TV counts them over `concerts`; a snapshot
    without them shows neither section).
  - `home` (boolean, spec 018, additive; absent = false): a home video. The TV (0.17.0) keeps it out of
    Concerts, Home rows, Featured, Play next, the screensaver and stats; search, My list, Continue
    watching and playlists still show it. `playlists` gets one read-only playlist (category `"home"`) per
    Home videos folder, named after its source, plus `home-videos` for ones typed by hand elsewhere.
- `members` (spec 017, TV 0.16.0): as in `ConcertDetail`, with each `photo` a snapshot path
  (`art/<id>-<version>-lg.webp`); older snapshots have none (specs/017-band-members/contracts/members.md).
- MUST NOT contain: Mac folder paths (any source path, `/Volumes/`), source or drive names, notes,
  API keys, pairing tokens, device credentials (SC-007; enforced by `src/lib/tvsync/scan.ts`).

### TV-side behaviour on this data (same results as the Mac API)

- **Concerts tab**: the Filters panel as on the web: genres (any, case-insensitive), `sound`,
  `resolution` and decade (from `sortDate`) any of the picked, `film` for Type, My list; fields
  together all must match (`filterConcerts` in `NasFilters.kt`); counts over the whole catalog. Sort (`Newest`: `sortDate` desc; `Oldest`:
  `sortDate` asc; `Added`: `addedAt` desc; `Artist`: `sortArtist` asc; nulls last), My list filter,
  grouping one rail per `artistKey` in first-appearance order (spec 002 `railsOf`).
- **Search**: the query is normalized like `searchText`; every word (up to 8) must occur in
  `searchText`.

## `viewing/<deviceId>.json` (written by a TV)

```json
{
  "format": 1,
  "deviceId": "a1b2c3d4-…",
  "name": "Living room TV",
  "changes": [
    { "concertId": "…", "kind": "list", "inList": true, "at": "2026-12-01T20:01:00.000Z" },
    { "concertId": "…", "kind": "progress", "fileId": "…", "position": 1834.2, "played": 1900.0, "duration": 5230.0, "at": "…" },
    { "concertId": "…", "kind": "watched", "watched": true, "at": "…" },
    { "concertId": "…", "kind": "clear", "at": "…" }
  ]
}
```

- `deviceId`: `[A-Za-z0-9-]{8,64}`; file name MUST equal it. `name` ≤ 60 chars.
- The TV writes `viewing/<deviceId>.json.tmp` with `PUT`, then `MOVE` with `Overwrite: T`.
- The TV keeps only changes newer than `manifest.merged[deviceId]`.
- Kinds: `list` (add/remove My list), `progress` (position update), `watched` (mark/unmark),
  `clear` (Start over: progress and watched cleared).

Kind `playlist` (spec 011): `concertId` is the playlist id and `playlist` the whole playlist as the TV
has it (same shape as `GET /playlists`), or its deletion (`deletedAt`); `at` is its `updatedAt` (or
`deletedAt`). The TV keeps only its newest change per playlist. The catalog carries `playlists` (the
owner's, deleted ones as tombstones without items, then the shown collections of spec 012); the TV shows the catalog's
playlists with its own unmerged changes on top, newest wins. A Mac older than spec 011 skips the kind.
The catalog also carries `stats` (TV 0.9.0): `{ "7": …, "30": …, "180": … }`, each as `GET /stats`
answers, so the stats screen works with the Mac off (as of its last publish).
Kind `songlist` (spec 012 phase 2): `concertId` is the song list id and `songList` the record as
`PUT /song-lists/:id` takes it (saved or deleted); the Mac fills a new one on its next publish.

### Merge on the Mac (newest wins)

For each change with `at` > the device's `merged_through`, per concert and kind group
(`list`; `progress`/`watched`/`clear` share the progress row):

- apply it only if `at` is newer than the current value's time (`watchlist_entry.added_at`,
  `playback_progress.updated_at`) **and** newer than `viewing_removal.removed_at` for that group;
- removals (`list` with `inList: false`, `clear`) delete the row and record `viewing_removal` at `at`;
- unknown concert ids and unknown kinds are skipped; a malformed file is skipped and reported in Settings.

Then set `nas_device.merged_through` to the newest `at` read from that file.

## SMB usage (TV)

Servers are the owner's file servers added on the TV (NAS, Mac); a share is found on whichever server
serves it (research N2). Paths inside a share use `/` in locations and `\` on the wire.

| Need | SMB |
|---|---|
| Test connection | log in once (never retried) and open the share |
| Sync | read `manifest.json`, then each missing file, from the sync folder's share |
| Play | `SmbDataSource` on `smb://<server>/<location>`, reads at offsets (seeking) |
| Viewing file | write `viewing/<deviceId>.json.tmp`, then rename over `viewing/<deviceId>.json` |

Errors the Connection section shows: unreachable, refused login (wrong user/password, or SMB not
allowed for the user in DSM), share missing on every server, no `manifest.json` ("publish from the Mac
first"), unknown format.

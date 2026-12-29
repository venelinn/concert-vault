# Data Model: Concert Catalog

Phase 1 output for [plan.md](./plan.md). This describes the SQLite tables in one database file
(see [research.md](./research.md) R1).

**Portability rules (R14, FR-031)**, which apply to every table:

- `id` is a UUID stored as `TEXT` (`crypto.randomUUID()`), and every foreign key refers to one.
  There are no integer or auto-increment keys. There are two exceptions, both with natural text
  keys: `artist_lookup` (keyed by `artist_key`, but it also has a unique `id`) and `setting`
  (keyed by `key`).
- Columns use only `TEXT`, `INTEGER`, `REAL`, and booleans as `INTEGER` 0/1 (marked *bool* below).
  JSON values are `TEXT` (marked *json*).
- All timestamps are ISO 8601 UTC strings (`2026-11-29T10:00:00.000Z`).
- The Postgres equivalent lives in `db/postgres/schema.sql`, and the type mapping is in R14.

## source

One row per source folder (FR-001).

| Field | Type | Rules |
|-------|------|-------|
| id | uuid | Primary key. |
| name | text | 1–80 characters after trimming. Defaults to the folder's name. Unique, ignoring case. |
| path | text | Absolute, resolved with `realpath` when it is set. Unique. Must not be equal to, inside, or contain another source's `path`, compared by whole path segments (FR-006, research R2). Must exist, be a directory and be readable when it is set. |
| added_at | timestamp | |
| last_synced_at | timestamp, nullable | End time of this source's last completed sync. |

Whether a source is online isn't stored. It is checked when needed: on page load and at the start
of each source's sync (FR-011, edge case "Source unreachable").

Changing `path` (FR-005) keeps every concert. Removing a source deletes its concerts, their media
files and their concert artwork, after the owner confirms. Files on disk are never touched.

## concert

| Field | Type | Rules |
|-------|------|-------|
| id | uuid | Primary key. |
| source_id | uuid | Refers to `source.id`. Deleted along with its source. |
| rel_path | text | Location relative to the source folder, using `/` as the separator. **Unique together with `source_id`.** The pair is the concert's identity (FR-002). |
| kind | text | `folder` or `file` (which FR-002 rule produced it). |
| scanned_artist | text, nullable | From tags or the name (FR-004). Null means "Unknown". |
| scanned_date | text, nullable | `YYYY`, `YYYY-MM` or `YYYY-MM-DD`. |
| scanned_venue | text, nullable | |
| scanned_city | text, nullable | |
| artist_override | text, nullable | The owner's correction (FR-021). Null means no correction. |
| date_override | text, nullable | Same format rules as `scanned_date`. |
| venue_override | text, nullable | |
| city_override | text, nullable | |
| format | text | The main file type in upper case, such as `FLAC` or `MKV`. If a concert mixes formats, it is the format with the most bytes. |
| media_type | text | `audio` or `video`. |
| total_bytes | integer | The sum of its media files' sizes. |
| duration_seconds | real, nullable | The sum of its media files' known durations. Null if none are known (research R3). |
| notes | text | Defaults to an empty string (FR-020). |
| notes_updated_at | timestamp, nullable | |
| status | text | `present` or `missing` (FR-009). |
| is_preferred | bool | Defaults to 0. At most one concert per non-null `dup_key` has 1 (FR-025). Reset to 0 whenever `dup_key` changes. |
| poster_artwork_id | uuid, nullable | The owner's chosen poster (FR-036). Refers to `artwork.id`, and is set to null if that artwork is deleted. Null means automatic choice. |
| backdrop_artwork_id | uuid, nullable | The same, for the backdrop. |
| added_at | timestamp | When the concert was first cataloged. Never changes. |
| scanned_at | timestamp | When it was last seen by a sync. |
| search_text | text | Derived: the effective artist, venue, city and notes, normalized (research R5). Recomputed on every write. |
| sort_date | text | Derived: the effective date, padded so partial dates sort first within their period (`1997` → `1997-00-00`). Null when the date is unknown, and sorted last. |
| sort_artist | text | Derived: the effective artist, lowercased, with a leading "the ", "a " or "an " removed (FR-015). Null when unknown. |
| artist_key | text, nullable | Derived: the normalized effective artist (research R5). Null when unknown. It links the concert to `artist_lookup` and online artist artwork. |
| dup_key | text, nullable | Derived: `artist_key` + `\|` + effective date. Null unless the artist is known and the date is a full `YYYY-MM-DD` date (FR-023, research R10). For "Various Artists" the normalized show is added (`\|<show>`), null without one: episodes of a series aired on one day are not copies. |

**Effective value** = the override if it isn't null, otherwise the scanned value. Every list, sort,
filter, search, shelf, artwork lookup and duplicate check uses effective values (acceptance
scenarios 3.2 and 5.5).

**Indexes**: (`source_id`, `rel_path`) unique, `sort_date`, `sort_artist`, `artist_key`,
`status`, `format`, `media_type`, `dup_key`, `added_at`.

**Validation**:

- Date fields must match `^\d{4}(-\d{2}(-\d{2})?)?$` and be a real calendar date.
- Overrides are trimmed. An empty override is stored as null, which means it has been reverted
  (acceptance scenario 3.4).
- Notes can be up to 100,000 characters.
- `poster_artwork_id` and `backdrop_artwork_id` must refer to artwork that belongs to this concert
  or to this concert's `artist_key`.

### State transitions

```text
          sync finds it              sync of a reachable source doesn't find it
 (new) ───────────────▶ present ─────────────────────────────────────────────▶ missing
                          ▲                                                    │  │
                          └──────────────── sync finds it again ───────────────┘  │
                                                                                   │ owner removes (FR-022)
                                                                                   ▼
                                                                               (deleted)
```

- Only `missing` concerts can be deleted one at a time (FR-022). Removing a source deletes all of
  its concerts.
- An offline or interrupted sync never moves a concert to `missing` (FR-009, SC-009).
- On sync, only the `scanned_*`, `format`, `media_type`, `total_bytes`, `duration_seconds`,
  `scanned_at` and `status` fields change, plus the derived fields and the concert's local
  artwork. Overrides, notes, `added_at`, `is_preferred`, `poster_artwork_id` and
  `backdrop_artwork_id` are not touched by a sync, except that `is_preferred` is reset when
  `dup_key` changes, and the artwork choices become null if the chosen image disappears (SC-005).

## media_file

| Field | Type | Rules |
|-------|------|-------|
| id | uuid | Primary key. |
| concert_id | uuid | Refers to `concert.id`. Deleted along with its concert. |
| rel_path | text | Relative to the concert's source folder. Unique together with `concert_id`. Each file belongs to exactly one concert, because recognition (FR-002) assigns every media file once. |
| format | text | From the file extension, in upper case. |
| bytes | integer | |
| duration_seconds | real, nullable | From container headers (research R3). |

On sync, a concert's media files are replaced with what the sync found.

## artwork

One processed image, belonging to either a concert or an artist (FR-033, research R11).

| Field | Type | Rules |
|-------|------|-------|
| id | uuid | Primary key. |
| concert_id | uuid, nullable | Refers to `concert.id`, deleted along with it. Set for `folder`, `embedded` and `video_frame` origins, and for `manual` concert artwork. |
| artist_key | text, nullable | Set for `online` and `manual` artist artwork, and refers to `artist_lookup.artist_key`. Exactly one of `concert_id` and `artist_key` is set. |
| origin | text | `folder`, `embedded`, `video_frame`, `online` or `manual` (owner-supplied, FR-046). |
| role | text | `poster`, `backdrop` or `logo`. `logo` is only allowed for artist artwork (`online` or `manual`). |
| source_ref | text | Where the image came from: a path relative to the source for `folder`; the media file's relative path for `embedded` and `video_frame`; the remote URL for `online`; for `manual`, the web address, or `upload:<original file name>`. |
| source_size | integer, nullable | Size of the original file, for change detection (R11). |
| source_mtime | timestamp, nullable | Modification time of the original file, for change detection (R11). |
| cache_key | text | Base name of the cached files (`<id>`). The files are `<data dir>/artwork/<cache_key>-<size>.webp`. |
| width | integer | Size of the original image. |
| height | integer | |
| dominant_color | text | `#rrggbb`, used as the placeholder background (FR-043). |
| placeholder | text | A tiny blurred WebP as a data URI (under 1 KB). |
| rank | integer | Its position in the automatic choice within its origin (R11 name ranking). A lower number wins. |
| created_at | timestamp | |

**Automatic poster** for a concert: the owner's choice (`concert.poster_artwork_id`) if set;
otherwise the concert's `manual` poster; otherwise the lowest `rank` poster among `folder`,
`embedded` and `video_frame`, in the order of FR-033; otherwise the artist's `manual` poster, then
its `online` poster (by `artist_key`); otherwise the generated poster (which isn't stored). The **automatic backdrop** follows the same order using `backdrop`-role images,
falling back to the chosen poster image, and then to a generated gradient.

**Indexes**: `concert_id`, `artist_key`, and (`concert_id`, `origin`, `source_ref`, `role`)
unique.

## artist_lookup

The result of the online lookup for each artist (FR-035, research R12).

| Field | Type | Rules |
|-------|------|-------|
| artist_key | text | Primary key. The normalized artist name (the same normalization as `concert.artist_key`). |
| id | uuid | A unique id, for portability. Unique. |
| display_name | text | The artist name as it was sent in the query. |
| state | text | `matched`, `no_match`, `error` or `rejected`. |
| provider_artist_id | text, nullable | TheAudioDB's id when `matched`. |
| musicbrainz_id | text, nullable | The MusicBrainz id (a UUID), when known (research R15). |
| pinned | bool | Defaults to 0. Set to 1 when the owner picked a candidate or chose "None of these" (FR-045). |
| query | text | The search text last used for this artist. It is the display name unless the owner edited it. |
| error | text, nullable | Set when `state = error`. |
| looked_up_at | timestamp | |

"Fetch all" skips artists that are `pinned` or `rejected`. They are looked up again only when the
owner asks for that artist (FR-045, edge case "Wrong online match").

## setting

| Field | Type | Rules |
|-------|------|-------|
| key | text | Primary key. Allowed keys: `online_artwork` (bool, default 0), `default_view` (`grid` \| `list`, default `grid`). |
| value | text | Serialized as JSON. |
| updated_at | timestamp | |

## duplicate_dismissal

The owner's "not duplicates" decisions (FR-026). Duplicate groups themselves aren't stored; they
are `concert` rows grouped by `dup_key` with more than one member.

| Field | Type | Rules |
|-------|------|-------|
| id | uuid | Primary key. |
| dup_key | text | The group's `concert.dup_key` at the time of dismissal. |
| members_signature | text | The sorted, newline-joined list of the members' `source_id:rel_path` at the time of dismissal. Unique together with `dup_key`. |
| dismissed_at | timestamp | |

A group is hidden while a dismissal row matches both its `dup_key` and its current signature.
Rows that no longer match any group are kept, which is harmless, and are removed when a source is
removed.

## sync_run

| Field | Type | Rules |
|-------|------|-------|
| id | uuid | Primary key. |
| scope | text | `all`, or `source` (one source). |
| started_at | timestamp | |
| finished_at | timestamp, nullable | |
| state | text | `running`, `done`, `failed` or `interrupted`. At most one `running` row exists. |
| error | text, nullable | Set when `state = failed`. |

Only the 20 most recent runs are kept, along with their `sync_source` rows.

## sync_source

| Field | Type | Rules |
|-------|------|-------|
| id | uuid | Primary key. |
| run_id | uuid | Refers to `sync_run.id`. Deleted along with its run. |
| source_id | uuid, nullable | Refers to `source.id`. Set to null if the source is later removed. |
| source_name | text | A copy of the source's name, so the summary still reads well after the source is removed. |
| state | text | `pending`, `running`, `done`, `offline`, `failed` or `interrupted`. |
| found | integer | Concerts found so far (progress, acceptance scenario 1.5). |
| added | integer | |
| updated | integer | |
| missing | integer | |
| skipped | json | An array of `{ "path": string, "reason": string }` (FR-010). |

## Mapping to spec entities

| Spec entity | Table(s) |
|-------------|----------|
| Source | `source` |
| Concert | `concert` |
| Media File | `media_file` |
| Note | `concert.notes` and `concert.notes_updated_at` (one note per concert, so no separate table is needed under Principle III) |
| Duplicate Group | derived from `concert.dup_key`; decisions in `concert.is_preferred` and `duplicate_dismissal` |
| Sync Result | `sync_run` and `sync_source` |
| Artwork | `artwork` (+ `artist_lookup` for online lookups; generated posters aren't stored) |
| Setting | `setting` |

## Amendment 2026-11-29: quality, official covers, band information, sidecars

**media_file**: new columns, all nullable and read locally (research R16). A file is the main
file of its concert when it has the most bytes.

| Field | Type | Rules |
|-------|------|-------|
| width / height | integer | Video only. |
| video_codec | text | e.g. `hevc`, `h264`, `av1`. |
| video_bit_depth | integer | 8, 10 or 12. |
| frame_rate | real | |
| hdr | text | `HDR10`, `HLG`, `DV` or `DV+HDR10`. |
| audio_codec | text | e.g. `truehd`, `eac3`, `dts`, `flac`, `mp3`. |
| audio_profile | text | e.g. `Dolby TrueHD + Dolby Atmos`, `DTS-HD MA + DTS:X`. |
| audio_channels | integer | |
| sample_rate | integer | Hz. |
| bit_depth | integer | Audio. |
| bitrate | integer | Bits per second. |
| lossless | bool | |

**concert**: new columns

| Field | Type | Rules |
|-------|------|-------|
| quality | json | A summary of the main file: `{ resolution: "4K" \| "Full HD" \| "HD" \| "SD" \| null, hdr, atmos: bool, dtsx: bool, channels: "7.1" \| "5.1" \| "Stereo" \| null, lossless: bool, hiRes: bool, bitDepth, sampleRate }`. Recomputed on every sync. |
| title | text, nullable | The show title from an NFO or online match (for example "Rite Here Rite Now"). Shown in place of the venue when present. |
| plot | text, nullable | From an NFO or TMDb overview. |
| match_provider | text, nullable | `nfo`, `tmdb` or `musicbrainz`. |
| match_id | text, nullable | The provider's id. |
| match_pinned | bool | Defaults to 0. Set to 1 when the owner identified the match, or when an NFO carries a TMDb id. |

**artwork**: `origin = online` may now be owned by a concert (an official cover) as well as by an
artist. The origin check gains `sidecar` (Kodi-named files next to the media). The automatic
order becomes: manual → sidecar → folder → online concert → embedded → online artist →
video_frame (FR-033).

**artist_lookup**: new columns `biography` (text), `genre` (text), `origin_place` (text),
`formed_year` (integer), `website` (text) and `bio_source` (`theaudiodb` or `wikipedia`).

**source**: new column `write_sidecars` (bool, default 0), the opt-in from FR-055.

**sidecar_file** (new table): the files the app wrote next to media (Principle IV v2.0.0).

| Field | Type | Rules |
|-------|------|-------|
| id | uuid | Primary key. |
| source_id | uuid | Refers to `source.id`. Deleted along with its source (the files stay on disk). |
| rel_path | text | Relative to the source. Unique together with `source_id`. |
| kind | text | `nfo`, `poster`, `fanart` or `clearlogo`. |
| bytes | integer | |
| sha256 | text | The hash at write time. A file is replaced only while its current hash still matches. |
| written_at | timestamp | |

**setting**: new keys `fanart_api_key` (text; amendment 2026-11-30, stored locally, never exported or published), `tmdb_api_key` (text; stored locally and never exported) and
`fetch_concert_covers` (bool, default true when online artwork is on).


## Amendment 2026-11-30: image fitting, fanart.tv, band image picks

All columns are nullable, so older backups import unchanged.

- **artwork.fit** (text, `crop` | `fill`, nullable): how the source was fitted to its slot (FR-071).
  `fill` = the whole image on a blurred, darkened copy of itself (far-off shapes such as a square
  cover in a 2:3 poster); `crop` = smart crop. NULL = stored before this existed; such images are
  re-fitted once (online ones downloaded again, the owner's from their kept original).
- **artist_lookup.fanart_checked_at** (timestamp, nullable): when fanart.tv was last asked about the
  band, so it is asked once rather than on every fetch.
- **artist_lookup.photo_artwork_id**, **artist_lookup.backdrop_artwork_id** (uuid, nullable, no
  foreign key): the owner's pick for the band card photo and band page backdrop (FR-073). Any image of
  the band or of one of its concerts; a pick whose image is gone is ignored.
- **artwork (owner images)**: several `manual` images per use are allowed (FR-072); the original
  upload is kept in the data folder as `<cache_key>-original` so it can be cropped for another use.
  Each upload gets a unique `source_ref` (`upload:<token>:<name>`).
- **setting.fanart_api_key**: see above.

## Amendment 2026-12-28: concert_join (FR-024b)

Concerts the owner joined into another (a show split across files or disc folders).

| Column | Type | Notes |
|---|---|---|
| id | uuid | PK |
| concert_id | uuid | → concert, CASCADE: the concert the member is joined into |
| source_id | uuid | → source, CASCADE (joins stay within one source) |
| member_rel_path | text | the member's path as the scanner sees it; UNIQUE with source_id |
| member_kind | text | `folder` \| `file` |
| role | text | `part` (more of the show) \| `extra` (listed under Extras) |
| joined_at | timestamp | |

Applied after recognition by `foldJoins` (`src/lib/scan/joins.ts`); a rule whose concert isn't found
in a walk is ignored, so the member shows up on its own instead of disappearing. Owner data: exported,
wiped from the published snapshot.

## Amendment 2026-12-29: home videos (spec 018)

- `source.home_videos` (bool, default false): the folder holds home videos.
- `concert.content_type` also takes `'home'`. A new item in a Home videos folder is inserted as `'home'`;
  after each sync and when the switch changes, items follow their source (`applySourceType`) unless
  `concert.type_by_owner` (bool, default false) is set, which the item page's Type control sets.
- The CHECK change rebuilds `concert` (REBUILT_TABLES marker `'home'`). Exported in backups as part of
  `concert` and `source`; the published copy deletes home items.

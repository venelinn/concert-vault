# Data Model: Google TV App and Watch List

New tables are declared in `src/lib/db/schema.ts` (portable types, research R14 of spec 001) and
mirrored in `db/postgres/schema.sql`. Existing tables are unchanged except `setting.key`'s allowed
values.

## watchlist_entry

A concert the owner wants to watch (spec: Watch list entry).

| Column | Type | Rules |
|---|---|---|
| `concert_id` | uuid | PK; FK → `concert.id` ON DELETE CASCADE (one entry per concert) |
| `added_at` | timestamp | set on add; order of My list is `added_at DESC` |

- Add when already present: no-op (keeps the original `added_at`). Remove when absent: no-op.
- A concert marked `missing` keeps its entry (shown as unavailable); a concert deleted from the
  catalog loses it (cascade).
- Exported in backups; never in the published snapshot.

## playback_progress

How far a concert was played (spec: Playback progress). One row per concert, shared by all devices.

| Column | Type | Rules |
|---|---|---|
| `concert_id` | uuid | PK; FK → `concert.id` ON DELETE CASCADE |
| `media_file_id` | uuid, nullable | FK → `media_file.id` ON DELETE SET NULL; file being played in a multi-file concert |
| `position_seconds` | real | ≥ 0; position within `media_file_id` |
| `played_seconds` | real | ≥ 0; position across the whole concert (sum of earlier files + position) |
| `duration_seconds` | real, nullable | whole-concert duration as known by the player |
| `watched` | bool | default 0 |
| `watched_at` | timestamp, nullable | set when `watched` becomes 1 |
| `updated_at` | timestamp | last report; Continue watching order is `updated_at DESC` |

**State transitions**

```
(no row) ──report(position)──▶ in progress ──played ≥ 90% of duration──▶ watched
    ▲                              │   ▲                                   │
    └──── "Start over" / clear ────┘   └──── report after "Mark unwatched" ┘
watched ──"Mark unwatched"──▶ (no row)
watched ──play again, report < 90%──▶ in progress (watched stays 1 until "Mark unwatched")
```

- **Continue watching** = rows with `watched = 0`, `played_seconds ≥ 30` and `played_seconds <
  0.9 × duration`, newest first.
- Resume offers `media_file_id` + `position_seconds` (SC-007: within 10 s — reports every 15 s, on
  pause and on stop, so the worst case is a crash, where the last periodic report is used).
- Last write wins across devices.
- Exported in backups; never in the published snapshot.

## paired_device

A TV allowed to use the API (spec: Paired device). **Not exported** (FR-022).

| Column | Type | Rules |
|---|---|---|
| `id` | uuid | PK |
| `name` | text | 1–60 chars, sent by the device at pairing (e.g. "Chromecast living room") |
| `token_hash` | text | unique; SHA-256 hex of the device token (token itself never stored) |
| `paired_at` | timestamp | |
| `last_seen_at` | timestamp, nullable | updated at most once a minute per device |

- Removing a device deletes the row → its token fails on the next request (FR-008).

## Pairing code (in memory, not persisted)

| Field | Rules |
|---|---|
| `code` | 6 random digits |
| `expiresAt` | 5 minutes after creation |
| `attempts` | wrong tries; at 5 the code is invalidated |

Only one code exists at a time; generating a new one replaces it; a successful pairing consumes it.
Restarting the app clears it.

## setting (changed)

`key` CHECK gains `'tv_access'` (value JSON `true`/`false`, default absent = off). Applied with the
existing rebuild-by-marker mechanism (`REBUILT_TABLES`: setting marker becomes `tv_access`).

## Catalog URL state (changed)

`CatalogState` gains `list: boolean` (`?list=1` → only concerts on My list). Combines with all other
filters. The published snapshot's `queryPublished` ignores it.

## Backup format

`EXPORTED_TABLES` gains `watchlist_entry` and `playback_progress` (after `concert` and `media_file`).
Import accepts backups without them (treated as empty), so `FORMAT_VERSION` stays 1.

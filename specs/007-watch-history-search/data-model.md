# Data model: Watch history, stats and smarter TV search

## Mac (SQLite, `src/lib/db/schema.ts`)

### `watch_session` — one viewing (new)

| Column | Type | Rules |
|---|---|---|
| `id` | text PK | UUID made by the TV; delivering twice is a no-op (`INSERT OR IGNORE`) |
| `device_id` | text | TV device id (`[A-Za-z0-9-]{8,64}`) or paired device id |
| `concert_id` | text | no FK: history outlives the concert |
| `artist`, `title`, `concert_date` | text, nullable | copied from the catalog when stored (label when the concert is gone) |
| `started_at`, `ended_at` | timestamp | ISO UTC; `ended_at ≥ started_at` |
| `played_seconds` | real | ≥ 30 (shorter viewings are never sent) |
| `furthest_seconds` | real | ≥ 0, position across the playlist |
| `duration_seconds` | real, nullable | concert length when known |
| `finished` | bool | reached the 90% rule |
| `source` | text | `nas` or `paired` |

Indexes: `started_at`, `concert_id`. Exported in backups (optional table), wiped from the published copy.

### `watch_session_song` — songs reached in a viewing (new)

| Column | Type | Rules |
|---|---|---|
| `session_id` | text FK → `watch_session.id` ON DELETE CASCADE | |
| `position` | integer | song number in the setlist (1-based) |
| `title` | text | as shown |
| `song_key` | text | `songKey(title)` (contracts/song-key.md); songs that are not songs are not stored |

PK (`session_id`, `position`). Index `song_key`.

### Derived per concert (snapshot + `GET /index`)

- `playCount`: number of stored viewings of the concert.
- `lastPlayedAt`: newest `ended_at`.

## TV

### `files/sessions.json` — own viewings

```json
[{ "id": "uuid", "concertId": "…", "startedAt": "…", "endedAt": "…", "played": 1834.0, "furthest": 2010.5,
   "duration": 5230.0, "finished": false, "songs": [{ "n": 1, "title": "Summer of '69" }], "delivered": false }]
```

Keeps the newest 500; undelivered ones are never dropped below 2,000 entries (edge case: weeks offline).
Delivered → (NAS) `manifest.merged[deviceId] ≥ endedAt`, (paired) id echoed by `POST /sessions`.

### `CatalogIndex` (in memory)

- Concert: id, artist, title, date, venue, city, playCount, lastPlayedAt, songs[(fileIndex, start, end, title, key)].
- Suggestion entry: kind (`artist|song|venue|city|year`), label, tokens, concertIds (songs: occurrences).
- Built from the snapshot catalog (NAS mode) or `files/index.json` (paired); rebuilt when the version changes.

### Settings (DataStore)

- `watch_next_enabled`: boolean, default true (FR-015).

### Watch Next entry (system TV provider)

- internalProviderId = concert id; type CONTINUE; title, description (artist · date · venue), poster
  `content://app.concertvault.tv.art/<concertId>.jpg`, durationMillis, lastPlaybackPositionMillis,
  lastEngagementTimeUtcMillis, intent `concertvault://play/<concertId>`.

## State transitions

- Viewing: *open* (tracker running) → *closed* (screen left / ended; dropped if < 30 s played) →
  *stored on TV, undelivered* → *delivered* → (Mac) *stored* → (owner clears history) *deleted*.
- Watch Next entry: *absent* → *present* (paused/left with progress, not finished) → *updated* (new
  position) → *absent* (finished, Start over, removed from catalog, setting off).

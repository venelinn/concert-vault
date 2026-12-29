# Data model: Band members with photos (spec 017)

## New table `band_member`

One row per member of a band (an `artist_lookup` row). Public facts from MusicBrainz and Wikidata. They're
written only by the online fetch, exported in backups, and kept in the published copy.

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | uuid | no | PK. Also the photo's id in `/art/<id>/<size>` and its cache key (research M5, M11). Kept across refreshes. |
| `artist_key` | text | no | FK → `artist_lookup.artist_key`, `ON DELETE CASCADE`. |
| `musicbrainz_id` | text | no | The person's MBID. Unique per band: `UNIQUE (artist_key, musicbrainz_id)`. |
| `wikidata_id` | text | yes | `Q…`, from the SPARQL lookup (M2). |
| `name` | text | no | As MusicBrainz names the person in this band. |
| `roles` | json | no | `string[]`: instrument/role attributes in MusicBrainz order, without `"original"`. Default `'[]'`. |
| `founder` | integer (bool) | no | MusicBrainz attribute `original` on any span. Default `0`. |
| `spans` | json | no | `{ begin: string \| null, end: string \| null, ended: boolean }[]`, each date `YYYY`, `YYYY-MM` or `YYYY-MM-DD`. At least one. |
| `sort_order` | integer | no | The M7 order (founders, earliest begin, name), stored so readers don't re-sort. |
| `photo_source` | text | yes | Where the photo comes from: a decoded Commons file name (Wikidata P18, M3); `wikipedia:<file>` (Wikipedia lead photo, M15); `wikipedia:` (asked, none); `manual` (owner's upload, M16); `none` (owner removed it, M16). Fetches never replace `manual` / `none`. |
| `photo_cache_key` | text | yes | Cached `portrait` image (sm/lg webp). Always equal to `id` when set; NULL = no photo. |
| `photo_width` | integer | yes | Source size. |
| `photo_height` | integer | yes | |
| `photo_placeholder` | text | yes | Tiny blurred webp data URL. |
| `photo_color` | text | yes | The photo's dominant colour (the image's fill while it loads). The initials circle's tint comes from the name instead (`toneOf`). |
| `fetched_at` | timestamp | no | |

Index: `band_member_artist (artist_key)`.

Rules:

- **Upsert on refresh**: a members fetch for a band upserts on `(artist_key, musicbrainz_id)` in one
  transaction. A kept member keeps its `id`, and its photo when `photo_source` is unchanged (no download).
  Members no longer listed are deleted, with their cached photos. **Re-identifying** the band is a full
  replace instead: all its rows and photos go first (FR-005).
- Photos are fetched for every member with a P18 image, up to 40 per band (M8). The 12-member limit applies
  only to what a row shows (FR-010).
- Photo URL version: `versionOf(photo_placeholder)`, as for other artwork.
- `getArtwork(db, id)` falls back to `band_member` (after `artwork` and `show_artwork`) and returns
  `{ role: "portrait", origin: "online", cache_key: photo_cache_key, … }` when `photo_cache_key` is set.

## Changed table `artist_lookup`

| Column | Type | Null | Notes |
|---|---|---|---|
| `members_checked_at` | timestamp | yes | When members were last fetched (success or "no members"). NULL = due (backfill, M8). Added via `ADDED_COLUMNS`. |

Cleared (set to NULL) when the band is re-identified, when a forced refresh runs for the band, and by the
cache repair when one of its member photos is missing (M9).

## Derived (not stored)

```ts
// src/lib/members/lineup.ts
type Span = { begin: string | null; end: string | null; ended: boolean }
type Member = { id: string; name: string; roles: string[]; founder: boolean; spans: Span[]; sortOrder: number; photo: ArtworkView | null }

lineupFor(members: Member[], concertDate: string | null):
  { kind: "lineup" | "current"; members: Member[] } | { kind: "none" }

bandMembers(members: Member[]): { current: Member[]; former: (Member & { years: string })[] }
```

- `current` = has a span with `end == null && !ended`.
- `years` = spans joined: `"1982–1995"`, `"1980–1995, 2005–"`; a missing begin shows as `"?"`.
- Rows show the first 12 members; `more = total − 12` when larger.

## Backup and parity

- `band_member` joins `EXPORTED_TABLES` and `OPTIONAL_TABLES` (`src/lib/backup/format.ts`).
- `db/postgres/schema.sql` gets the same table and the new column (R14 parity test).
- `src/lib/publish/sanitize.ts`: no change (public facts stay).

# Contract: viewings (sessions) and the TV catalog index

Additive to spec 003 `contracts/nas-snapshot.md` (format stays 1) and spec 002 `contracts/tv-api.md` (v1).

## Session object

```json
{
  "id": "6f1c…-uuid",
  "concertId": "…",
  "startedAt": "2026-12-09T20:01:00.000Z",
  "endedAt": "2026-12-09T21:30:12.000Z",
  "played": 4810.5,
  "furthest": 5120.0,
  "duration": 5230.0,
  "finished": true,
  "songs": [{ "n": 1, "title": "Summer of '69" }, { "n": 2, "title": "Run to You" }]
}
```

- `id` UUID; `played` ≥ 30; `furthest` ≥ 0; `duration` null when unknown; `songs` ≤ 200, `n` ≥ 1,
  `title` ≤ 200 chars. Invalid sessions are skipped (and counted in the merge report), never fatal.

## NAS: `viewing/<deviceId>.json`

A change of kind `session` carries the session object under `session`, with `at` = `endedAt`:

```json
{ "concertId": "…", "kind": "session", "at": "2026-12-09T21:30:12.000Z", "session": { …Session } }
```

- Merge (Mac): store with `INSERT OR IGNORE` by id, independent of newest-wins rules; unknown concert ids
  are still stored (labels from the catalog when known). Advances `merged_through` like other changes.
- The TV drops session changes at or before `manifest.merged[deviceId]`, and marks them delivered.

## Snapshot catalog additions (`ConcertNas`)

- `playCount: number` (0 when never), `lastPlayedAt: string | null`.

## TV API v1 additions (paired)

### `POST /sessions`

Request `{ "sessions": Session[] }` (≤ 50). `200 { "stored": ["<id>", …] }` lists every id the Mac now holds
(new or already there). `400 { "error": "invalidRequest" }` when the body is not that shape.

### `GET /index`

`200` with `ETag`; `If-None-Match` → `304`.

```json
{
  "version": "<etag>",
  "concerts": [{
    "id": "…", "artist": "…", "title": "…", "date": "1994-11-18", "venue": "…", "city": "…",
    "poster": "art/<id>/sm?v=…", "playCount": 3, "lastPlayedAt": "…",
    "songs": [{ "f": 0, "s": 0.0, "e": 241.3, "t": "Summer of '69" }]
  }]
}
```

- `songs`: from named chapters or one-file-per-song titles (same rules as `src/lib/setlist.ts`); `f` file
  index in the playlist, `s`/`e` start/end seconds (`e` null when unknown).
- Screensaver fields (spec 008, additive): `ambient` (large backdrop URL `art/<id>/lg?v=…`, only when
  `isAmbientBackdrop` passes, else null), `logo`, `sound` (sound filter tags) and `audioCodec` (the
  first file's codec as ffprobe names it), `quality` (picture tier `4K` / `HD` / `SD`, as on the
  cards; null when unknown).
- Never: paths, source names, notes, keys (spec 002 FR-010).

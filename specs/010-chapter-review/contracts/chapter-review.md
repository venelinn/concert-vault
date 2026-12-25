# Contract: chapters review

Additive to spec 002 `contracts/tv-api.md` (v1) and spec 003 `contracts/nas-snapshot.md` (format stays 1).

## TV API v1 (paired)

### `PUT /review/:concertId`

Body (optional): `{ "reason": "sound", "positionSeconds": 65.2, "song": "Livin' on a Prayer", "detail": "MKV h264 · … · at 1:05" }`.
Flags the concert for `reason` (one of `chapters`, `playback`, `sound`, `picture`, `subtitles`, `info`; none =
`chapters`, as older TVs send), beside reasons already there. `detail` is what the player saw (≤ 400 chars).
The device's paired name is stored as the TV. `204`; `404 notFound` for an unknown concert; `400
invalidRequest` for a body that isn't JSON.

### `DELETE /review/:concertId[?reason=sound]`

Takes that reason off; the flag goes when none is left. No `reason`: the whole flag. Idempotent, `204`.

### `GET /concerts/:id`

Adds `chaptersFlagged: boolean` (the `chapters` reason, for older TVs) and `flags: string[]` (the reasons).

## NAS

- Snapshot `ConcertNas` adds `chaptersFlagged: boolean` and `flags: string[]` (from `ConcertDetail`).
- Viewing file change kind `review`:

```json
{ "concertId": "…", "kind": "review", "review": true, "position": 65.231, "song": "Livin' on a Prayer", "at": "…" }
```

Optional `reason` and `detail` as in the PUT body. `review: false` takes that reason off (no position or
song). The TV keeps the newest `review` change per concert and reason, and shows it until the Mac has merged it.

- Merge on the Mac: apply only when `at` is newer than `viewing_removal.review_removed_at`, and newer than
  the stored `flagged_at` unless it adds a reason the flag doesn't have yet. The TV's name comes from the viewing file's `name`.

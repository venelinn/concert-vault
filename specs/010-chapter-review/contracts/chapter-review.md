# Contract: chapters review

Additive to spec 002 `contracts/tv-api.md` (v1) and spec 003 `contracts/nas-snapshot.md` (format stays 1).

## TV API v1 (paired)

### `PUT /review/:concertId`

Body (optional): `{ "positionSeconds": 65.2, "song": "Livin' on a Prayer" }`. Flags the concert. The
device's paired name is stored as the TV. `204`; `404 notFound` for an unknown concert; `400
invalidRequest` for a body that isn't JSON.

### `DELETE /review/:concertId`

Unflags (idempotent). `204`.

### `GET /concerts/:id`

Adds `chaptersFlagged: boolean`.

## NAS

- Snapshot `ConcertNas` adds `chaptersFlagged: boolean` (from `ConcertDetail`).
- Viewing file change kind `review`:

```json
{ "concertId": "…", "kind": "review", "review": true, "position": 65.231, "song": "Livin' on a Prayer", "at": "…" }
```

`review: false` unflags (no position or song). The TV keeps only the newest `review` change per concert
and shows it until the Mac has merged it.

- Merge on the Mac: apply only when `at` is newer than the stored `flagged_at` and than
  `viewing_removal.review_removed_at`. The TV's name comes from the viewing file's `name`.

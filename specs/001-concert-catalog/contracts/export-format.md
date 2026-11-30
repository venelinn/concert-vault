# Contract: Export File Format (version 1)

The export is a UTF-8, pretty-printed (2-space) JSON file. It must be readable in a text editor
(FR-029) and contain everything needed to rebuild the catalog (Principle IV). Every record keeps
its UUID (FR-031). For the Postgres export, see [postgres-export.md](./postgres-export.md).

> **Amended 2026-11-29**: the body is one array of rows per table, generated from
> `src/lib/db/schema.ts`. That makes it complete by construction as the schema grows, and it maps
> 1:1 onto the Postgres tables ([postgres-export.md](./postgres-export.md)). Column names are the
> database names; booleans are `true`/`false`; JSON columns are embedded as JSON.

```json
{
  "formatVersion": 1,
  "app": "concert-vault",
  "exportedAt": "2026-11-29T10:00:00.000Z",
  "tables": {
    "setting":      [{ "key": "online_artwork", "value": true, "updated_at": "…" }],
    "source":       [{ "id": "6f1c…", "name": "Internal", "path": "/Users/me/Music/Concerts", "added_at": "…", "last_synced_at": "…", "write_sidecars": false }],
    "artist_lookup":[{ "artist_key": "radiohead", "id": "5e0f…", "display_name": "Radiohead", "state": "matched", "pinned": false, "genre": "Alternative", "…": "…" }],
    "concert":      [{ "id": "0d2b…", "source_id": "6f1c…", "rel_path": "Radiohead - 1997-06-28 - Glastonbury", "scanned_artist": "Radiohead", "venue_override": "Pyramid Stage", "notes": "Best Paranoid Android.", "poster_artwork_id": "c771…", "quality": { "resolution": "1080p" }, "…": "…" }],
    "media_file":   [{ "id": "91aa…", "concert_id": "0d2b…", "rel_path": "Radiohead - 1997-06-28 - Glastonbury/01 Lucky.flac", "…": "…" }],
    "artwork":      [{ "id": "c771…", "concert_id": "0d2b…", "artist_key": null, "origin": "folder", "role": "poster", "placeholder": "data:image/webp;base64,…", "…": "…" }],
    "sidecar_file": [],
    "duplicate_dismissal": []
  }
}
```

Rules:

- All `id`, `sourceId`, `concertId` and `*ArtworkId` values are UUIDs, kept exactly on import.
- `overrides` contains only the fields the owner corrected. It is `{}` when there are none.
- `scanned` fields are `null` when unknown. Dates use the formats in the data model.
- `artwork` records describe images, but the image files aren't included (they live in the app's
  artwork folder). After an import, any artwork whose cached files are missing is recreated by the
  next sync for local origins, or by the next fetch for online ones. Until then, the next
  automatic choice is shown.
- On import, `formatVersion` must be `1`. A file with an unknown version is rejected, and
  nothing changes.
- On import, the whole file is rejected (and nothing changes) if any of these fail:
  - all ids are valid, unique UUIDs;
  - source paths are absolute, and no two source paths overlap (FR-006);
  - every reference (`sourceId`, `concertId`, `posterArtworkId`, `backdropArtworkId`,
    `members[].sourceId`) points to a record in the file;
  - (`sourceId`, `relPath`) pairs are unique, and every `relPath` is relative (no leading `/`, no
    `..` segments);
  - at most one concert per duplicate group has `preferred: true`;
  - each artwork has exactly one of `concertId` and `artistKey`.
- Importing doesn't touch any source folder. Sources whose paths don't exist on this machine are
  shown as offline until they are relocated (FR-005).
- Sync history isn't exported, and neither is the TMDb key (`setting.tmdb_api_key`); an import
  keeps the key already on this machine.
- Every column must be known, typed correctly, and unique where the schema says so; dates use the
  data-model formats; notes are at most 100,000 characters.

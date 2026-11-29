# Contract: Export File Format (version 1)

The export is a UTF-8, pretty-printed (2-space) JSON file. It must be readable in a text editor
(FR-029) and contain everything needed to rebuild the catalog (Principle IV). Every record keeps
its UUID (FR-031). For the Postgres export, see [postgres-export.md](./postgres-export.md).

```json
{
  "formatVersion": 1,
  "app": "concert-vault",
  "exportedAt": "2026-11-29T10:00:00.000Z",
  "settings": { "online_artwork": true, "default_view": "grid" },
  "sources": [
    { "id": "6f1c…", "name": "Internal", "path": "/Users/me/Music/Concerts", "addedAt": "2026-11-29T08:00:00.000Z", "lastSyncedAt": "2026-11-29T09:00:00.000Z" },
    { "id": "a93e…", "name": "External A", "path": "/Volumes/External A/Shows", "addedAt": "2026-11-29T08:05:00.000Z", "lastSyncedAt": null }
  ],
  "concerts": [
    {
      "id": "0d2b…",
      "sourceId": "6f1c…",
      "relPath": "Radiohead - 1997-06-28 - Glastonbury, Pilton",
      "kind": "folder",
      "status": "present",
      "addedAt": "2026-11-29T09:00:00.000Z",
      "scanned": { "artist": "Radiohead", "date": "1997-06-28", "venue": "Glastonbury", "city": "Pilton" },
      "overrides": { "venue": "Glastonbury Festival, Pyramid Stage" },
      "format": "FLAC",
      "mediaType": "audio",
      "totalBytes": 734003200,
      "durationSeconds": 6120.5,
      "notes": "Best Paranoid Android.",
      "notesUpdatedAt": "2026-11-29T09:30:00.000Z",
      "preferred": true,
      "posterArtworkId": "c771…",
      "backdropArtworkId": null,
      "files": [
        { "id": "91aa…", "relPath": "Radiohead - 1997-06-28 - Glastonbury, Pilton/01 Lucky.flac", "format": "FLAC", "bytes": 41000000, "durationSeconds": 262.4 }
      ]
    }
  ],
  "artwork": [
    { "id": "c771…", "concertId": "0d2b…", "artistKey": null, "origin": "folder", "role": "poster", "sourceRef": "Radiohead - 1997-06-28 - Glastonbury, Pilton/folder.jpg", "width": 1000, "height": 1500, "dominantColor": "#2b3a55", "rank": 1 }
  ],
  "artistLookups": [
    { "id": "5e0f…", "artistKey": "radiohead", "displayName": "Radiohead", "state": "matched", "providerArtistId": "111239", "lookedUpAt": "2026-11-29T09:40:00.000Z" }
  ],
  "duplicateDismissals": [
    {
      "id": "77b2…",
      "dupKey": "phish|1995-12-31",
      "members": [
        { "sourceId": "6f1c…", "relPath": "Videos/Phish 1995-12-31 MSG.mkv" },
        { "sourceId": "a93e…", "relPath": "Phish/1995-12-31 late show" }
      ],
      "dismissedAt": "2026-11-29T09:45:00.000Z"
    }
  ]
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
- Sync history isn't exported. The `placeholder` field of `artwork` isn't exported either; it is
  rebuilt along with the cached files.

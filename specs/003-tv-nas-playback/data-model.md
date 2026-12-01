# Data Model: TV plays from the NAS without the Mac

## Mac (SQLite, existing store)

### `viewing_removal` (new)

When the owner (on the Mac, or via the Mac route) removes a concert from My list or clears its
progress/watched mark, the Mac records when, so a TV change made earlier can't bring it back (research N6).

| Column | Type | Rules |
|---|---|---|
| `concert_id` | uuid | references `concert.id`, `ON DELETE CASCADE` |
| `kind` | text | `list` or `progress` (watched marks live in `playback_progress`, so `progress` covers them) |
| `removed_at` | timestamp | time of the removal |

Primary key (`concert_id`, `kind`); a newer removal replaces the older one; a later add or progress
update leaves the row (comparison is by time). Not exported, not published (bookkeeping only).

### `nas_device` (new)

TVs seen in the sync folder, for the Mac settings list and the merge watermark.

| Column | Type | Rules |
|---|---|---|
| `id` | text | the TV's device id from its viewing file name (`[A-Za-z0-9-]{8,64}`) |
| `name` | text | from the file, trimmed to 60 chars |
| `merged_through` | timestamp | newest change time merged from this TV |
| `last_change_at` | timestamp | newest change time seen in its file |

Not exported, not published except `merged_through` in the manifest.

### Settings (new keys)

| Key | Type | Default | Meaning |
|---|---|---|---|
| `nas_publish` | boolean | `false` | Publish on/off (FR-001) |
| `nas_sync_folder` | text | empty | absolute path on the Mac to the sync folder; MUST be inside an SMB mount (research N2) |

### Publish status (memory, not stored)

`{ state: "idle" | "publishing" | "error", lastPublishedAt, version, concerts, files, error }`,
shown in Settings (FR-008). Lost on restart; the manifest on the NAS records the last version.

### Existing tables touched

- `watchlist_entry`, `playback_progress`: unchanged columns; removals also write `viewing_removal`;
  merges write them with the change's own time (`added_at` / `updated_at` = the change's `at`).

## Snapshot on the NAS

Defined in [contracts/nas-snapshot.md](./contracts/nas-snapshot.md): **Manifest**, **Catalog**
(concerts as `ConcertDetail` + browse fields, shelves, genres, featured id), **NAS location** per
playable file, immutable **art** and **thumbs** files, and one **Viewing file** per TV.

Validation:
- every `files[].path` in the manifest exists before the manifest is written (FR-006);
- no string in the catalog starts with a Mac path of any source or contains `/Volumes/`, and no key
  named like a secret appears (SC-007, `scan.ts`);
- `location` is `null` for files whose source isn't on an SMB mount.

## TV (app-private storage)

### Connection settings (DataStore)

| Field | Meaning |
|---|---|
| `route` | `nas` or `mac` (FR-016; default `nas` once the NAS is set up) |
| `nasAddress` | e.g. `10.0.1.12` or `nas.local`, optional `:port` (default 5005) |
| `nasUser`, `nasPassword` | the TV's NAS login (masked in the UI, never logged) |
| `syncFolder` | share path of the sync folder, e.g. `ConcertVaultTV` |
| `deviceId` | random id made once, names the viewing file |
| existing spec 002 fields | Mac address, device token, audio mode |

### Local snapshot

`files/nas/current/` (manifest, catalog, art, thumbs) and `files/nas/staging/` while syncing; the switch
is a rename of `staging` to `current` after all files are in (research N4). Sync status (last time,
result, error) is kept beside the settings.

### Viewing log

`files/nas/viewing.json`: changes not yet covered by this TV's watermark (each `{concertId, kind, at,
…}`), uploaded as the TV's viewing file; entries at or before the manifest's watermark for this TV are
dropped after each sync.

## State transitions

- **Publish** (Mac): idle → publishing → idle (or error) per tick or "Update TV copy"; never two at once.
- **Sync** (TV): idle → checking → downloading → switching → idle; any failure → idle with the previous
  copy and an error message.

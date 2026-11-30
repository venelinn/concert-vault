# Contract: Server Interface

The app's only interface is its own UI. The server functions below are its boundary between UI
and data. They are Next.js server actions unless marked as a route. Every function runs on the
owner's machine. None of them make network requests (Principles I and II).

Errors are returned as `{ ok: false, error: string }`, using a message the owner can read. Success
returns `{ ok: true, ... }`.

## Sources

| Function | Input | Output | Notes |
|----------|-------|--------|-------|
| `listFolders` | `path?: string` (default: home directory) | `{ path, parent, folders: string[], shortcuts: string[] }` | Folder browser (research R2). Lists only subfolders and skips hidden ones. `shortcuts` holds the home directory and the entries under `/Volumes`. Read-only. |
| `addSource` | `path: string`, `name?: string` | `{ ok, sourceId }` | Validates the path and the overlap rule (FR-006). An overlap error names the conflicting source. |
| `renameSource` | `id`, `name: string` | `{ ok }` | Validates `source.name`. |
| `relocateSource` | `id`, `path: string` | `{ ok }` | Validates the path and the overlap rule, excluding this source (FR-005). Concerts are kept. |
| `removeSource` | `id`, `confirm?: boolean` | `{ ok }`, or `{ ok, needsConfirm, concerts, withNotes }` | Without `confirm` it only reports what would be lost. With it, it deletes the source's catalog data. Files are never touched. |
| `getSources` | (none) | `[{ id, name, path, online, concerts, lastSyncedAt }]` | FR-011. `online` is checked on each call. |

## Syncing

| Function | Input | Output | Notes |
|----------|-------|--------|-------|
| `startSync` | `sourceId?: string` (UUID) (absent means all sources) | `{ ok, runId }` | Returns an error if a sync is already running or no sources exist (FR-008). An offline source is not an error: it is reported as `offline` in the result. |
| `GET /api/sync/status` (route) | (none) | `{ state, scope, sources: [{ sourceId, name, state, found, added, updated, missing, skipped[] }] }` for the latest run | Polled once a second while `state = running` (research R4). |

## Concerts

Reading the list is done directly in the page's server component through the query module, so
there is no public function for it. Its inputs are defined in [url-state.md](./url-state.md).

| Function | Input | Output | Notes |
|----------|-------|--------|-------|
| `saveNotes` | `id`, `notes: string` | `{ ok, savedAt }` | Called after typing stops for 800 ms and on blur (FR-020). |
| `saveCorrection` | `id`, `field: 'artist' \| 'date' \| 'venue' \| 'city'`, `value: string \| null` | `{ ok }` | `null` or an empty string reverts the field (FR-021). Validates the date format. May change the concert's duplicate group. |
| `removeConcert` | `id` | `{ ok }` | Rejected unless `status = missing` (FR-022). The UI confirms first. |

## Fixing wrong matches (research R15)

| Function | Input | Output | Notes |
|----------|-------|--------|-------|
| `refreshConcert` | `concertId` | `{ ok, changed: [{ field, before, after }] }`, or `{ ok: false, error, needsSourceSync? }` | FR-047. Rejected while the source is offline or the concert is missing. Keeps corrections, notes and choices. |
| `resetCorrections` | `concertId` | `{ ok }` | FR-048. Clears all four `*_override` fields in one write. The UI confirms first. |
| `previewArtistRename` / `renameArtist` | `fromArtistKey`, `to: string` | `{ ok, count }` | FR-049. The preview returns the count only. Renaming applies `artist_override` to every matching concert in one transaction. |
| `searchArtistCandidates` | `artistKey`, `query: string` | `{ ok, candidates: [{ musicbrainzId, name, disambiguation, country, lifeSpan, type }] }` | FR-044. At most 10. Rejected unless `online_artwork` is on. Sends only `query`. |
| `GET /api/artist-candidate-image?mbid=` (route) | a MusicBrainz id | `{ thumbUrl? }` (proxied, then cached as a temporary preview) | Loaded one at a time for the visible candidates. Sends only the id. |
| `pickArtistCandidate` | `artistKey`, `musicbrainzId \| null` | `{ ok }` | FR-045. With an id, it fetches the images for that id, replaces the artist's online artwork and pins it. With `null` ("None of these"), it removes the online artwork, sets `no_match` and pins it. |
| `unpinArtist` | `artistKey` | `{ ok }` | Allows automatic lookup again. |
| `uploadArtwork` | form: `concertId`, `file`, one `role` per use (`poster`, `backdrop`) | `{ ok }` | FR-046, FR-072. An image of at most 4 MB (`src/lib/upload-limits.ts`, also checked in the browser), stored as `origin = manual` for each use, its original kept, and put in use. |
| `artworkFromUrl` | `concertId`, `roles`, `url: string` | `{ ok }` | FR-046, FR-072. `http(s)` only, image content types only, 15-second timeout. Downloaded once. |
| `reuseArtwork` | `concertId`, `artworkId`, `role` | `{ ok }` | FR-072. Crops one of your images again for the other use (from its kept original, else its largest cached size) and puts it in use. |
| `onlineArtworkOptions` | `concertId` | `{ ok, posters, backdrops, notes }` | FR-072. On request only. TMDb images of the matched film, fanart.tv images of the identified band (and its album cover for a MusicBrainz release match). Sends only ids. `notes` say why a source had nothing (no key, not identified, failed). |
| `pickOnlineArtwork` | `concertId`, `url`, `role` | `{ ok }` | FR-072. Known artwork hosts only. Downloads, fits and puts the image in use, keeping other online images. |
| `listBandArtwork` / `chooseBandArtwork` / `uploadBandArtwork` / `removeBandArtwork` | `artistKey`, `use` (`photo`, `backdrop`), … | `{ ok }` | FR-073 (`src/actions/band-art.ts`). Picks are stored in `artist_lookup.photo_artwork_id` / `backdrop_artwork_id`. |
| `saveFanartKey` | `key` | `{ ok }` | FR-071. Checked against fanart.tv with a fixed public artist id first. |
| `removeArtwork` | `artworkId` | `{ ok }` | Only for `manual` artwork. Removes the record and its cached files. |

## Duplicates

The groups are read directly in the `/duplicates` server component through the query module.

| Function | Input | Output | Notes |
|----------|-------|--------|-------|
| `setPreferred` | `concertId` (UUID), `preferred: boolean` | `{ ok }` | Setting it clears the flag on the other members of the same group. Rejected if the concert isn't in a duplicate group (FR-025). |
| `dismissGroup` | `dupKey` | `{ ok }` | Stores the group's current members signature (FR-026, research R10). |
| `undismissGroup` | `dupKey` | `{ ok }` | Deletes the dismissal rows for that key. |

## Artwork and settings

| Function | Input | Output | Notes |
|----------|-------|--------|-------|
| `GET /art/[id]/[size]` (route) | artwork UUID; `size` is `sm` or `lg` | A `image/webp` file with `Cache-Control: public, max-age=31536000, immutable` | Served from `<data dir>/artwork/` only. 404 if missing, and the UI then falls back to the next choice (research R11). |
| `getSettings` / `saveSetting` | `key`, `value` | `{ ok }` | Only the keys listed in data-model.md `setting`. |
| `fetchArtistImages` | `artistKey?: string` (absent means all artists without a lookup) | `{ ok, jobId }` | Rejected unless `online_artwork` is on. Runs in the background, one artist per second (research R12). Only artist names leave the machine. |
| `GET /api/artwork/status` (route) | (none) | `{ state, done, total, current, matched, noMatch, errors[] }` | Polled while a fetch is running. |
| `rejectArtistMatch` | `artistKey` | `{ ok }` | Deletes that artist's online artwork, and sets `artist_lookup.state = rejected` (FR-036). |
| `chooseArtwork` | `concertId`, `role: 'poster' \| 'backdrop'`, `artworkId: string \| null` | `{ ok }` | `null` returns to the automatic choice. Validates ownership (data-model.md `concert.poster_artwork_id`). |
| `getFfmpegStatus` | (none) | `{ available, version? }` | For the one-time "video frames unavailable" notice. |

## Backup and portability

| Function | Input | Output | Notes |
|----------|-------|--------|-------|
| `GET /api/export` (route) | (none) | A download of `concert-vault-export-YYYY-MM-DD.json` | Uses [export-format.md](./export-format.md) (FR-029). |
| `GET /api/export/postgres` (route) | (none) | A download of `concert-vault-postgres-YYYY-MM-DD.sql` | Uses [postgres-export.md](./postgres-export.md) (FR-032). |
| `importCatalog` | the uploaded file, `confirm?: boolean` | `{ ok, sources, concerts }` or a validation error | Without `confirm` it validates only and reports counts. With it, it replaces the catalog in one transaction (FR-030). |

# Contract: TV API v1

Served by Concert Vault on the Mac at `http://<mac-address>:<port>/api/tv/v1`. From other devices it
answers only while **TV access** is on (research T1); otherwise every LAN request gets `404`.

## Conventions

- **Auth**: every endpoint except `info` and `pair` requires `Authorization: Bearer <token>`.
  Missing/invalid/revoked → `401 { "error": "unauthorized" }`.
- **JSON**: UTF-8, camelCase. Errors: `{ "error": "<code>" }`.
- **Never present** in any response: absolute or relative file paths, source names, source ids,
  notes, API keys (FR-010).
- **Artwork URLs** are relative to the API base: `art/<artworkId>/<sm|lg>`.
- **Version**: a breaking change means `/api/tv/v2`; additive fields don't.

## Types

```ts
type ConcertSummary = {
  id: string
  artist: string | null
  title: string | null        // matched title, if any
  date: string | null         // ISO partial: "1994", "1994-11", "1994-11-18"
  venue: string | null
  city: string | null
  mediaType: "audio" | "video"
  available: boolean          // false when the concert's files are missing / source offline
  quality: "4K" | "HD" | "SD" | null
  durationSeconds: number | null
  poster: string | null       // "art/<id>/sm?v=<version>"
  backdrop: string | null     // "art/<id>/lg?v=…" — the immersive home shows it behind the focused card
  logo: string | null         // the band's transparent logo ("art/<id>/lg?v=…"), if one was found
  color: string | null        // the poster's main colour ("#2b3a55"), for tinting while images load
  inMyList: boolean
  progress: { playedSeconds: number; durationSeconds: number | null; watched: boolean } | null
}

type Shelf = { id: string; title: string; items: ConcertSummary[] }  // title already in English

type PlayableFile = {
  id: string
  url: string                 // "media/<fileId>"
  durationSeconds: number | null
  container: string           // "MKV", "MP4", "M2TS", …
  videoCodec: string | null
  audioCodec: string | null
  audioChannels: number | null
  title: string | null        // the song, when a concert is one file per song (cleaned name, never a path)
  chapters: { start: number; title: string }[]  // songs inside the file; named chapters only
}

type ConcertDetail = ConcertSummary & {
  plot: string | null
  formatLabel: string         // e.g. "MKV · H.264 · DTS 5.1"
  playlist: PlayableFile[]    // research T4: natural order, or the Blu-ray main feature
  resume: { fileId: string; positionSeconds: number } | null
  extras: PlayableFile[]      // spec 001 FR-002 rule 3a: the "Extras"/"Bonus" files, each played alone
                              // (title = cleaned file name); never in `playlist`, no progress recorded
  film: boolean               // spec 013 documentary/film; spec 014: its subtitles may come on by default
  home: boolean               // spec 018 home video: never in /browse unless searched; additive (absent = false)
  members: TvMembers | null   // spec 017: the band's lineup on the concert's date (TV 0.16.0);
                              // specs/017-band-members/contracts/members.md
}
```

## Endpoints

### `GET /info` — no auth

`200 { "app": "concert-vault", "api": 1 }`

### `POST /pair` — no auth

Request `{ "code": "123456", "deviceName": "Chromecast living room" }`

- `200 { "deviceId": "<uuid>", "token": "<base64url>" }` — the code is consumed.
- `400 { "error": "invalidRequest" }` — missing fields / name not 1–60 chars.
- `409 { "error": "codeInvalid" }` — wrong, expired or used code (one attempt counted).
- `423 { "error": "tooManyAttempts" }` — code invalidated after 5 wrong attempts; generate a new one.

### `GET /home`

`200 { "featured": ConcertDetail | null, "featuredList": ConcertDetail[], "shelves": Shelf[] }` — shelves
in order: Continue watching, My list, then the web home's shelves; empty shelves omitted. ≤ 24 items per
shelf. `featuredList` (spec 009 FR-012): the hero's concerts of the day, up to 4, the same as the web's;
`featured` is its first (kept for older app versions).

### `GET /catalog?q=&sort=&dir=&list=1&page=`

Same meaning as the web catalog URL state (contracts/url-state.md of spec 001 + `list`); grouping is
always off.
`200 { "items": ConcertSummary[], "total": number, "page": number, "pageCount": number }`

`GET /catalog?ids=a,b,c` (spec 007): the cards of those concerts, in the order asked, unknown ids
left out, at most 200; `page` and `pageCount` are 1. The TV's own search index finds the ids (songs
included) and this fills in the cards. Other parameters are ignored.

### `GET /browse?genre=&quality=&sound=&decade=&type=&sort=&dir=&list=1&group=0`

The TV's Concerts tab: the whole filtered catalog (same filters and sort as the web catalog URL
state: `genre`, `quality` (`4k` `fhd` `hd` `sd`), `sound` and `decade` repeat, any of them within a
field, all fields together; `type` is `concert` or `film`) as rails. Grouped (default; never with
`list=1`): one rail per band in order of the band's first concert, `title` = the band's name.
`group=0`: untitled rows of 7 in sort order.
`200 { "genres": { "genre", "count" }[], "sounds": { "sound", "count" }[], "qualities": { "quality", "count" }[], "decades": { "decade", "count" }[], "types": { "concert", "film" }, "total": number, "rails": Shelf[] }`
(counts are over the whole catalog, as in the web's Filters panel; `qualities`, `decades`, `types` added
for the TV's Filters panel, absent from older Macs).

### `GET /concerts/:id`

`200 ConcertDetail` · `404 { "error": "notFound" }`

### `PUT /watchlist/:concertId` · `DELETE /watchlist/:concertId`

Idempotent. `204` · `404 { "error": "notFound" }` (unknown concert).

### `GET /playlists` (spec 011)

`{ playlists: Playlist[] }`: the owner's playlists, most recently changed first, then the collections
the owner chose to show (spec 012): `auto: true`, a slug id (`documentary`, `series-mtv-unplugged`…),
`category` (`documentary` | `series` | `festival` | `venue` | `decade`), whole-concert items oldest
show first, and a fixed `updatedAt`. Collections are read-only; `PUT` refuses their ids. Song lists
(spec 012 phase 2) come first among them, with `category` `song` | `guest`, song items and their own
`updatedAt`; they are deleted through `PUT /song-lists/:id`.


TV shows (spec 013) follow the collections as read-only playlists: `id` "show-<uuid>", `category` "show",
`auto: true`, `description` the show's plot, items in episode order with `season`, `episode`,
`episodeName` and `episodePlot`. Older TV apps show them as collections. The NAS copy carries them the
same way. The TV's Documentaries tab is these shows plus `GET /browse?type=film&group=0` minus their
episodes; Concerts (`/browse` without `type`) leaves documentaries out (spec 013).
### `GET /stats?days=7|30|180` (TV 0.9.0)

The stats screen: `{ days, seconds, viewings, concerts, artists, songs, concertSeconds, filmSeconds,
busiestDay (0 = Monday), busiestHours [from, to), averageSeconds, heat (7 × 24 seconds by weekday and
starting hour, the Mac's local time), top }`; `top` is up to 5 bands watched most: `{ artistKey, name,
seconds, share (0–100), genre, backdrop, concertIds, posters }` (art URLs as elsewhere). From every TV's
viewings (`watch_session`). Other `days` values answer the 30-day stats.

### `PUT /song-lists/:id` (spec 012 phase 2)

`{ id, kind: "song" | "guest", value, name, createdAt?, updatedAt, deletedAt? }`: a smart playlist saved
from a song search ("Every Comfortably Numb": the song key; "Songs with Richie Sambora": the guest's
tidied name), or its deletion. `id` must be `<kind>-<value with spaces as dashes>`. Newest wins; the Mac
fills it from the chapters. Answers `{ applied, songList }`.
`Playlist = { id, name, description?, createdAt?, updatedAt, deletedAt?, auto, category?, items: PlaylistItem[] }`,
`PlaylistItem = { concertId, fileId?, songKey?, title?, start?, seconds?, addedAt? }`: a whole concert
when it has no song fields, else one song (file id, song key, title and start as saved; the TV finds the
chapter again by song key, then by start ±3 s, and plays from 1.5 s before it).

### `PUT /playlists/:id` (spec 011)

Body: the whole playlist as the TV has it (create, replace, or delete with `deletedAt`). Applied when it
is newer than the Mac's last change or deletion of that playlist. Answers `{ applied, playlist }`
(`playlist` null when deleted); 400 `invalidRequest` when the body isn't a playlist with this id.

### `PUT /progress/:concertId`

Request `{ "fileId": "<uuid>", "positionSeconds": 812.4, "playedSeconds": 812.4, "durationSeconds": 7260 }`
`200 { "watched": boolean }` — the server applies the 90% rule (data-model.md).
`400 { "error": "invalidRequest" }` · `404 { "error": "notFound" }`

### `DELETE /progress/:concertId`

"Start over" / "Mark unwatched": clears progress and watched. `204`.

### `POST /progress/:concertId/watched`

"Mark watched" without playing. `204`.

### `GET|HEAD /media/:fileId`

Streams the file unchanged (research T3).

- No `Range` → `200`, full body, `Accept-Ranges: bytes`, `Content-Length`.
- `Range: bytes=a-b` / `bytes=a-` / `bytes=-n` → `206` with `Content-Range: bytes a-b/size`.
- Unsatisfiable range → `416` with `Content-Range: bytes */size`.
- File missing / source offline → `404 { "error": "unavailable" }`.
- Keeps the Mac awake while streaming (research T10).

### `GET /art/:artworkId/:size`

`size` ∈ `sm`, `lg`. Same bytes and caching as the web app's `/art/[id]/[size]`. `404` if unknown.

### ~~`GET /thumbs/:fileId?t=<second>`~~ (removed 2026-12-17)

Song preview frames are gone: the concert page's setlist is text only (Cards, Pills or Timeline, a TV
setting), so the Mac no longer makes frames with ffmpeg.

### Dev only (playback test, removed when the TV browse screens ship in US3)

`GET /dev/samples` with a paired device's token, only when `NODE_ENV !== "production"`
(the Phase 0 dev token is gone since pairing shipped): `200 { "items": ConcertDetail[] }` — one concert per
container × video codec × audio codec combination present in the library.

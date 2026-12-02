# Research: Google TV App and Watch List

Decisions for spec 002. Each: **Decision**, **Rationale**, **Alternatives considered**. External facts
checked on 2026-11-30; versions are re-pinned at scaffold time (T-tasks), not here.

## T1 — Keep the web UI off the LAN while the TV API is on it

**Decision**: Replace `next start` with a small custom server (`server.ts`, run with Node type
stripping) that creates the Next.js request handler in the same process and listens on all
interfaces. For every request it checks `req.socket.remoteAddress`:

- loopback (`127.0.0.1`, `::1`, `::ffff:127.0.0.1`) → everything, as today;
- any other address → only `/api/tv/v1/*`, and only while the `tv_access` setting is on; everything
  else gets `404` with an empty body (the web UI, server actions and `/art` stay local-only).

`pnpm dev` stays on `next dev` (localhost); `pnpm dev:tv` runs the same custom server in dev mode for
testing with the TV.

**Rationale**: `next start -H 0.0.0.0` would expose the whole web app, including server actions, to
anyone on the network. A proxy (`proxy.ts`) cannot see the TCP peer address (Next.js removed
`request.ip`), and the `Host` header is client-controlled. The socket's remote address cannot be
spoofed over TCP. One process, one port (constitution III).

**Alternatives considered**: second Node HTTP server on another port (two servers to keep in step);
`Host`-header check in `proxy.ts` (spoofable); a reverse proxy like Caddy (new moving part).

## T2 — Device authentication

**Decision**: One-time **pairing code** (6 digits, valid 5 minutes, single use, invalidated after 5
wrong attempts) shown in Settings → TV and held in server memory only. A successful
`POST /api/tv/v1/pair` returns a **device token**: 32 random bytes, base64url. Only its SHA-256 hash
is stored (`paired_device.token_hash`); the device sends `Authorization: Bearer <token>` on every
request, including media. Comparison uses `timingSafeEqual` on the hashes. Removing a device deletes
its row, so its token stops working on the next request.

**Rationale**: Simple, no accounts (constitution I), revocable, nothing secret at rest on the Mac. A
6-digit code with 5 attempts and 5-minute expiry is not brute-forceable on a home network.

**Alternatives considered**: QR code (needs a camera on the TV side — wrong direction); mTLS (heavy
for a home tool); a shared password (not revocable per device).

## T3 — Serving media

**Decision**: Route handler `GET /api/tv/v1/media/[fileId]` resolves the media file to an absolute
path with the existing `absoluteTargets` guard (never outside the source root), parses a single
`Range: bytes=a-b` header, and returns `206` with `Content-Range`, `Accept-Ranges: bytes`,
`Content-Length` and a stream from `fs.createReadStream(path, { start, end })` converted with
`Readable.toWeb`. No range → `200` with the whole file. `HEAD` supported. Multi-range → `416`/ignored
(ExoPlayer never sends it). Content-Type by extension (`video/x-matroska`, `video/mp4`, `video/mp2t`,
`audio/*`). Files are opened read-only (constitution IV).

**Rationale**: ExoPlayer's HTTP data source seeks with single byte ranges. Streaming the file as-is
meets FR-011 with no transcoding. The parsing and path guard live in `src/lib/tv/range.ts` and are
unit-tested.

**Alternatives considered**: handling media in the custom server outside Next.js (faster pipe, but
auth logic would be split); HLS segmenting (needs ffmpeg — rejected by FR-011).

## T4 — What plays: playlists and Blu-ray folders

**Decision**: `tvPlaylist(files)` in `src/lib/tv/playlist.ts`: for a Blu-ray folder (`…/BDMV/STREAM/*.m2ts`)
pick the **largest** stream file as the main feature; otherwise all files in natural order (reusing
the existing natural sort from `play/vlc.ts`). The TV plays them as one ExoPlayer playlist.

**Rationale**: The 4 M2TS concerts are the only disc folders; the largest stream is the main title in
practice. Parsing `.mpls` playlists is not worth it for 4 concerts (III).

**Alternatives considered**: MPLS playlist parsing (exact, but complex); concatenating streams.

## T5 — Audio: passthrough vs decoding on the TV

**Decision**: Build the player with `DefaultRenderersFactory` + `EXTENSION_RENDERER_MODE_ON` and the
FFmpeg audio decoder extension. The platform renderer claims a track when the device/receiver can take
it as passthrough; otherwise the FFmpeg renderer decodes it to multichannel PCM, which the receiver
plays over HDMI. Add one TV setting, **Audio output: Automatic / Always decode on TV**, for devices
that report passthrough but play it badly.

**Rationale**: Forum reports (Plex) indicate the **Chromecast with Google TV does not pass through
TrueHD and passes DTS inconsistently**, and the Google TV Streamer is reported as no better for
lossless formats. So on the owner's primary device, decoding on the TV to multichannel PCM is likely
the main path for 138 files, not a fallback. Phase 0 must confirm this on the real receiver.

**Phase 0 outcome (2026-11-30, partial)**: on the owner's CCwGTV + receiver, **DTS 5.1 and Dolby
Digital 5.1 pass through** correctly (receiver shows DTS / Dolby Digital). The device's HDMI audio
policy has no TrueHD, so TrueHD goes through FFmpeg; that path is not tested yet. See
`phase0-results.md`.

Sources: [Plex: CCwGTV and DTS](https://forums.plex.tv/t/chromecast-with-google-tv-and-dts/654622),
[Plex: CCwGTV not passing through DTS 5.1](https://forums.plex.tv/t/chromecast-with-google-tv-4k-not-passing-through-dts-5-1/826037/3),
[AFTVnews: Google TV Streamer lacks TrueHD/DTS-HD passthrough](https://www.aftvnews.com/google-tv-streamer-does-not-support-dolby-truehd-dts-hd-or-dtsx-audio-passthrough/).

**Alternatives considered**: passthrough only (fails on this device); decoding on the Mac (FR-011).

## T6 — Getting the FFmpeg decoder

**Decision**: Use Jellyfin's prebuilt artifact `org.jellyfin.media3:media3-ffmpeg-decoder` from Maven
Central (seen at `1.9.0+1`, built against Media3 1.9.0). **Pin Media3 to the version the decoder
artifact was built for** (the `+N` suffix tracks it), even though newer Media3 exists (1.11.x). It is
GPL-3.0; fine for a personal app that is never distributed.

**Rationale**: Building the official `decoder_ffmpeg` module needs the NDK and an FFmpeg build — a
maintenance cost with no benefit here.

**Alternatives considered**: building `androidx/media` `decoder_ffmpeg` from source (fallback if the
Jellyfin artifact stops tracking Media3); `nextlib-media3ext` (also prebuilt, less widely used).

Sources: [Maven Central: org.jellyfin.media3/media3-ffmpeg-decoder](https://central.sonatype.com/artifact/org.jellyfin.media3/media3-ffmpeg-decoder/),
[Media3 releases](https://developer.android.com/jetpack/androidx/releases/media3).

## T7 — M2TS and Blu-ray PCM

**Decision**: Unknown until Phase 0. Media3's `TsExtractor` handles MPEG-TS; whether it handles the
192-byte Blu-ray packets and the Blu-ray LPCM stream type (`pcm_bluray`, 47 files) could not be
confirmed. Phase 0 tests one of each. If they fail: those 4 concerts show "Can't play on TV — play on
the Mac", which is within SC-002's 95% target. A later fix (lossless remux on the Mac) would need its
own justification under constitution III.

**Alternatives considered**: deciding now to remux with ffmpeg (premature).

Sources: [Media3 TS extractor package](https://developer.android.com/reference/androidx/media3/extractor/ts/package-summary).

## T8 — TV UI toolkit and versions

**Decision**: Jetpack Compose with **Compose for TV** (`androidx.tv:tv-material` 1.1.0 stable, May
2026) for focus, `Carousel`-free rows (`LazyRow` of `Card`s), immersive backdrop; Navigation Compose;
`media3-ui` `PlayerView` inside `AndroidView` for the player (TV remote controls built in). Images via
Coil 3 with an OkHttp client that adds the bearer token. JSON via kotlinx.serialization over OkHttp.
Settings (address, token, audio mode) in DataStore Preferences (app-private storage).
`minSdk 28` (covers older TVs with Google TV), `targetSdk` = current. Kotlin, AGP and Compose BOM at
the stable versions Android Studio's "Empty TV Activity"-style template picks at scaffold time.

**Rationale**: Google's supported TV toolkit; Leanback is legacy. Few libraries, all mainstream.

Sources: [Compose for TV releases](https://developer.android.com/jetpack/androidx/releases/tv).

**Alternatives considered**: Leanback (legacy, View-based); Retrofit (unneeded for ~8 endpoints);
Ktor client (heavier).

## T9 — Text in the TV app

**Decision**: TV app strings live in `tv/app/src/main/res/values/strings.xml` (Android's translation
file). Content that the Mac already renders (shelf titles like "Recently added") comes from the API as
text produced with the web app's `messages/en.json` via next-intl, so shelf names are defined once.

**Rationale**: FR-019 without inventing a cross-platform i18n pipeline.

## T10 — Keeping the Mac awake

**Decision**: `src/lib/tv/keep-awake.ts` spawns `caffeinate -i` (macOS, `execFile`, no shell) on the
first media request and kills it 2 minutes after the last media request ended (reference-counted with
an idle timer). No-op on other platforms.

**Rationale**: FR-012 with a built-in macOS tool, no dependency.

**Alternatives considered**: telling the owner to change Energy settings (fragile).

## T11 — Watch list and progress storage, export and the published snapshot

**Decision**: Two new tables (data-model.md) declared in `schema.ts`, mirrored in
`db/postgres/schema.sql`. Both join `EXPORTED_TABLES`; import treats them as **optional** so older
backups still import (format version stays 1). `paired_device` is **not** exported (FR-022). The
published snapshot is built from `publishedItems`, which never reads these tables; a test asserts it.
`setting.key` gains `tv_access` (existing rebuild-by-marker mechanism in `REBUILT_TABLES`).

## T12 — Production-mode edits

**Decision**: New server actions `src/actions/watchlist.ts` and `src/actions/progress.ts` do **not**
check `EDITING_ENABLED` (like `play.ts`). CLAUDE.md's dev-only list is unchanged; a note adds the
viewing-data exception (constitution 3.1.0, Owner viewing data).

## T13 — API versioning and errors

**Decision**: Paths are prefixed `/api/tv/v1`. `GET /api/tv/v1/info` (no token) returns
`{ app: "concert-vault", api: 1 }`. The TV app refuses to continue if `api` differs from what it was
built for, with a message to update one side (FR-013). Errors are JSON `{ error: "<code>" }` with
401 (no/invalid token), 403 (TV access off — never reached from LAN because T1 404s first), 404,
409 (pairing code expired/used), 416 (bad range), 423 (too many pairing attempts).

## T14 — Address entry and discovery

**Decision**: The owner types the Mac's address on the TV (`192.168.x.y:3000`). Settings → TV shows
the exact address(es) to type, taken from `os.networkInterfaces()` (non-internal IPv4). mDNS is out of
scope (spec clarification). Advise a DHCP reservation for the Mac in quickstart.

## T15 — Phase 0 (playback test) without pairing

**Decision**: Phase 0 builds the real media route and LAN gate, but authenticates with a **dev-only**
token from `CONCERT_VAULT_TV_DEV_TOKEN` (honoured only when `NODE_ENV !== "production"`), plus a
dev-only `GET /api/tv/v1/dev/samples` returning one concert per codec/container combination present.
The spike TV app is the real `tv/` project with a single list screen + player, which later grows into
the full app. The dev token path is removed when pairing lands.

**Rationale**: Proves SC-002 in ~1 day without building pairing first, and nothing is throwaway.

## T16 — Song (chapter) previews

**Decision**: The Mac grabs one small frame per song on demand, `GET /thumbs/:fileId?t=<second>`, with
the system ffmpeg (fast input seek, 320 px wide JPEG), one grab at a time, cached in
`<data>/thumbs/<fileId>/<second>.jpg`. The TV picks the second (`previewSecond`: up to 15 s into the
song, never past its end) so the same frames are reused. Audio-only files get no preview.

**Rationale**: Reuses the ffmpeg already used for video-frame artwork (R11); media files are only read
(constitution IV); the cache is a plain folder in the data directory (not in the database, so not in
backups or the published copy) and can be deleted at any time. A first setlist costs ~0.5 s per song on the Mac, then nothing.

**Alternatives considered**: Pre-generating previews during the scan (slow scans for a view that's
rarely opened); trick-play from the TV's own decoder (the Chromecast can't decode a second stream
cheaply, and seeking a 20 GB MKV over the network per frame is slow).

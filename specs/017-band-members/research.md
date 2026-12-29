# Research: Band members with photos (spec 017)

Decisions M1–M14. All network checks were made on 2026-12-25 with the app's own User-Agent
(`concert-vault/0.1 (personal media catalog)`).

## M1 — Where members come from

- **Decision**: MusicBrainz `GET /ws/2/artist/<band mbid>?inc=artist-rels&fmt=json`. Keep relations with
  `type == "member of band"` and `direction == "backward"` (the related artist is the member). Each one gives
  the member's MBID and name, `begin` / `end` (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`, either may be missing),
  `ended`, and `attributes` (instruments such as `"lead vocals"` or `"keyboard"`, plus `"original"` for a
  founder). A person with several relations (left and came back) becomes one member with several spans.
  The same response's `type` tells a `Person` (solo artist: no members, FR-006) from a `Group`.
- **Rationale**: it's the only free source with dated membership, and the band's MBID is already stored
  (`artist_lookup.musicbrainz_id`). Checked: Depeche Mode gives Vince Clarke 1980–1981, Andrew Fletcher
  1980–2022-05-26, Dave Gahan 1980– (lead vocals, original), Martin L. Gore 1980–, Alan Wilder 1982–1995-06.
- **Call shape**: one dedicated call per band (1.1 s with the MusicBrainz pace), not folded into
  `bandFromMusicBrainz`. The backfill (M8) has to call for bands whose info isn't refetched anyway, and
  `bandFindByMbid` / `bandFind` reach MusicBrainz through different paths. One small function
  (`musicbrainzMembers`) serves both the new fetch and the backfill. Folding `artist-rels` into the
  existing calls would save about 1 s per newly fetched band, but spread members code over three functions.
- **Alternatives**: TheAudioDB has no members list. Wikidata P527 ("has part") is patchier and has no
  instruments. Discogs needs a token and has no dates.

## M2 — Member photos: finding them

- **Decision**: one Wikidata SPARQL query per band (`query.wikidata.org/sparql`) that maps all the
  members' MBIDs (P434) to their Wikidata item and its image (P18). It sends only MusicBrainz ids.
- **Rationale**: a single request per band instead of two per member (MusicBrainz url-rels at 1.1 s, then
  Wikidata entity JSON). Checked: the three Depeche Mode MBIDs returned Q488994 / Q491583 / Q358567, each
  with a `Special:FilePath` image URL.
- **Alternatives**: per member, the MusicBrainz url-rels → Wikidata entity path that `wikipediaForWikidata`
  already uses (works, but about 3× the calls and the time). TheAudioDB has no member photos. TMDb person
  images would need a name search, which sends names and often finds the wrong person.

## M3 — Member photos: downloading

- **Decision**: SPARQL returns P18 as `http://commons.wikimedia.org/wiki/Special:FilePath/<encoded name>`
  (plain `http`, which `isArtworkHost` refuses). Take the last path segment, URL-decode it, and store the
  decoded file name in `photo_source`. Build the download URL from that name:
  `https://commons.wikimedia.org/wiki/Special:FilePath/<encodeURIComponent(name)>?width=500`, and fetch it through
  `getImage` in `src/lib/online/http.ts`. Add `commons.wikimedia.org`, `upload.wikimedia.org` and
  `thumb.wikimedia.org` to `ARTWORK_HOSTS` (it redirects to `thumb.wikimedia.org/.../500px-…`). Keep the
  250 ms default pace. Don't add contact details to the User-Agent (constitution I).
- **Rationale**: checked with Dave Gahan's portrait: `200 image/jpeg`, 55 KB. 500 px is one of Wikimedia's
  standard thumbnail steps (arbitrary widths are the ones that get throttled), and it's enough for a 480 px
  square.
- **Risk**: if Wikimedia starts refusing the generic User-Agent (403/429), photos fail one by one, members
  show initials (spec edge case), and nothing else breaks.

## M4 — Storage

- **Decision**: a new table `band_member` (one row per member per band), keyed to `artist_lookup` with
  `ON DELETE CASCADE`. Spans and roles are JSON columns (like `media_file.chapters`). The photo's fields
  (`photo_cache_key`, `photo_width`, …) live on the row, following the `show_artwork` precedent of images
  kept outside `artwork`. Add a `members_checked_at` column to `artist_lookup` (in `ADDED_COLUMNS`).
  See data-model.md.
- **Rationale**: `artwork`'s CHECKs (`role IN ('poster','backdrop','logo')`, exactly one of `concert_id` /
  `artist_key`) would force a rebuild of the biggest table (`REBUILT_TABLES`: copy, drop, rename), and its
  queries and pickers (Band images, Backdrop quality, posters) would all have to learn to skip a new role.
  A child table for spans adds a join for a list that's always read whole.
- **Alternatives**: a `role = 'portrait'` row in `artwork` (rejected above). A JSON blob of members on
  `artist_lookup` (no FK cascade for photos, and awkward to serve photos by id).

## M5 — Serving photos

- **Decision**: each member row has its own `id` (UUID), used as the photo id **and** as its cache key
  (`photo_cache_key = id` when there's a photo: the convention `artwork` and `show_artwork` follow, which
  `scripts/publish.ts` relies on, M11). `getArtwork()` in
  `src/lib/artwork/repo.ts` gets one more fallback (`memberPhoto`), after `showArtwork`, that returns the
  member's photo in the `ArtworkRow` shape. That way `/art/[id]/[size]`, the TV's `/api/tv/v1/art/[id]/[size]`,
  `snapshotArt` (NAS) and the publish step serve it unchanged. The version in `?v=` is
  `versionOf(photo_placeholder)`, as for other images, so a new photo for the same member busts caches.
- **Rationale**: no new routes; the same immutable caching rules apply.

## M6 — Image shape

- **Decision**: a new `portrait` role in `src/lib/artwork/process.ts`: square, `sm` 240×240 and `lg`
  480×480. Always `crop` (`fitFor`), with `sharp.strategy.attention` (as posters use) so faces stay in the
  circle. Placeholder 16×16. Add it to `ArtworkRole`, `SIZES` and `SLOT_RATIO` (1).
- **Rationale**: web rows show about 96 px circles (2× = 192), the TV about 176 dp circles: 240 / 480 cover
  both. Commons portraits are mostly taller than wide and the face is near the top: attention crop handles
  that better than centre.

## M7 — The lineup rule

- **Decision**: a pure module `src/lib/members/lineup.ts` (relative imports, `node --test`), given the
  members and the concert's date **at its real precision** (`item.date`: `YYYY`, `YYYY-MM` or `YYYY-MM-DD`,
  not `sort_date`, which pads partial dates):
  - Each date is a range: `1995` covers 1995-01-01 to 1995-12-31, `1995-06` covers the whole of June.
  - A span includes the concert when `span.begin.start ≤ concert.end` and (`span.end` is missing, or
    `span.end.end ≥ concert.start`). It's generous at both edges (spec edge case). A missing begin counts as
    "always". A span that has ended with no end date (MusicBrainz `ended: true`, no `end`) counts as former
    and can't be placed in time.
  - `lineupFor(members, date)` returns `{ kind: "lineup", members }` when the date is known and at least one
    member has a dated span. Otherwise it returns `{ kind: "current", members }`, where current means a span
    with no end that hasn't ended. When nobody is current (the band split up), it returns `kind: "none"` on a
    concert with no date.
  - Order (FR-008): founders (`original`) first, then by their earliest begin, then by name. `bandMembers(members)`
    returns `{ current, former }` in that order, former with their spans formatted ("1982–1995", "1980–1995,
    2005–").
- **Test cases**: Wilder in 1985 but not 2023; Fletcher in 2022-05 but not 2023; Clarke only in 1980–1981; a
  member who rejoined (in during both spans, out between them); `1995` against an end of `1995-06` (in); no
  date → current; band with no current members and no date → none.

## M8 — When members are fetched (and the backfill)

- **Decision**: in the online job (`startOnlineFetch` → `fetchBand`), after band info for a band with a
  MusicBrainz id: fetch its members (M1), its photos (M2, M3), store them, and set `members_checked_at`.
  The job also picks up matched bands with a MusicBrainz id and `members_checked_at IS NULL` (the
  backfill, FR-004) even when their info isn't due for a refetch. Re-identifying a band (`identified`)
  deletes its members (rows and cached photos, FR-005) before fetching the new band's. A forced fetch for
  one concert refreshes that band's members. A refresh **upserts** on `(artist_key, musicbrainz_id)`: a
  kept member keeps its `id` (so photo URLs and NAS file names stay the same) and its photo when
  `photo_source` hasn't changed. Members no longer listed are deleted with their photo files.
- **Cost**: per band, one MusicBrainz call (1.1 s), one SPARQL call, and one photo download per member
  that has a P18 image (250 ms pace), up to a safety ceiling of 40 photos per band (orchestras,
  collectives). The photo cap isn't the row cap: FR-010 limits what a row **shows**. A band with a long
  history (Yes, Deep Purple, Toto) has today's members past the first 12 by founder/join order, and a 2023
  "In this concert" row must still have their photos. A few hundred bands take roughly 15–20 minutes once,
  in the background job that already shows its progress. Later fetches only touch new bands.
- **Failure**: a failed MusicBrainz call leaves `members_checked_at` NULL (tried again next time, after one
  retry 3 s later for a 503). A failed SPARQL call keeps the members without photos and still sets
  `members_checked_at`. A failed photo download keeps the Commons file name in `photo_source`, and every
  online fetch tries those again with no MusicBrainz call (`retryMissingPhotos`). Members whose Wikidata
  entry has no image have no `photo_source` and are never asked for.
- **Found while checking (2026-12-25)**: the first fill on the owner's catalog got 460 photos for 1,509
  members. 449 of the 933 without a photo did have a Commons portrait: Wikimedia answered 429 to the quick run
  of thumbnails at the 250 ms pace. Commons now gets a 1 s gap (`MIN_GAP_MS`), and failed downloads are
  retried as above.

## M9 — Cache repair must know member photos (and show images)

- **Decision**: `repairArtworkCache` (`src/lib/artwork/repair.ts`) builds its "live" set of cache keys from
  `artwork` only, then deletes every other file in the artwork folder. Add `band_member.photo_cache_key`
  **and** `show_artwork.cache_key` to that set. Member rows whose photo file is missing lose their photo
  fields, and their band's `members_checked_at` is cleared, so the next fetch downloads the photo again.
- **Rationale**: `startOnlineFetch` runs the repair first, so without this every member photo would be
  deleted on the next fetch. Show images (spec 013) have that bug today: this fixes it too.

## M10 — TV and NAS

- **Decision**: `ConcertDetail` (TV API and the NAS catalog, which spreads `loadDetail`) gets
  `members: { kind: "lineup" | "current", list: TvMember[], more: number } | null`, where
  `TvMember = { id, name, roles: string[], photo: string | null }` and `photo` is an `artUrl(..., "sm")`.
  `buildCatalog` maps each `photo` through `snapshotArt` (so the NAS copy gets `art/<id>-<v>-sm.webp`, not a
  Mac URL). Kotlin: `ConcertDetail.members` and `ConcertNas.members` default to `null`; both decoders
  already use `ignoreUnknownKeys = true`, so older TVs ignore the field and new TVs read older snapshots.
- **UI**: a new `ui/MembersRow.kt` on the concert screen, below the existing sections: title ("In this
  concert" / "Members"), `LazyRow` of 176 dp circles loaded with Coil (initials on a tinted circle when
  there's no photo), name in the body style, roles muted and truncated with an ellipsis, a scale of 1.08
  on focus (`animateFloatAsState`, as other cards do), and "and N more" as the last tile when `more > 0`.
  Strings in `res/values/strings.xml`.
- **Version**: 0.16.0, `versionCode` 72 (memory: every TV build gets a new version). Check on the device
  with screenshots, the Mac on and off (memory: test on device).

## M11 — Friends copy

- **Decision**: no extra work, **as long as the photo's cache key is the member's id** (M5).
  `scripts/publish.ts` copies the `art/<id>/<size>` files the rendered pages reference
  (`referencedArtwork(out)`) and finds each file with `existingCachePath(id, size)`. It treats the URL id as
  the cache key, which holds for `artwork` and `show_artwork` because both use `cache_key = id`. A test
  checks that a stored member photo's `photo_cache_key` equals its `id`. `sanitize.ts`
  wipes owner viewing data only; `band_member` holds public facts and stays, as `artist_lookup` does (FR-011).
  The published pages render the same component.

## M12 — Backups and schema parity

- **Decision**: add `band_member` to `EXPORTED_TABLES` and `OPTIONAL_TABLES` (`src/lib/backup/format.ts`;
  older backups import with no members). `FORMAT_VERSION` stays at 1. Add the table and the new
  `artist_lookup.members_checked_at` column to `db/postgres/schema.sql` (the R14 parity test). Both schema
  files already have uncommitted changes from other work: edit on top of them and don't commit those
  changes with this feature.

## M13 — Web placement and copy

- **Decision**: a new component `src/components/MembersRow/` (round photo or initials, name, roles; at most
  12, then "and N more"; credit line when any photo shows). The concert page renders it as its own section
  just before "About the band", titled "In this concert" or "Members" by `kind`. The band page
  (`src/app/artists/[slug]/view.tsx`) renders "Members" after the biography: current members, then former
  ones dimmed with years. Published pages use the same component. Copy goes in `messages/en.json` under
  `Band.members.*`. The UI work starts with the `frontend-rules` skill and `modern-web-guidance` searches
  (carousel / scroll row, accessibility) per CLAUDE.md. Rows use a wrapping grid on wide screens and a
  scroll-snap row on narrow ones: no new dependency.

## M14 — Solo artists and odd entries

- **Decision**: when the MusicBrainz `type` is `Person` (or the band has no `member of band` relations),
  store no members and set `members_checked_at`. "Various Artists" concerts have no artist key
  (`src/lib/various.ts`), so they never reach this. Members are matched by MBID, never by name (two people
  with one name stay two people).

## M15 — More member photos (added 2026-12-25)

Measured on the owner's catalog: of 1,513 members, 753 had a photo; 220 had a known Commons portrait that
never downloaded; 252 had a Wikidata item without an image; 301 had no Wikidata item at all (MusicBrainz
links none either).

- **Wikimedia's User-Agent rule**: Wikipedia, Wikidata and Commons answer 429 at once to a User-Agent
  without a contact page; with one, the same request succeeds. That caused most of the 220 lost downloads.
  `http.ts` now sends the project's public repository URL (owner's choice) **to Wikimedia hosts only**;
  every other host keeps the generic User-Agent. Wikipedia's language sites share one pace of 1 s.
- **Wikipedia lead photo** for members whose Wikidata item has no image: the item's sitelinks (English
  first, then up to two others), then `prop=pageimages&pilicense=free` (non-free "fair use" photos are
  never taken). Sends Wikidata ids, and article titles (the members' names) to Wikipedia. About 17 of the
  252 had one. An article's lead photo can show someone else (a "Jeff Jones" article shows the band's
  singer), so it's taken only when its file name carries the member's surname (`fileNamesMember`).
  Stored as `wikipedia:<file>`; `wikipedia:` alone marks "asked, none", asked again only by Update photos.
- **Rejected**: fanart.tv and TheAudioDB by MusicBrainz id (0 of 40 sampled photo-less members); Discogs
  (needs a personal token; its images are licensed for Discogs only); name searches (wrong people).
- Members with no Wikidata item at all can only get the owner's own photo (M16).

## M16 — Member photos on the band page (owner, 2026-12-25)

- **Decision**: a "Member photos" button beside "Band images" (dev only, bands with members) opens a modal
  with every member, current first: the circle, name, roles or years, and where the photo comes from
  (Wikimedia Commons · Wikipedia · Your photo · Removed · No photo · Not downloaded yet).
  - **Update photos** runs MusicBrainz again, retries every missing download, and asks Wikipedia again
    (`updateBandPhotos`).
  - Per member: **add your own photo** (button or drop; the portrait crop; original kept), **remove**
    (initials), and **use the online photo again** (undoes either).
- The owner's choices are `photo_source = 'manual'` / `'none'`: fetches never replace them and they're never
  "missing". A lost upload's file (cache repair) goes back to the online photo.
- Server actions: `src/actions/members.ts`; component `src/components/MemberPhotosModal/`.

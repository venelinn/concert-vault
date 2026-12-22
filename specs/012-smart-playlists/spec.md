# Spec 012: Collections (smart playlists from data)

Status: built (Mac, web, TV 0.7.0), 2026-12-21; phase 2 (song searches) built in TV 0.8.0. Builds on spec 011.
Replaces the first draft (a rules editor): the owner asked for something "data based", after the
Cinaura Pro model (docs.cinaura.tv/library/collections: own collections, film series from TMDb,
curated collections matched against the library, shown only when there are enough titles, the owner
picks which categories show, "Surprise me").

## Why

Some lists should fill themselves: every documentary, every MTV Unplugged show, every Classic Albums
episode. Matching words in titles gets it wrong (the Pink Floyd "Making of The Dark Side of the Moon" is
a Classic Albums episode but doesn't say so; Dokken "Live from The Sun" only has "unplugged" in its
folder name). So membership comes from data the owner approves once, and the app builds the lists.

Keep it small: the owner doesn't want to be crowded. Three collections show to start; the rest are
there to tick on.

## Decisions (owner, 2026-12-21)

- Collections live under Playlists (web page and TV tab), after the owner's own playlists. Not on Home.
- Shown to start: **Documentary**, **MTV Unplugged**, **Classic Albums**. Others (more series,
  festivals, decades) are off until ticked. A collection needs 3 or more concerts to exist.
- **Unplugged** means the MTV / VH1 Unplugged series. Other acoustic shows (Europe "Almost Unplugged")
  are not in it; an "Acoustic" collection may come later.
- No rules editor, no 4K / Atmos, no Most played, no moods (no reliable data for concerts yet).
- One switch on each TV shows or hides all collections.
- Phase 2 (TV 0.8.0): song searches offer "Save as smart playlist" ("Every Comfortably Numb",
  "Songs with Richie Sambora"). TV: the song's versions screen, and a new Guest search suggestion
  (guests credited in song titles: "feat. X", "(with X)"). Web: the Save to playlist window of a
  setlist song (the web's search box has no songs). Stored in `song_list` (owner viewing data, in
  backups, wiped from the published copy); filled from the chapters; deletable on the web and TV.

## Where the data comes from

| Collection | Data | How it's decided |
|---|---|---|
| Documentary | Type = Documentary | The owner's Type; TMDb's genre "Documentary" suggests it |
| Folder (one per source: "Lea", "Unplugged & Acoustic"…) | The source a concert was found in | Computed; shown only when the owner ticks it |
| Series (MTV Unplugged, Classic Albums, VH1 Storytellers, Rockpalast, Austin City Limits…) | A **Series** on the concert | Suggested from the title and folder name, TMDb keywords ("mtv unplugged") and studio (MTV; Isis Productions makes Classic Albums); the owner says yes or no once |
| Festivals (Rock am Ring, Rock in Rio, Montreux Jazz Festival, Wacken…) | Venue and title | A built-in list matched on a tidied key ("Live @ Rock In Rio" = "Rock in Rio") |
| Decades (the 1980s…) | Concert date | Computed |

TMDb details (genres, keywords, studios) are looked up by TMDb id only, through `src/lib/online/http.ts`,
when the owner presses "Look up TMDb details" (online artwork on, editing builds), and kept in a local
cache table.

## User stories

1. **Approve series** (P1, web, editing builds). Settings → Collections lists suggested series
   ("MTV Unplugged: the title says MTV Unplugged"; "Classic Albums: TMDb studio Isis Productions") and
   suggested Documentary types (TMDb genre), each with Yes / No. A No is remembered.
2. **Choose what shows** (P1, web). The same page lists every collection with its count and a tick;
   the three starters are ticked to begin with. The ticks decide what the web and the TVs show.
3. **Browse** (P1, web and TV). The Playlists page / tab shows "Collections" after the owner's
   playlists: a cover (first posters), the name, the count. A collection page has Play all, Shuffle and
   **Surprise me** (plays one at random); nothing can be removed from it or deleted, but on the web its
   rows can be put in the owner's own order (FR-008).
4. **It keeps up** (P1). Collections are computed when read and when the NAS copy is published: new
   concerts with a matching series, type, venue or date join; removed ones leave.
5. **TV switch** (P1). TV Settings → Playback → **Show collections** (on by default). Off: that TV
   shows no collections.
6. **Mac off** (P2). Collections are in the NAS copy, so the TV shows them with the Mac asleep.

## Requirements

- **FR-001** `concert_series(concert_id, series, decision 'yes'|'no', decided_at)`: the owner's answer
  per concert and series. Exported in backups; kept in the published copy (it's catalog data).
- **FR-002** `tmdb_facts(match_id, genres, keywords, companies, fetched_at)`: cache of TMDb details by
  TMDb id. Not in backups; wiped from the published copy.
- **FR-003** Definitions and matching are pure code in `src/lib/collections/` (unit-tested): series
  patterns, festival list, `buildCollections(catalog)`.
- **FR-004** Collection ids are stable slugs (`documentary`, `series-mtv-unplugged`,
  `festival-rock-in-rio`, `decade-1980s`, `folder-<source id>`). The ticks are the setting `collections_shown` (JSON ids;
  unset = the three starters).
- **FR-005** TV API `GET /playlists` and the NAS snapshot send the shown collections after the
  playlists, as playlists with `auto: true`, `category` (`documentary` | `folder` | `series` |
  `festival` | `venue` | `decade`) and whole-concert items, oldest show first. `PUT /playlists/:id` refuses a collection id.
- **FR-006** TV setting `showCollections` (DataStore, default true), Settings → Playback → Playlists.
- **FR-008** The owner's order (web): a collection's rows move by dragging a handle or with Move up /
  Move down. Kept in `collection_order(id, concert_ids JSON, updated_at)` (in backups, kept in the
  published copy like `collection_choice`); a viewing preference, so it works in production. Placed
  concerts keep their places, new ones follow oldest first, ones that left drop out; "Back to date order"
  forgets it. The TVs get the order with the playlists (its `updated_at` as the collection's time) and
  can't change it (`PUT /playlists/:id` still refuses collection ids). On the TV, a playlist or collection
  of whole concerts plays each in the full player, one after another; one with songs plays their parts.
- **FR-007** Settings → Collections editing (approve, look up) only when `EDITING_ENABLED`; the ticks
  are a viewing preference and work in production too.

## Data clean-up found while writing this

The five Classic Albums videos are filed under the artist "Classic Albums" and typed Concert. Fixing
them (artist = the band, type = Documentary) is still waiting for the owner's yes; the series works
either way.

## Out of scope

Rules typed by the owner; moods; picture/sound collections; sharing; collections on Home.

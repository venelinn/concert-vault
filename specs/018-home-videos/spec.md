# Spec 018: Home videos

Status: built (web 2026-12-29, TV 0.17.0); Home tab rows without home videos: TV 0.17.3.

## Why

The owner wants to keep other videos in the vault too: weddings, school shows, family memories (the
"Lea" folder holds a child's dance and skating shows). They are not concerts and must not show up as
such, but they should play, be found, go into playlists and get covers like everything else.

## Decisions (owner, 2026-12-29)

- Called **Home videos** everywhere.
- Two switches: one per **source** (Settings → Sources: "Home videos", with an ⓘ popover explaining it),
  and one per **item** (the Type control on its page: Concert · Documentary / movie · Clip · Home video).
  The item's choice wins over the source's.
- Browsed from the **Playlists page**, right after My list (no new menu item): **one playlist per Home
  videos folder**, named after its source ("Lea", the weddings folder), plus "Home videos" for items
  typed by hand in other folders (owner, 2026-12-29: "Lea's folder should be a playlist, Weddings another").
- Web and TV follow the same rules.

## Behaviour

- Home videos are an ordinary catalog item underneath (`concert.content_type = 'home'`): playback,
  resume, history, My list, playlists, Fix details & artwork (cover, backdrop, video frames, own
  pictures) and Find cover all work as for a concert.
- **Kept out of**: Concerts (unless searched or in My list), the Concerts filters' counts, every Home
  row (Continue watching, My list, Recently watched, Most played, Recently added, genres, decades, 4K,
  Atmos, On this day, Incomplete; owner, 2026-12-30: "home videos should not show in Home tab") and Featured, the band list and
  known artists, Stats (library, lengths, backdrops, watching), duplicates, collections, Fix
  suggestions, the chapters queue.
- **Still in**: search (web and TV suggestions), the My list page, playlists, and its folder's
  playlist (`/playlists/home-<source id>`, or `/playlists/home-videos` for hand-typed ones; newest first).
- **Privacy**: never looked up online on their own (the library-wide poster and band lookups skip them;
  the owner can still search by hand from Fix or Find cover), and the published friends' copy deletes them.
- The item page shows a "Home video" chip, and its breadcrumb is Playlists → its folder's playlist.
- The source card counts "8 videos" instead of concerts.
- **Each video is its own item** in a Home videos folder (owner, 2026-12-29: a wedding folder holds the
  film, the intro and a dance; each needs its own details). Recognition runs with `eachFile`: no folder
  items, no disc or extras grouping. Parts of one event are joined back with "Same show in other files"
  (FR-024b). When a folder that was one item splits, its row (details, pictures, viewing data) goes to its
  longest video (`adoptFoldersAsFiles`). Turning the switch on or off starts a sync of that source.
- Raw DVD folders (VIDEO_TS / .VOB) aren't read, as everywhere in the vault.

## Requirements

- **FR-001** `source.home_videos` bool; `concert.content_type` takes `'home'`; `concert.type_by_owner`
  bool set when the owner picks a type. `applySourceType` runs when the switch changes and after each
  sync: items not typed by hand become `'home'` in a Home videos source and lose `'home'` elsewhere.
- **FR-002** New items in a Home videos source are inserted as `'home'` (so the first artwork pass after
  the scan already sees them as home videos).
- **FR-003** TV: the NAS snapshot and TV API carry `home` (additive). TV 0.17.0 hides home videos from
  the Concerts tab, every Home row (Continue watching and My list too), Featured, Play next, the screensaver and stats, keeps them in search and
  playlists, and shows the home video playlists (category "home") right after My list in the Playlists tab.

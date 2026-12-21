# Spec 012: Smart playlists

Status: draft for the owner's review (2026-12-21). Builds on spec 011 (playlists). Planned as TV 0.7.0.

## Why

Some lists should fill themselves: every documentary, every Unplugged show, every Classic Albums
episode, "4K with Atmos I haven't watched". A list you fill by hand goes stale; a list made from rules
keeps up as the library grows. Most played songs (spec 011) is already one such list, built in. This
spec lets the owner make their own, next to normal playlists: one place for lists, no separate
"collections".

## Examples (the owner's, with today's library)

| Smart playlist | Rule | Matches today |
|---|---|---|
| Documentary | Type is Documentary | 35 |
| Unplugged | Title contains "Unplugged" | 15 (MTV Unplugged: Bryan Adams, Scorpions, George Michael, Phil Collins, Shakira…; Kiss Unplugged; Bon Jovi Unplugged on VH1…) |
| Classic Albums | Title contains "Classic Albums" | 5 (British Steel, Machine Head, The Number of the Beast, Metallica, The Joshua Tree) |
| 4K + Atmos, not watched | Picture is 4K, Sound is Atmos, not watched | — |
| Every Comfortably Numb | (songs) Song is "Comfortably Numb" | — |
| Songs with Richie Sambora | (songs) Guest is Richie Sambora | — |

## User stories

1. **Make one** (P1, web). On Playlists, "New smart playlist" opens a rules editor: what it holds
   (concerts or songs), the rules (all must match, or any), the order, and an optional limit. A live
   preview shows how many match and the first ones. Save creates it.
2. **It keeps up** (P1). New concerts that match join it; ones that stop matching (edited, removed,
   watched when the rule is "not watched") leave it. Nothing to do by hand.
3. **Browse and play on the TV** (P1). Smart playlists show in the Playlists tab and the Your playlists
   row with a small "Smart" label. A concert smart playlist's screen works like My list: OK opens the
   concert, the play key plays from it; Play all and Shuffle at the top. A song smart playlist plays
   like a normal playlist (OK plays from that song). Nothing is edited on the TV.
4. **Show or hide them on the TV** (P2). TV Settings → Playlists has a **Smart playlists** switch (on
   by default). Off: smart playlists don't show in the Playlists tab or on Home on that TV (normal
   playlists and Most played songs still do). Each smart playlist also has **Show on Home** (web,
   default on) to keep a long one out of the Home row.
5. **Change or freeze one** (P2, web). Edit the rules, rename, delete. **Copy as playlist** makes a
   normal playlist of what it holds now, to reorder and edit by hand.
6. **Starter smart playlists** (P3). The first time the Playlists page opens after this ships, it
   offers to add Documentary, Unplugged, Classic Albums and 4K + Atmos (one click, each can be changed
   or deleted afterwards). Offered once.
7. **Mac off** (P2). The Mac fills smart playlists when it publishes the NAS copy (as it does Most
   played songs), so the TV shows the same lists with the Mac asleep. "Not watched" rules use what the
   Mac knew when it published.

## Rules

A smart playlist holds **concerts** or **songs** (chosen when it's made). Rules use the Concerts
filters where they exist, so the web filter code is reused.

- **Concerts and songs:** artist (is / contains), performer or guest (from Performers and the "feat."
  part of song titles), genre, decade or year range, type (concert, documentary, clip), picture
  (4K, HD, SD), sound (Atmos, DTS:X, 7.1, 5.1, stereo, lossless, hi-res), word in title, venue or city,
  on My list, watched / not watched, played at least N times, added in the last N days, source.
- **Concerts only:** has chapters, length (longer / shorter than N minutes).
- **Songs only:** song title (is / contains; matched by song key, spec 007), position in the setlist
  (first song, last song, encore = after a chapter named "Encore"), length.
- **Match:** all rules, or any rule.
- **Order:** newest show, oldest show, recently added, artist A–Z, title A–Z, most played, random
  (re-shuffled at each publish/visit). Songs also: setlist order within each show.
- **Limit:** none, or the first N.

## Requirements

- **FR-001** A smart playlist is a `playlist` row (spec 011) with `rules` (JSON, versioned) and
  `smart_kind` ("concerts" | "songs"); it has no `playlist_item` rows. Its items are computed on
  read (web, TV API) and at publish (NAS snapshot). Rule evaluation lives in `src/lib/playlists/smart.ts`
  (pure over the catalog, unit-tested), reusing `catalogQuery`'s filters where possible.
- **FR-002** The TV API and the NAS snapshot send smart playlists like others, with `smart: true`,
  `kind`, and their current items; the TV can't change them (`PUT /playlists/:id` refuses a smart one).
- **FR-003** Song items of a smart playlist carry file, song key, title, start and length as in spec
  011, so the player and the 1.5 s lead-in work unchanged.
- **FR-004** TV setting `showSmartPlaylists` (DataStore, default true, included in the TV settings
  backup of spec 007). Per playlist `show_on_home` (bool, default true) from the web.
- **FR-005** Concert smart playlists on the TV: OK opens the concert, play key plays the playlist from
  that entry; song smart playlists: OK plays from that song. The "Smart" label shows on cards, the
  playlist screen and the player caption.
- **FR-006** Rules editor (web): add/remove rules, all/any, order, limit, live count and the first 10
  matches; invalid or empty rules can't be saved. Accessible: every control labelled, keyboard only.
- **FR-007** Copy as playlist: a normal playlist named "<name> (copy)" with the current items.
- **FR-008** Limits: at most 500 items per smart playlist (as spec 011); computing every smart playlist
  for a publish stays under 1 s for the current library (~500 concerts).
- **FR-009** Owner viewing data as in spec 011 (constitution 3.10.0): rules change in production too,
  are in backups, and are wiped from the published friends' copy. No constitution change needed.

## Data clean-up found while writing this

The five Classic Albums videos are filed under the artist "Classic Albums" and typed Concert. They're
documentaries about Judas Priest, Deep Purple, Iron Maiden, Metallica and U2. Fixing them (artist =
the band, type = Documentary, title kept) makes them show under each band, in More from, and in a
Documentary smart playlist; the Classic Albums smart playlist still matches by title. Waiting for the
owner's yes.

## Questions for the owner

1. TV switch (story 4): is one switch for all smart playlists on that TV right, or do you also want
   to hide single smart playlists from the TV (beyond Show on Home)?
2. Starter playlists (story 6): add those four, or others?
3. Should Most played songs become an ordinary (editable) smart playlist ("songs, order: most played,
   limit 50"), so it can be renamed or deleted like the rest?

## Out of scope

Rules edited on the TV; nested rule groups (all of… any of…); sharing smart playlists; rules on notes.

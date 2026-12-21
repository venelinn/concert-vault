# Spec 012: Smart playlists

Status: agreed with the owner (2026-12-21), not built yet. Builds on spec 011 (playlists). Planned as
TV 0.7.0.

## Why

Some lists should fill themselves: every documentary, every Unplugged show, every Classic Albums
episode. A list filled by hand goes stale; a list made from rules keeps up as the library grows. Smart
playlists live with normal playlists (one place for lists, no separate "collections").

Keep it small: the owner doesn't want to be crowded with lists. Only three are offered to start with,
and new ones come from the owner (rules editor, or one tap from a song search).

## Decisions (owner, 2026-12-21)

- Starter smart playlists: **Documentary**, **Unplugged**, **Classic Albums**. Nothing else.
- No 4K or Atmos lists or rules: the owner's TV has neither.
- No built-in Most played songs (removed from spec 011 the same day).
- One switch on each TV shows or hides all smart playlists.
- Song searches offer to keep the result as a smart playlist ("Every Comfortably Numb", "Songs with
  Richie Sambora").

## Starter playlists (today's library)

| Smart playlist | Rule | Matches today |
|---|---|---|
| Documentary | Type is Documentary | 35 |
| Unplugged | Title contains "Unplugged" | 15 (MTV Unplugged: Bryan Adams, Scorpions, George Michael, Phil Collins, Shakira…; Kiss Unplugged; Bon Jovi Unplugged on VH1…) |
| Classic Albums | Title contains "Classic Albums" | 5 (British Steel, Machine Head, The Number of the Beast, Metallica, The Joshua Tree) |

## User stories

1. **Starters** (P1). The first time the Playlists page (web) or tab (TV) shows after this ships, the
   Mac adds the three starter smart playlists once. Each can be renamed, changed or deleted; a deleted
   starter doesn't come back.
2. **It keeps up** (P1). New concerts that match join; ones that stop matching (edited, removed) leave.
   Nothing to do by hand.
3. **Browse and play on the TV** (P1). Smart playlists show in the Playlists tab and the Your playlists
   row with a small "Smart" label. A concert smart playlist works like My list: OK opens the concert,
   the play key plays from it; Play all and Shuffle at the top. A song smart playlist plays like a
   normal playlist (OK plays from that song). Smart playlists can't be edited on the TV.
4. **Switch on the TV** (P1). TV Settings → Playlists → **Smart playlists** (on by default). Off: that
   TV shows no smart playlists (tab and Home row); normal playlists still show.
5. **From a song search** (P2). Searching a song (TV search's song results and Song versions screen; the
   web's search box when it finds a song) offers **Save as smart playlist** with a ready name:
   - a song: "Every Comfortably Numb" (songs: song is Comfortably Numb, oldest show first);
   - a guest found in song titles ("feat. Richie Sambora"): "Songs with Richie Sambora" (songs: guest
     is Richie Sambora, oldest show first).
   One press makes it (on the TV too: no rules to type, so this is the one way to create one there).
   Already made: the button says "In your playlists" and opens it.
6. **Make or change one** (P2, web). "New smart playlist" opens a rules editor: what it holds
   (concerts or songs), the rules (all must match, or any), the order, an optional limit, and a live
   preview (count and the first 10). Edit, rename, delete. **Copy as playlist** freezes what it holds
   now into a normal playlist.
7. **Mac off** (P2). The Mac fills smart playlists when it publishes the NAS copy, so the TV shows the
   same lists with the Mac asleep. A TV's "Save as smart playlist" with the Mac off is saved in its
   viewing file (rules only) and filled on the Mac's next publish; until then it shows as "Updates
   when the Mac is on".

## Rules (v1, kept small)

- **Concerts and songs:** artist (is / contains), guest or performer (Performers, and the "feat." part
  of song titles), genre, decade, type (concert, documentary, clip), word in the title or venue,
  on My list, watched / not watched, added in the last N days.
- **Songs only:** song (matched by song key, spec 007).
- **Match:** all rules, or any rule.
- **Order:** newest show, oldest show, recently added, artist A–Z, title A–Z, random.
- **Limit:** none, or the first N (at most 500).

Picture and sound rules, play counts and setlist positions are left out until wanted.

## Requirements

- **FR-001** A smart playlist is a `playlist` row (spec 011) with `rules` (JSON, versioned) and
  `smart_kind` ("concerts" | "songs"); it has no `playlist_item` rows. Its items are computed on read
  (web, TV API) and at publish (NAS snapshot). Rule evaluation is in `src/lib/playlists/smart.ts`
  (pure over the catalog, unit-tested), reusing `catalogQuery`'s filters where possible.
- **FR-002** The TV API and the NAS snapshot send smart playlists like others with `smart: true`,
  `kind` and their current items. `PUT /playlists/:id` accepts a smart playlist only as a new one made
  from a song search (rules from the two presets) or as a deletion; other changes are refused.
- **FR-003** Song items carry file, song key, title, start and length as in spec 011, so the player and
  the 1.5 s lead-in work unchanged.
- **FR-004** TV setting `showSmartPlaylists` (DataStore, default true, in the TV settings backup of
  spec 007).
- **FR-005** Starters are added once (a `setting` flag records it); the rules are the three above.
- **FR-006** Rules editor (web): every control labelled, works by keyboard alone; empty or invalid
  rules can't be saved.
- **FR-007** Owner viewing data as in spec 011 (constitution 3.10.0): in production too, in backups,
  wiped from the published friends' copy. No constitution change.

## Data clean-up found while writing this

The five Classic Albums videos are filed under the artist "Classic Albums" and typed Concert; they are
documentaries about Judas Priest, Deep Purple, Iron Maiden, Metallica and U2. Fixing them (artist =
the band, type = Documentary, title kept) puts them under each band and in Documentary; the Classic
Albums playlist still matches by title. Waiting for the owner's yes.

## Out of scope

Rules typed on the TV; nested rule groups; picture/sound rules; sharing smart playlists.

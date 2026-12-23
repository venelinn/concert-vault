# Spec 011: Playlists (YouTube-style, concerts and songs)

Status: in progress (TV 0.6.0, web). Decisions from the owner, 2026-12-20.

## Why

My list keeps concerts to watch later, but the owner wants named lists to come back to: "Blues
nights", "Best of U2 live", a run of favourite songs from many concerts. Concerts have chapters, so a
playlist can hold single songs too. The TV can already play every version of a song back to back
(spec 007 US8); playlists make that kind of run something you keep.

## Decisions

- Works like a YouTube playlist: name, optional description, a cover made from the first four
  posters, item count and total length; Play all, Shuffle, Up next, save from anywhere.
- One playlist mixes whole concerts and single songs.
- TV: a **Playlists** tab beside My list, and a **Your playlists** row on Home.
- Local only: never in the published friends' copy.
- A song starts **1.5 s before** its chapter so its first note isn't cut.
- No automatic playlists here. A built-in "Most played songs" shipped briefly and was removed on
  2026-12-21 at the owner's request; rule-based lists are spec 012 (smart playlists). Party mode waits.

## User stories

1. **Save a concert** (P1). On a concert page (web and TV), "Save to playlist" opens a short list of
   playlists with ticks and "New playlist". Ticking adds the concert at the end; unticking removes it.
2. **Save a song** (P1). In a setlist (web concert page; TV concert page and the player's setlist
   panel: hold OK on a song), "Save song to playlist" does the same for that one song.
3. **Play a playlist** (P1, TV). The playlist screen shows the cover, name, count, length, **Play all**,
   **Shuffle**, and the items. Playing goes through the items in order: a concert plays whole, a song
   plays from 1.5 s before its chapter to the start of the next chapter (or the end of its file), then
   the next item starts. The player shows the playlist name and "3 of 12"; next/previous move between
   items; the setlist button becomes **Up next** (the playlist's items, the current one marked).
   Since TV 0.13.1 (owner, 2026-12-23) every entry plays in the **full concert player** (seek bar,
   setlist, audio, subtitles, Info), with "Blues nights · 2 of 7" above the title: a song from just
   before its chapter to the next one, then the next entry; Previous / Next move between entries; Back
   leaves to the playlist page. The separate playlist player is gone.
   Each entry played 30 s or more counts as a viewing (watch history), as for song versions; playing
   a whole concert from a playlist does not move its Continue watching position.
4. **Manage** (P2). Web: a Playlists page (cards with covers) and a playlist page where the owner
   renames, edits the description, moves items up or down, removes items, and deletes the playlist.
   TV: hold OK on an item → Move up, Move down, Remove; Delete playlist asks for a second OK; names
   are typed on the TV only when creating ("New playlist"). Save to playlist on the TV is a sidebar in
   the style of the player's setlist panel.
5. **Mac off** (P2). With the Mac off, the TV changes playlists in its NAS copy; the Mac merges them on
   its next publish, newest change per playlist wins (as My list).

## Requirements

- **FR-001** A playlist has: id, name (1–80 chars), description (optional, ≤ 500), created/updated
  times, ordered items. An item is a concert (`concertId`) or a song (`concertId` + song key +
  file index + chapter title as seen when saved).
- **FR-002** A song item finds its chapter by song key within that concert at play time (chapters may
  be fixed later). If the song is no longer there, the item shows greyed ("Song not found") and is
  skipped when playing.
- **FR-003** A concert or song appears at most once per playlist (saving it again does nothing).
- **FR-004** The cover is the first four distinct concert posters of the playlist (one poster if fewer
  than four, a generated tile if none).
- **FR-005** Song playback starts at `max(0, chapterStart − 1.5 s)` and stops at the next chapter's start
  or the file's end.
- **FR-006** Removing a concert from the catalog removes its items. Deleting a playlist removes it on
  every device (a deletion time is kept so an older TV copy can't bring it back).
- **FR-007** Playlists are owner viewing data (constitution 3.10.0): they change in production too,
  are in backups, and are wiped from the published copy.
- **FR-008** TV API (paired Mac): `GET /playlists`, `GET /playlists/:id`, `PUT /playlists/:id`
  (create or replace name, description, items), `DELETE /playlists/:id`. Concert detail and Home carry
  what the TV needs (which playlists hold a concert; the Your playlists row).
- **FR-009** NAS: the snapshot carries the playlists; the TV's viewing file carries whole playlists it
  changed (with `updatedAt`) and deletions. The Mac merges per playlist, newest wins.
- **FR-010** Web pages: `/playlists`, `/playlists/<id>`; a Playlists pill in the top bar.

## Out of scope (for now)

Sharing or publishing playlists; automatic playlists (see spec 012); party mode; playlists of audio-only
files without chapters (they can still be added as whole concerts).

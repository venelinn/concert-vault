# Spec 013: Documentaries (TV shows with episodes, and films)

Status: built (2026-12-21): web Documentaries, show pages with descriptions (NFO, TMDb TV lookup), TV 0.10.0. Not yet: marking an item as an episode by hand (US2).

## Why

Music TV shows ("Into The Void: Life, Death and Heavy Metal", "The Story Of The Songs", "Spice Girls:
How Girl Power Changed Britain", "Classic Albums") are folders of episodes. Today the scanner makes each
folder one "concert" with the episodes as parts and the show's name as the band; a folder of Classic
Albums episodes would collapse into one item. Shows and documentary films deserve their own place, like
a streaming app's "Shows" with seasons and episodes.

## Decisions (owner, 2026-12-21)

- A new menu item **Documentaries** (web top bar and TV tab): TV shows first, then films (single
  documentaries). Concerts lists only concert recordings (and clips); search still finds everything.
- **My list moves under Playlists** (web: the Playlists page starts with My list; TV: a My list card
  first in the Playlists tab), to keep the top bar short: Home · Concerts · Documentaries · Playlists.
- An episode is an ordinary catalog item underneath (playback, resume, history, My list, playlists and
  stats keep working), typed Documentary, linked to its show with a season and episode number.
- Shows are found from folders; the owner can mark or unmark any item as an episode (web).
- Classic Albums becomes a show; the Classic Albums series collection (spec 012) is dropped.
- Nothing moves on disk until a dry run of the new folder rule over the whole library is shown.

## Folder rule (FR-002 rule 2b)

A folder is a **show** when its media files are all numbered episodes (`S01E03`, `1x03`; two or more),
or when it holds a `tvshow.nfo` (the Kodi/Jellyfin convention; an empty file is enough). Unnumbered
episodes of a marked folder are numbered in file-name order, named without the show's name in front
("Classic Albums - Deep Purple - Machine Head" → "Deep Purple - Machine Head").

A first draft also treated "<folder> - <title>" files as episodes; a dry run over the library showed
134 concerts in artist folders ("Metallica/Metallica - Quebec Magnetic.mkv", DVD1/DVD2 sets) would have
split wrongly, so that rule was dropped (2026-12-21).

Each file is then its own item (like rule 2). Part/disc-named files stay one concert (rule 3).

Episode details: the show's name is the folder name; the subject after `SxxEyy` up to release tags
(`1080p`, `HDTV`, `WEB`, `iNTERNAL`…) is the episode's name ("Madonna"); an episode `.nfo`
(`<episodedetails>`) gives title, plot, season, episode, year.
- Band: the subject when it names an artist the library knows, or the "<Artist> - <Title>" rest
  ("Deep Purple"); otherwise Various Artists (never "missing band").
- Title: "<Show>: <subject>" or "<Show> – Episode <n>".

## User stories

1. **Browse** (P1, web and TV). Documentaries shows show cards (poster, name, "8 episodes") and film
   cards. A show page lists episodes by season with watched/progress marks; Play continues with the
   next unwatched episode. On the TV the next episode starts by itself.
2. **Mark by hand** (P1, web). On an item's page: "TV show episode" (pick or create a show, season,
   episode) or back to a film or concert. Owner marks win over the folder rule.
3. **Move without losing anything** (P1). With the Documentary folder as a source and Classic Albums
   moved inside it, a sync keeps the six Classic Albums items (moved-concert adoption) and makes them a
   show.

## Requirements

- **FR-001** `show(id, name, source_id, folder, created_at, updated_at)`: one per show folder (or made by
  the owner, folder null). `show_episode(concert_id, show_id, season, episode, origin 'scan'|'owner')`.
  Owner viewing/catalog data: exported in backups, kept in the published copy (it's catalog data).
- **FR-002** Episode detection is pure (`src/lib/shows/episodes.ts`, unit-tested); the recognizer
  emits one candidate per episode with `episode: { show, season, episode, subject }`; the sync links
  it (origin 'scan', never over an owner row) and types new episodes Documentary.
- **FR-003** Web: `/documentaries` (shows, then films), `/shows/<id>`; top bar Home · Concerts ·
  Documentaries · Playlists · Settings; `/my-list` stays, reached from the Playlists page.
- **FR-004** TV: shows travel as read-only "show" playlists (GET /playlists and the NAS copy), films via
  `/browse?type=film`. TV 0.10.0: Documentaries tab, show screen (Play continues with the next episode,
  the playlist player goes on to the next), My list card first in Playlists.
- **FR-005** Descriptions: an episode's NFO (`<episodedetails>` plot), the show's `tvshow.nfo` plot, and
  "Look up descriptions" (TMDb TV: show name, then ids and season numbers) for what's still empty.

## Out of scope (for now)

Show artwork from TMDb TV search (the first episode's poster is the cover); seasons as separate pages.

# Feature Specification: Watch history, stats and smarter TV search

**Feature Branch**: `main` (the owner works on main)

**Created**: 2026-12-09

**Status**: In progress. Google TV's own Continue watching row (FR-014, FR-015, SC-006) is dropped: Google TV ignores it for directly installed apps (research R7).

**Input**: User description: "Since I'm watching on my TV, is there a way to start getting some stats,
what's been watched as well? What else can we add to improve the experience. TV app search can be
improved, with voice and autocomplete support for example." Agreed scope: watch history and stats,
search with suggestions, song search and voice, Continue watching on the Google TV home screen,
"On this day", song versions, next/previous song on the standard remote. Shuffle is out.

## Context

- The TV already keeps the owner's viewing data (My list, where a concert stopped, watched marks) and
  hands it to the Mac: directly when paired (spec 002) or as a per-TV viewing file in the NAS sync folder
  (spec 003). Only the **latest** state per concert is kept, so there is no history: nothing can say how
  much was watched last month or which songs get replayed.
- TV search today is a single text box that matches whole words against artist, title and place. It has
  no suggestions, does not know songs, and needs the on-screen keyboard.
- Songs exist for many concerts (video chapters, one-file-per-song folders, and the Chapters feature of
  spec 006), so song-level features are now possible.
- Next/previous song already works with media keys, but the standard Chromecast with Google TV remote has
  no such keys.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The TV remembers what was watched (Priority: P1)

Every time the owner plays a concert on the TV, the TV keeps a record of that viewing: which concert,
when it began, how long was actually watched, which songs were reached, and whether it was finished
or left part way. The records reach the Mac the same way My list and progress do today, and the Mac keeps
the complete history.

**Why this priority**: every stat and history row depends on it, and viewings that are not recorded now
are lost for good.

**Independent Test**: play two concerts on the TV (one to the end, one stopped after a few songs), let the
TV sync, and confirm the Mac lists both viewings with the right times, durations, songs and outcome.

**Acceptance Scenarios**:

1. **Given** the TV is synced through the NAS, **When** the owner watches a concert for 20 minutes and
   stops, **Then** after the next sync the Mac shows one viewing of about 20 minutes, marked as left part
   way, listing the songs that played.
2. **Given** the TV is paired with the Mac directly, **When** a concert is watched, **Then** the viewing
   reaches the Mac the same way, without the NAS.
3. **Given** the TV is off the network or the Mac is off, **When** concerts are watched, **Then** the
   viewings are kept on the TV and delivered when the Mac is reachable again, each exactly once.
4. **Given** the owner pauses for an hour and then resumes, **When** the viewing is recorded, **Then**
   paused time does not count as watched time.
5. **Given** the owner skips through a concert with fast forward, **When** the viewing is recorded,
   **Then** only time actually played counts, and songs skipped past are not counted as reached.

---

### User Story 2 - See my watching stats on the Mac (Priority: P1)

Settings → Stats gets a Watching section: time watched per week and per month, most watched artists,
concerts and songs, concerts started but not finished, the share of the library seen at least once, and
a "your year in concerts" summary for any year with viewings.

**Why this priority**: this is what the owner asked for, and it turns the history into something useful.

**Independent Test**: with a history of known viewings (for example from a test data set), open Stats and
check every figure against the records.

**Acceptance Scenarios**:

1. **Given** a recorded history, **When** the owner opens Stats, **Then** the Watching section shows
   hours watched per week and per month, top artists, top concerts and top songs, each with its count.
2. **Given** concerts left part way and never resumed, **When** the owner looks at "Started, not
   finished", **Then** they are listed newest first with how far they got, each linking to the concert.
3. **Given** viewings across a year, **When** the owner opens that year's summary, **Then** it shows total
   time, number of concerts, top artists and songs, the most watched decade of recordings, and the
   longest viewing.
4. **Given** no viewings yet, **When** the owner opens Stats, **Then** the Watching section says how
   history gets recorded instead of showing empty charts.

---

### User Story 3 - Search that suggests as I type, including songs (Priority: P1)

On the TV, typing in search shows suggestions immediately: artists, venues, cities, years and song
titles. Small typos still find the right thing. Choosing an artist, place or year shows those concerts;
choosing a song shows every concert where it was played, and choosing one of those starts playing at
that song.

**Why this priority**: search is how the owner reaches a specific show, and typing on a TV is slow;
suggestions and typo tolerance cut that to a few letters.

**Independent Test**: on the TV with the Mac switched off, type "summ" and check that a song suggestion
appears, choose it, pick a concert, and confirm playback starts at that song.

**Acceptance Scenarios**:

1. **Given** the search screen, **When** the owner types two or more letters, **Then** suggestions grouped
   by kind (artist, song, place, year) appear without a noticeable wait.
2. **Given** a misspelt query such as "brain adams", **When** suggestions appear, **Then** the intended
   artist is among the first suggestions.
3. **Given** a song suggestion, **When** the owner chooses it, **Then** a list of every concert in the
   library containing that song appears, each showing where in the show the song is.
4. **Given** that list, **When** the owner chooses a concert, **Then** playback starts at the beginning
   of that song.
5. **Given** the Mac is off and the TV uses its own copy of the catalog, **When** the owner searches,
   **Then** suggestions and results still work.

---

### User Story 4 - Search by voice (Priority: P2)

The search screen has a microphone button. Pressing it lets the owner say "Bryan Adams Wembley"; the
words appear in the search box and suggestions and results follow, as if typed.

**Why this priority**: the remote has a microphone and speaking is far faster than the on-screen
keyboard, but typed search with suggestions must come first.

**Independent Test**: press the microphone button, say an artist name, and confirm the text appears and
results follow.

**Acceptance Scenarios**:

1. **Given** the search screen, **When** the owner presses the microphone button and speaks, **Then** the
   recognised words fill the search box and results update.
2. **Given** speech is not understood or no recogniser is available on the TV, **When** the owner uses
   the button, **Then** a short message says so and typed search keeps working; if no recogniser
   exists the button is not shown.
3. **Given** the owner has not pressed the button, **Then** nothing is listened to.

---

### User Story 5 - My viewing on the TV home screen (Priority: P2)

The TV app's home shows a "Recently watched" row. An artist's page shows that artist's most played
concerts. A concert left part way also appears in Google TV's own "Continue watching" row on the system
home screen, and choosing it there resumes playback where it stopped.

**Why this priority**: it brings the history back to where the owner watches, and resuming from the
system home screen saves opening the app and finding the concert.

**Independent Test**: watch part of a concert, press Home, check the concert is in Google TV's Continue
watching row, choose it, and confirm playback resumes at the right point; open the app and check
"Recently watched".

**Acceptance Scenarios**:

1. **Given** recent viewings, **When** the owner opens the TV app home, **Then** a "Recently watched" row
   shows those concerts, newest first, without duplicates.
2. **Given** an artist with several watched concerts, **When** the owner opens that artist, **Then** the
   most played concerts are shown first in a "Most played" row.
3. **Given** a concert left part way, **When** the owner returns to the Google TV home screen, **Then**
   the concert appears in Continue watching; choosing it resumes playback at the saved point.
4. **Given** the concert is finished or its progress is cleared ("Start over" / removed), **Then** it
   leaves Continue watching.
5. **Given** the owner turns Continue watching off in the TV app's settings, **Then** the app's entries
   are removed from the system row and no new ones are added.

---

### User Story 6 - Next and previous song with the standard remote (Priority: P2)

While a concert with songs is playing, the owner can jump to the next or previous song with the standard
Google TV remote, without opening the setlist and without media keys.

**Why this priority**: it is the most common action at a concert and currently needs several presses
on the standard remote.

**Independent Test**: with the standard Chromecast with Google TV remote, play a concert with songs and
move forward and back one song.

**Acceptance Scenarios**:

1. **Given** playback of a concert with songs and no controls showing, **When** the owner uses the
   next-song action on the standard remote, **Then** playback jumps to the start of the next song and its
   name is shown briefly.
2. **Given** a song started more than 3 seconds ago, **When** the owner uses previous-song, **Then** the
   current song restarts; pressed again within 3 seconds, it goes to the song before.
3. **Given** a concert without songs, **When** the owner uses next/previous, **Then** playback moves 30
   seconds forward/back, as media keys do today.
4. **Given** a remote with media keys, **Then** those keys keep working as before.

---

### User Story 7 - "On this day" (Priority: P3)

The TV app home shows an "On this day" row: concerts recorded on today's date in earlier years, with how
many years ago each was.

**Why this priority**: a small, delightful way to rediscover the library; not essential.

**Independent Test**: set up concerts dated today's day and month in past years and check the row lists
them, and that it is hidden on days without any.

**Acceptance Scenarios**:

1. **Given** concerts recorded on today's date in past years, **When** the owner opens the home, **Then**
   an "On this day" row lists them, each labelled with how many years ago.
2. **Given** none, **Then** the row is not shown.
3. **Given** concerts known only by year or month, **Then** they never appear in this row.

---

### User Story 8 - Song versions (Priority: P3)

From a song (in the setlist panel, in search, or on the concert page), the owner can open "Versions":
every performance of that song in the library, oldest first, and play them back to back, each version
starting at the song and moving to the next version when the song ends.

**Why this priority**: special to a concert library and builds on the song search of User Story 3, but
used less often.

**Independent Test**: choose a song played at three concerts, open Versions, play all, and check each
version plays only that song before moving on.

**Acceptance Scenarios**:

1. **Given** a song, **When** the owner opens Versions, **Then** every concert with that song is listed
   with date, venue and the song's length.
2. **Given** the list, **When** the owner chooses "Play all", **Then** each version plays from the start
   to the end of that song, then the next version begins; Back stops the sequence.
3. **Given** a song whose end is not known (last song of a file without an end), **Then** its version
   plays to the end of the file before moving on.

### Edge Cases

- The same song name written differently ("Summer Of '69", "Summer of 69", "Summer of 69 (Intro)",
  other alphabets): treated as the same song for search, top songs and versions; "Intro", "Outro",
  "Encore", "Chapter 01" and similar non-song names are never shown as songs.
- Very short viewings (a few seconds, for example opening a concert by mistake) are not counted.
- A viewing spans several files of one concert: it is one viewing.
- Two TVs watching at once: each TV's viewings are kept separately and both count.
- The owner deletes a concert from the catalog: its history stays in the totals, labelled as no longer
  in the library.
- The clock on the TV is wrong: viewings are still recorded; times far in the future are not counted.
- The TV's storage is low or the sync folder is unreachable for weeks: viewings are kept on the TV
  (bounded, oldest first dropped only beyond a generous limit) and delivered later.
- A concert in Continue watching was removed from the catalog or its file is unreachable: choosing it
  shows the app's usual "can't play" message instead of crashing.
- Search with only one letter: no suggestions (too many), results only when Enter is pressed.

## Requirements *(mandatory)*

### Functional Requirements

**Watch history**

- **FR-001**: The TV MUST record a viewing for each playback of 30 seconds or more, with the concert, the
  start time, the end time, the seconds actually played (excluding pauses and skipped parts), the songs
  reached (played for at least 30 seconds or to their end), the furthest position, and whether the
  concert was finished (watched mark reached).
- **FR-002**: Viewings MUST reach the Mac through the same paths as the existing viewing data: directly
  when paired with the Mac, and through the per-TV viewing file in the NAS sync folder otherwise.
- **FR-003**: Each viewing MUST have a unique identity so that delivering it twice never counts it twice.
- **FR-004**: The TV MUST keep undelivered viewings across restarts and remove them only after the Mac
  has confirmed it has them.
- **FR-005**: The Mac MUST keep the full history: viewings are never merged away or overwritten.
- **FR-006**: History MUST be included in the Mac's backups and restored with them, and MUST be removed
  from the published copy of the catalog and from the snapshot shared with the TVs, like the rest of the
  owner's viewing data.
- **FR-007**: The owner MUST be able to clear all history on the Mac (with confirmation).

**Stats on the Mac**

- **FR-008**: Settings → Stats MUST show a Watching section with: time watched per week (last 12 weeks)
  and per month (last 12 months); top 10 artists, concerts and songs by number of viewings and by time;
  "started, not finished" concerts; and the share of the library viewed at least once.
- **FR-009**: The owner MUST be able to open a summary for any year with viewings: total time, number of
  viewings and of distinct concerts, top 5 artists and songs, most watched recording decade, and the
  longest single viewing.
- **FR-010**: Every concert, artist and song in the stats MUST link to its page in the catalog when it
  still exists.

**TV home and artist**

- **FR-011**: The TV app home MUST show a "Recently watched" row (up to 20 concerts, newest viewing first,
  no duplicates) when there are viewings; it comes from the TV's own records, so it works with the Mac off.
- **FR-012**: An artist's page on the TV MUST show a "Most played" row when two or more of that artist's
  concerts have viewings.
- **FR-013**: The TV app home MUST show an "On this day" row with concerts whose full recording date
  matches today's day and month in an earlier year, labelled with how many years ago; hidden when empty.
- **FR-014**: The TV app MUST add concerts left part way to Google TV's "Continue watching" row, update
  them as progress changes, remove them when finished, cleared or removed from the catalog, and resume at
  the saved position when chosen there.
- **FR-015**: Continue watching on the system home screen MUST be a setting in the TV app, on by default,
  and turning it off MUST remove the app's entries at once. Entries contain only the concert's title,
  artist, artwork and position.

**Search**

- **FR-016**: TV search MUST suggest artists, songs, venues, cities and years after two typed characters,
  grouped by kind and ordered by relevance, with at most 12 suggestions.
- **FR-017**: Matching MUST ignore case, accents and punctuation, accept word prefixes, and tolerate
  small typos (about one wrong letter in five).
- **FR-018**: Suggestions and results MUST be computed on the TV from its own catalog copy when using the
  NAS snapshot, and work with the Mac off; when paired with the Mac they MUST work the same way.
- **FR-019**: Choosing a song suggestion MUST list every concert containing that song, with the song's
  position in each show; choosing one MUST start playback at the start of that song.
- **FR-020**: The search screen MUST offer a microphone button when the TV has a speech recogniser;
  recognised words fill the search box. Listening MUST happen only after the owner presses the button,
  and only the spoken words are given to the recogniser, never catalog data.

**Songs**

- **FR-021**: Song names MUST be normalised for matching (case, accents, punctuation, "(live)",
  "(intro)" style suffixes), and generic or non-song chapter names MUST be excluded from song features.
- **FR-022**: From a song the owner MUST be able to open its Versions list and play all versions back to
  back, each limited to that song; Back stops the sequence.
- **FR-023**: During playback of a concert with songs, next and previous song MUST be reachable with
  one press on the standard Chromecast with Google TV remote while the controls are hidden, without
  losing the current ways to seek and open controls; without songs they move 30 seconds.

**Settings backup (added 2026-12-09, after a reinstall lost the TV's server setup)**

- **FR-025**: The TV MUST be able to save its settings to the catalog folder as `tv-settings.json`: file
  servers (name, address, user), which server serves each share, the catalog folder, audio mode and the
  paired Mac's address. Passwords and pairing tokens MUST never be included.
- **FR-026**: The copy MUST be refreshed after every successful sync, except when the copy there lists
  servers this TV doesn't have (a fresh TV must not overwrite a good copy before restoring).
- **FR-027**: After the catalog folder is chosen, and from Settings, the TV MUST offer to restore a copy
  that knows servers it doesn't; restoring keeps passwords the TV already has for the same server and
  marks the others "Password needed".
- **FR-028**: Settings MUST offer "Save settings to the catalog folder" and "Restore settings from the
  catalog folder" whenever a catalog folder is set.

**Privacy**

- **FR-024**: Watch history MUST NOT leave the home network: no part of it is sent to any third party or
  published. The Continue watching entries of FR-014/FR-015 are handed only to the TV's own home screen.
- **FR-025** (added 2026-12-21): With the search field empty, the TV shows its recent searches as
  pills (newest first, at most 8, kept on that TV). A search counts once something is opened or played
  from it; OK on a pill searches it again. The field has no visible label (the placeholder says what to
  type). Guests credited in song titles ("feat. X") are a suggestion kind of their own (spec 012).
- **FR-026** (added 2026-12-21, TV 0.9.0): A stats screen on the TV (chart icon in the top bar), in the
  style of Cinaura's: last 7 / 30 / 180 days; hours watched; concerts against documentaries; busiest day,
  busiest four hours and average length; how many concerts, songs and bands; a weekday × hour grid; and
  up to 5 cards for the bands watched most (time, share, genre, band image, posters; OK opens the most
  watched concert). Worked out on the Mac (`src/lib/history/tv-stats.ts`, `GET /stats`, NAS `stats`).

### Key Entities

- **Viewing**: one playback session: id, device, concert, start and end time, seconds played, furthest
  position, finished or not, songs reached.
- **Song reached**: a viewing's link to a song of the concert's setlist (by its position and normalised
  name).
- **Song key**: the normalised name that groups performances of the same song across concerts for search,
  top songs and versions.
- **Continue watching entry**: what the TV hands to the system home row for one concert (title, artist,
  artwork, position, link back into the app).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of playbacks of 30 seconds or more appear exactly once in the Mac's history after the
  TV next syncs, including after the TV was offline for a week.
- **SC-002**: Watched time recorded for a viewing is within 5% of the real time spent playing.
- **SC-003**: Suggestions appear within half a second of each keypress on a 2 GB Chromecast with Google
  TV, with a library of 3,000 concerts.
- **SC-004**: A known concert can be reached from the search screen in 6 key presses or fewer for at least
  9 out of 10 test queries (artist + place, or song title).
- **SC-005**: For 20 test misspellings of artists and songs in the library, the intended item is in the
  first three suggestions at least 18 times.
- **SC-006**: Resuming a paused concert from the Google TV home screen takes two presses and starts within
  2 seconds of the saved position.
- **SC-007**: Next/previous song takes exactly one press on the standard remote.
- **SC-008**: Opening Settings → Stats with 5,000 recorded viewings shows the Watching section in under
  one second.

## Assumptions

- The constitution's viewing data (watch list, playback progress, watched marks) is extended to include
  watch history; a PATCH amendment of Principle I records this and that the TV's own home-screen row and
  the system speech recogniser (used only on a button press) are allowed. No new outside service is
  contacted by the app itself.
- Continue watching on by default is acceptable because entries stay on the TV and the owner can switch it
  off; this is recorded in the amendment.
- History starts when this feature ships; past viewings cannot be reconstructed (only the latest
  progress per concert exists).
- The standard remote is the Chromecast with Google TV voice remote (D-pad, select, back, home, mic,
  volume); the exact presses for next/previous song are a design decision in the plan.
- Song data comes from what already exists (chapters, one-file-per-song folders, spec 006 chapters);
  concerts without songs simply do not take part in song features.
- Week and month boundaries use the Mac's local time zone; weeks start on Monday.
- Shuffle or random play and "Hey Google, play …" assistant commands are out of scope.

# Feature Specification: Concert Catalog

**Feature Branch**: `001-concert-catalog`

**Created**: 2026-11-29

**Status**: Draft

**Input**: User description: "Catalog my downloaded concerts: scan a folder I choose, list each concert
(artist, date, venue, format), with search, sort, filter, and personal notes per concert"

**Amended**: 2026-11-29: "My media is in different folders, I'll need to have an option to tell
the app the have multiple sources, option to sync, and find duplicates"

**Amended**: 2026-11-29: "the look and feel should be similar to cinaura.tv/features/library or
Netflix, very polished; the data of the project gets very good, we should prepare the data to
move outside, like Supabase"

## Clarifications

### Session 2026-11-29

- Q: How are downloaded concerts organized on disk: is each concert a folder of files, a single
  file, or a mix of both? → A: Mixed. Both layouts occur, and the FR-002 rules apply. (Confirmed
  by the owner.)
- Q: What should "sync" mean when there are several source folders? → A: A manual "Sync" action
  that rescans every source, or one chosen source. There is no automatic or background syncing.
- Q: When are two concerts duplicates? → A: When they are the same show: same artist and same
  date, whatever their format, source or folder name.
- Q: What should the app do once it finds duplicates? → A: Report only. The owner can mark a
  preferred copy or dismiss a group as "not duplicates". Files are never touched.
- Q: The Netflix/Cinaura look needs a poster for every concert. Where does artwork come from? →
  A: Local first: images in the concert's folder, embedded cover art, and video frames. Then an
  opt-in online lookup of artist images that the owner starts and that sends only artist names.
  Then a generated poster.
- Q: What does "prepare the data to move to Supabase" mean? → A: Portable now, move later. The
  catalog stays in a local database, but its structure is compatible with Postgres (which
  Supabase uses), and the owner can export it in a form Supabase can import directly. Moving to
  Supabase itself is a later feature that needs a constitution amendment.
- Q: Should the app play concerts? → A: No. It stays a catalog. Playback may be a later feature.
- Q: Where do official covers come from? → A: Online, opt-in: TMDb first (concert films; the owner
  supplies a free API key), then MusicBrainz/Cover Art Archive (official release covers). Video
  frames are only a last resort before the generated poster.
- Q: What band information is shown? → A: Biography, genre/origin/formed year, band photo and logo
  (logo used as the title), and the band's other concerts in the collection.
- Q: How is quality shown? → A: Netflix-style badges (4K, HD, HDR, Dolby Vision, Dolby Atmos, 5.1,
  Lossless 24-bit/96 kHz); full technical details on the concert page.
- Q: Where can the catalog be edited? → A: Only while running in development mode (`pnpm dev`):
  notes, corrections, fixing matches/artwork, "Save to folder", removing concerts and importing a
  backup. A production build shows concerts read-only and refuses those changes.
- Q: How can the catalog be viewed on the web (Netlify)? → A: A read-only snapshot published by the
  owner (static site built from the local catalog), password-protected, including notes but not
  file details or local paths. The Mac stays the source of truth; constitution amended to v3.0.0.
- Q: Should metadata and covers be stored next to the media? → A: Yes, opt-in, using the
  Kodi/Jellyfin movie conventions (`movie.nfo`/`<name>.nfo`, `poster.jpg`, `fanart.jpg`,
  `clearlogo.png`). Constitution Principle IV amended (v2.0.0): media files are never modified;
  sidecars may be added only with the owner's opt-in and are never overwritten unless the app wrote
  them.
- Q: What if details or artwork were found incorrectly? → A: As in Kodi, for a single concert or
  artist the owner can refresh it (read the data again), search again and pick the right match
  from a list of candidates, or enter the details and artwork manually. Manual choices are kept.

### Session 2026-11-30

- Q: Where do Stats and Sources live? → A: Under Settings, as pages of one Settings area (FR-070);
  the top bar is Home · Concerts · Settings.
- Q: How big may an upload be? → A: 4 MB per image (server actions are capped at 4 MB).
- Q: Must the same picture be uploaded twice to be both poster and backdrop? → A: No. One image is
  used for any of the uses ticked, and your images can be reused for the other use later (FR-072).
- Q: How is picture quality labelled? → A: Three tiers, 4K · HD · SD (Full HD counts as HD), each with
  its own colour (FR-074).
- Q: Does the catalog need a Video/Audio filter? → A: No; the control is removed (FR-075).
- Q: Where does "back" go from a concert opened on a band page? → A: Breadcrumbs: Concerts › band ›
  concert (FR-076).
- Q: Which logo? → A: The vinyl mark with the "Concert Vault" wordmark (FR-077).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Add my source folders, sync, and see the catalog (Priority: P1)

The owner's concerts are spread across several folders, for example one on the internal disk and
others on external drives. They add each folder as a **source**, then sync. The app scans every
source, recognizes each concert, and shows one combined list with artist, date, venue, city,
format and source for each concert. Later, after adding or removing files, the owner syncs again,
either all sources or just one.

**Why this priority**: without a populated catalog there is nothing to search, sort, filter,
annotate or de-duplicate. This story alone already replaces browsing several folders by hand.

**Independent Test**: add two folders as sources, each with a known set of concerts, sync, and
check that every concert appears exactly once with the right details and source. Then change the
files and sync one source, and check that only that source's concerts change.

**Acceptance Scenarios**:

1. **Given** no sources exist, **When** the owner opens the app, **Then** they are asked to add a
   first source folder, and nothing else is shown until they do.
2. **Given** two sources with 30 and 20 concerts, **When** the owner syncs all sources, **Then**
   the catalog lists exactly 50 concerts, each showing artist, date, venue, city, format and its
   source's name.
3. **Given** a concert whose artist, date or venue couldn't be recognized, **When** it appears in
   the catalog, **Then** the missing fields are shown as "Unknown" and the concert is still listed.
4. **Given** the owner has added new concerts to one source, **When** they sync that source only,
   **Then** the new concerts are added, other sources are left alone, and existing concerts keep
   their notes and corrections.
5. **Given** a sync is running, **When** the owner looks at the app, **Then** they see its progress
   (the source being synced and the number of concerts found so far) and can keep using the
   concerts already listed.
6. **Given** one source is on a disconnected drive, **When** the owner syncs all sources, **Then**
   the reachable sources are synced, the unreachable one is skipped and shown as "Offline", and its
   concerts stay in the catalog unchanged (they are not marked missing).
7. **Given** an existing source, **When** the owner adds another folder that is the same as, inside,
   or contains an existing source, **Then** the app refuses and explains which source overlaps.

---

### User Story 2 - Find a concert with search, sort and filter (Priority: P2)

The owner looks up a show by typing part of an artist, venue or note, sorts the list (for example
newest first) and narrows it with filters such as format, year, artist or source.

**Why this priority**: finding things is the main reason the catalog exists (Constitution
Principle V), but it needs User Story 1's data first.

**Independent Test**: with a catalog of known concerts, run a search, a sort and a filter
combination, and check the list matches the expected concerts in the expected order.

**Acceptance Scenarios**:

1. **Given** a catalog that includes several shows by "Radiohead", **When** the owner types
   "radiohead", **Then** only concerts whose artist, venue, city or notes contain that text
   (ignoring case and accents) are listed.
2. **Given** any list, **When** the owner sorts by date, artist, venue or date added, ascending or
   descending, **Then** the list reorders accordingly. Concerts with an unknown value sort last.
3. **Given** the owner filters by format "FLAC", year 2019 and source "External A", **When** the
   filters are applied, **Then** only concerts matching all three are listed, and the number of
   results is shown.
4. **Given** search, sort and filters are combined, **When** the owner bookmarks the page and opens
   it later, **Then** the same search, sort and filters are restored.
5. **Given** a search or filter that matches nothing, **When** the list is shown, **Then** the owner
   sees a "No concerts match" message and a way to clear all criteria in one action.
6. **Given** any search or filter, **When** the owner switches between grid and list view, **Then**
   the same concerts are shown in the same order, and the chosen view is part of the page address.
7. **Given** artists named "The Rolling Stones" and "Radiohead", **When** sorting by artist,
   **Then** "The Rolling Stones" sorts under R, with the leading "The" shown dimmed.

---

### User Story 3 - Keep personal notes and correct details (Priority: P3)

The owner opens a concert, writes personal notes (for example "best version of Paranoid Android",
"audience recording, a bit muddy"), and fixes artist, date, venue or city when the scan got them
wrong.

**Why this priority**: notes make the catalog personal, and corrections fix gaps the scan can't
handle, but browsing and finding work without them.

**Independent Test**: add a note and correct a field on one concert, restart the app and sync,
then check both changes are still there and the media files are unchanged.

**Acceptance Scenarios**:

1. **Given** a concert, **When** the owner writes a note and leaves the page, **Then** the note is
   saved without a separate save step and is shown the next time the concert is opened.
2. **Given** a concert with a wrong venue, **When** the owner corrects it, **Then** the corrected
   value is shown in the list, used by search, sort, filter and duplicate detection, and kept
   across syncs.
3. **Given** the owner has edited a concert, **When** they inspect the concert's files on disk,
   **Then** the files and their names, contents and dates are unchanged.
4. **Given** a corrected field, **When** the owner chooses to revert it, **Then** the value found
   by the scan is shown again.

---

### User Story 4 - Back up and restore my catalog (Priority: P3)

The owner exports all catalog data (sources, concerts, corrections, notes and duplicate decisions)
to a single readable file, and can rebuild the catalog from that file, for example on a new
machine.

**Why this priority**: required by Constitution Principle IV so that notes are never trapped in
the app, but only needed once real notes exist.

**Independent Test**: export a catalog with notes, wipe the app's data, import the file, and check
that every source, concert, correction, note and duplicate decision is back.

**Acceptance Scenarios**:

1. **Given** a catalog with notes, **When** the owner exports it, **Then** they get one file that a
   person can read in a text editor and that contains every source, concert, correction, note and
   duplicate decision.
2. **Given** an empty app and an export file, **When** the owner imports it, **Then** the catalog
   matches what was exported. Sources whose folders don't exist on this machine are shown as
   "Offline" until the owner changes their location (FR-005).
3. **Given** a catalog, **When** the owner chooses "Export for Supabase / Postgres", **Then** they
   get one file that, when run in an empty Postgres database (for example Supabase's SQL editor),
   creates the catalog's tables and loads every record with the same identifiers, without errors.

---

### User Story 5 - Find duplicate concerts (Priority: P3)

The owner has the same show in several places, for example a FLAC copy on one drive and an MP3
copy on another. They open a Duplicates view that groups concerts that are the same show, compare
the copies (source, format, size, location), mark which copy they prefer, or dismiss a group that
isn't really a duplicate.

**Why this priority**: it helps tidy a collection that is spread across several sources, but
finding and annotating concerts work without it.

**Independent Test**: with sources containing known duplicate shows, open the Duplicates view and
check that each expected group appears with the right members. Mark a preferred copy and dismiss
one group, sync, and check both decisions are kept and no files changed.

**Acceptance Scenarios**:

1. **Given** a FLAC and an MP3 copy of "Radiohead, 1997-06-28" in different sources, **When** the
   owner opens Duplicates, **Then** they see one group with both copies, each showing source,
   format, size and location.
2. **Given** two concerts by the same artist on the same date, where one artist name has
   different capitalization or accents ("Sigur Ros" and "Sigur Rós"), **When** duplicates are
   detected, **Then** they are grouped together.
3. **Given** a duplicate group, **When** the owner marks one copy as preferred, **Then** the group
   shows that choice, and the list can hide the copies that aren't preferred.
4. **Given** a group that isn't really a duplicate (for example an early and a late show on the same
   day), **When** the owner dismisses it, **Then** it no longer appears in Duplicates. If another
   copy of that show later appears, the group is shown again with the new copy.
5. **Given** the owner corrects a concert's artist or date, **When** the correction makes it match
   another concert, **Then** the two are grouped as duplicates.
6. **Given** any use of the Duplicates view, **When** the owner checks the files on disk, **Then**
   nothing has been moved, renamed or deleted.

---

### User Story 6 - Browse my collection like a streaming service (Priority: P2)

The owner opens the app and sees their collection the way Netflix or Cinaura show films: a dark,
artwork-led home screen with a featured concert at the top and horizontal shelves such as
"Recently added", "Video concerts", "Audio concerts", one shelf per decade, and their most
collected artists. Every concert has a poster, taken from the concert's own images, embedded
cover art or a video frame. Where none exists, the owner can choose to fetch artist images
online, or the app shows a designed poster with the artist, date and venue. Opening a concert
shows a full-screen backdrop with its details.

**Why this priority**: the owner wants the catalog to feel as polished as a streaming service.
Browsing by artwork is how they'll spend most of their time in the app, alongside search
(US2), which it complements.

**Independent Test**: with the fixture sources (some with folder images, some with embedded
covers, some videos, some with nothing), open the home screen and check that every concert shows
a poster from the expected origin, the shelves show the expected concerts, and the detail page
shows a backdrop. Then turn on online artwork, fetch, and check that artist images appear for
concerts that had only a generated poster.

**Acceptance Scenarios**:

1. **Given** a concert folder containing `folder.jpg`, **When** it is synced, **Then** that image
   is its poster.
2. **Given** a concert with no images but cover art embedded in its audio files, **When** it is
   synced, **Then** the embedded cover is its poster.
3. **Given** a video concert with no images, **When** it is synced on a machine that can extract
   video frames, **Then** a frame from the video is its poster and backdrop.
4. **Given** a concert with no artwork at all, **When** it is shown, **Then** it has a generated
   poster with its artist, date and venue in a consistent design. The same artist always gets the
   same color scheme.
5. **Given** online artwork is off (the default), **When** the owner uses the app, **Then** no
   request leaves the machine.
6. **Given** the owner turns on online artwork and chooses "Fetch artist images", **When** the
   fetch runs, **Then** only artist names are sent, images are saved locally, concerts without
   local artwork use the artist image, and the images still show after the network is turned off.
7. **Given** a concert with several available images, **When** the owner picks a different one as
   its poster, **Then** that choice is used everywhere and kept across syncs.
8. **Given** the home screen, **When** the owner moves the pointer over (or tabs to) a poster,
   **Then** the card grows to show a wide image with artist, date, venue, format and duration,
   with a smooth animation and no layout shift for the rest of the shelf.
9. **Given** the home screen, **When** the owner opens a concert, **Then** the detail page shows a
   full-screen backdrop with a dark gradient, the artist as a large title (or the artist's logo
   when one was fetched), metadata chips (date, venue, city, format, duration, source), notes,
   files and duplicates.
10. **Given** concerts with an unknown artist or date, **When** the owner opens the home screen,
    **Then** a "Needs details" shelf lists them for correction (US3).

---

### User Story 7 - Fix a wrong match (Priority: P3)

Like fixing a wrong movie match in Kodi: when a concert's details or an artist's images are wrong,
the owner fixes them on the spot. They can refresh the concert (read its files again), search
again and pick the right artist from a list of candidates, or supply the details and artwork
themselves. Whatever they choose stays, even after later syncs and fetches.

**Why this priority**: automatic recognition and online lookups will sometimes be wrong. Without a
quick fix, wrong artwork undermines the polished look (US6), but the rest of the catalog works
without it.

**Independent Test**: take a concert with a wrong artist image (a same-name artist), use "Identify
artist", search, pick the right candidate, and check the new images appear on all of that artist's
concerts and survive "Fetch all". Then upload your own poster for one concert, sync, and check it's
still used.

**Acceptance Scenarios**:

1. **Given** an artist whose online images belong to someone else, **When** the owner chooses
   "Identify artist", **Then** they see a search field prefilled with the artist name and up to
   10 candidates, each showing its name, a short description that tells same-name artists apart
   (for example "US alt-country band"), country and years active, plus an image when one is
   available.
2. **Given** the candidate list, **When** the owner picks one, **Then** its images replace the old
   ones for every concert by that artist, and the match is pinned: "Fetch all" never changes it.
3. **Given** no candidate is right, **When** the owner edits the search text (for example "Wilco
   band Chicago") and searches again, **Then** new candidates are shown. **When** they choose
   "None of these", **Then** the artist has no online images and isn't looked up again
   automatically.
4. **Given** a concert or artist, **When** the owner uploads an image file, or gives an image web
   address, as its poster, backdrop or (artist only) logo, **Then** that image is used and wins over
   every automatic choice, and is kept across syncs and fetches.
5. **Given** a concert whose details were recognized wrongly, **When** the owner chooses "Refresh
   from files", **Then** only that concert's files are read again (tags, name, local artwork), the
   owner sees what changed, and their corrections stay in place.
6. **Given** a concert with corrections, **When** the owner chooses "Reset to scanned details",
   **Then** all its corrections are removed at once, after a confirmation.
7. **Given** an artist name that is spelled differently across concerts ("Grateful Dead" and "The
   Grateful Dead"), **When** the owner renames the artist on all those concerts at once, **Then**
   every one of them gets the corrected artist (FR-021), and duplicates and shelves update.

---

### User Story 8 - Publish a read-only copy to the web (Priority: P3)

The owner wants to browse their collection away from home (or share it with friends) without
exposing their Mac. They run one command (or press "Publish" in Settings) which builds a static,
read-only copy of the catalog — Home, Concerts with search, sort and filters, band pages and
concert pages, with artwork and notes — and deploys it to Netlify behind a password.

**Why this priority**: valuable but optional; the local app is complete without it.

**Independent Test**: publish to a Netlify site, open it on a phone, enter the password, search for
a band, open a concert and see its cover, quality badges and notes; confirm no local path, drive
name or file name appears anywhere in the published files.

**Acceptance Scenarios**:

1. **Given** a synced catalog, **When** the owner publishes, **Then** a static site is built from the
   local catalog and deployed; the owner sees the site URL and the time of publication.
2. **Given** the published site, **When** anyone opens it, **Then** a password is required before any
   page, image or data file is served.
3. **Given** the published site, **When** the owner browses it, **Then** Home, Concerts (search, sort,
   genre and media filters, band grouping), band pages and concert pages work like the local app,
   without sync, settings, editing or "Save to folder".
4. **Given** the published files, **When** they are inspected, **Then** they contain no local folder
   paths, source/drive names or media file names; notes are included.
5. **Given** the owner changes the catalog locally, **When** they publish again, **Then** the site
   reflects the change; nothing is ever read back from the site.

---

### Edge Cases

- **Source unreachable**: a source folder is renamed, deleted or on a disconnected drive. The
  source is shown as "Offline", its concerts stay browsable from stored data and are not marked
  missing, and syncing skips it. The owner can change the source's location (FR-005).
- **Mount point changed**: an external drive comes back under a different path. The owner changes
  the source's location, and the next sync matches its concerts by their location within the
  source, so notes and corrections are kept.
- **Overlapping sources**: a folder equal to, inside, or containing an existing source is refused
  (acceptance scenario 1.7), so no concert can be cataloged twice from the same files.
- **Source removed**: removing a source removes its concerts from the catalog, after a
  confirmation that says how many concerts and notes will be lost and suggests exporting first.
  Files on disk are not touched.
- **Concert removed from disk**: a concert that was cataloged isn't found when its (reachable)
  source is synced. It is marked "Missing from disk" instead of deleted, keeps its notes, and the
  owner can remove it from the catalog explicitly.
- **Concert moved or renamed within a source**: it is treated as a removed concert plus a new one,
  and the two are likely to show up as duplicates (same artist and date). Automatic move detection
  is out of scope.
- **Concert moved to a different source**: same as above. The missing copy and the new copy are
  grouped in Duplicates, which makes it easy to spot.
- **Unreadable files**: files the app can't read (permissions, corruption) are skipped, and the
  sync summary lists them with the reason. The sync doesn't stop.
- **Non-media files**: images, text files, cue sheets and similar files inside a concert are not
  listed as concerts.
- **Very large library**: 10,000 concerts across all sources sync to completion, and the app stays
  usable during the sync.
- **Unknown or partial details and duplicates**: concerts with an unknown artist or an unknown or
  partial date (only a year, or a year and month) are never grouped as duplicates, to avoid false
  matches.
- **Partial dates**: a concert with only a year or a year and month is shown as such ("1997",
  "1997-06") and sorts before full dates in the same period.
- **Sync interrupted**: if the app is closed during a sync, concerts found so far are kept. No
  concerts are marked missing for an interrupted sync, and the next sync completes the rest.
- **Wrong online match**: an artist image belongs to a different artist with the same name. The
  owner identifies the right artist (FR-044), or rejects the match (FR-036). Either way the artist
  isn't fetched again automatically (FR-045).
- **Uploaded image unusable**: a file or web address that isn't a readable image (or is over
  4 MB) is refused with a message, before anything is sent for a file, and the current artwork stays.
- **Refresh of an offline concert**: "Refresh from files" is disabled while the concert's source is
  offline or the concert is missing from disk.
- **No online match or lookup failure**: the fetch reports "No image found" or the error for that
  artist, and moves on. Concerts keep their current poster.
- **Very large or unusual images**: images are resized for display. Images that can't be read are
  skipped, and the next artwork source is used.
- **Artwork cache deleted**: if the app's artwork copies are removed, the next sync recreates the
  local ones, and online images can be fetched again. Generated posters always work.

## Requirements *(mandatory)*

### Functional Requirements

**Sources and syncing**

- **FR-001**: The owner MUST be able to add any number of source folders, give each source a
  name (defaulting to the folder's name), rename it and remove it.
- **FR-002**: The app MUST scan each source folder, including all subfolders, and catalog every
  concert it finds, using these rules in order:
  1. Media files directly in the source folder are each one concert.
  2. In any other folder, if two or more media files have different dates in their names, each
     media file in that folder is one concert (a folder of single-file shows).
  3. Otherwise, a folder that contains media files is one concert. Its media files, including
     those in disc subfolders (such as "CD1", "Disc 2" or "VIDEO_TS"), all belong to it.
     3a. Its extras folders ("Extras", "Bonus", "Bonus tracks", "Featurettes", "Special Features",
     "Behind the Scenes") belong to it as **extras**: listed apart and played one at a time (web
     concert page, TV concert screen), never part of the show's length, quality, playback, setlist,
     chapters or progress. An extras folder whose parent has no media of its own is just a folder.
     Concerts scanned from extras folders before this rule become missing; the owner removes them.
  A concert's identity is its source plus its location relative to that source's folder.
- **FR-003**: The app MUST recognize audio and video concert files (at minimum FLAC, MP3, WAV,
  AAC/M4A, OGG, MKV, MP4, AVI, VOB) and ignore other files.
- **FR-004**: For each concert, the app MUST determine artist, date, venue and city from embedded
  file tags when they exist, and otherwise from the folder and file names. Fields it can't
  determine MUST be marked "Unknown".
- **FR-005**: The owner MUST be able to change a source's folder location. Its concerts, notes and
  corrections are kept, and the next sync matches concerts by their location within the source.
- **FR-006**: The app MUST refuse a source folder that is the same as, inside, or contains an
  existing source's folder.
- **FR-007**: For each concert, the app MUST record its source, format (file type, such as FLAC or
  MKV), media type (audio or video), location within the source, total size and the date it was
  added to the catalog.
- **FR-008**: The owner MUST be able to start a sync of all sources, or of one chosen source. Syncs
  MUST only start when the owner asks. The app MUST NOT sync automatically or watch folders in the
  background.
- **FR-009**: A sync of a source MUST add new concerts, update the scan-derived details of
  existing ones, mark concerts that are no longer found as "Missing from disk", and keep all notes,
  corrections and duplicate decisions. Unreachable sources MUST be skipped without marking any of
  their concerts missing.
- **FR-010**: After each sync, the app MUST show a summary for each source: concerts added,
  updated and missing, files skipped with reasons, or "Offline" if the source was skipped.
- **FR-011**: The app MUST show each source's name, location, status (online or offline), number
  of concerts and last sync time.
- **FR-012**: The app MUST NOT modify, rename, move or delete any media file, nor any file it did
  not create (Constitution Principle IV). It MAY add sidecar files only as allowed by FR-055.

**Browsing, search, sort and filter**

- **FR-013**: The app MUST show the catalog as one combined list across all sources, where each
  row shows artist, date, venue, city, format and source name. Rows MUST indicate concerts that
  have notes, are missing from disk, belong to an offline source, or have duplicates.
- **FR-014**: The owner MUST be able to search with free text matched against artist, venue, city
  and notes. Matching MUST ignore case and accents, and match partial words.
- **FR-015**: The owner MUST be able to sort by date, artist, venue or date added, in ascending or
  descending order. The default sort is date, newest first. Artist sorting MUST ignore a leading
  "The", "A" or "An" (the article is shown dimmed).
- **FR-016**: The owner MUST be able to filter by artist, year or year range, format, media type
  (audio/video), source, "has notes", "missing from disk" and "has duplicates", and choose to hide
  duplicate copies that aren't preferred. Multiple filters combine (all must match).
- **FR-017**: Search, sort and filters MUST work together, show the number of matching concerts,
  and be clearable in one action.
- **FR-018**: The current search, sort, filter and view (grid or list) state MUST be part of the
  page address, so it can be bookmarked and restored (Constitution Principle V).

**Concert details, notes and corrections**

- **FR-019**: The owner MUST be able to open a concert to see all its details, its source, its list
  of files, and any duplicates of it.
- **FR-020**: The owner MUST be able to write and edit free-text notes per concert. Notes MUST be
  saved automatically, without a separate save step.
- **FR-021**: The owner MUST be able to correct artist, date, venue and city for a concert. The
  correction MUST take precedence over scanned values, survive syncs, and be revertible to the
  scanned value.
- **FR-022**: The owner MUST be able to remove a concert that is "Missing from disk" from the
  catalog, after confirming. Concerts still present on disk can't be removed from the catalog
  (they would return on the next sync).

**Duplicates**

- **FR-023**: The app MUST treat two or more concerts as duplicates of each other when their
  artists match (ignoring case, accents and surrounding spaces) and their dates are the same full
  date (year, month and day). Corrected values are used where they exist. Concerts with an unknown
  artist, or an unknown or partial date, are never duplicates. Duplicates can be in the same
  source or in different sources, and concerts missing from disk are included.
- **FR-024**: The app MUST provide a Duplicates view that lists every duplicate group with, for
  each copy, its source, format, media type, size, location and status. Groups are sorted by
  artist and then date.
- **FR-025**: The owner MUST be able to mark one copy in a group as preferred, and change or clear
  that choice.
- **FR-026**: The owner MUST be able to dismiss a group as "not duplicates". A dismissed group is
  hidden until its set of copies changes (a copy is added or removed), and then it is shown again.
- **FR-024b**: The owner MUST be able to join a concert into another when the scanner split one show
  into several (a "Part 2" file, a second disc folder): Fix details & artwork → Files & name → "Same
  show in other files" lists the concerts of the same source and artist (same matched film first).
  A joined concert is either **part of the show** (its videos play after the concert's own, in name
  order, read without the extension so "Live.m4v" comes before "Live - Part 2.mp4") or **extras**
  (listed under Extras, played apart). The join is kept as a rule (`concert_join`) applied at every
  sync and "Refresh from files", so the member never comes back as a concert of its own; joining moves
  its corrections, pinned match and pictures (where the concert has none), My list, progress,
  viewings, playlists and series answers to the concert, keeping file ids. Same source only. "Split
  off" removes the rule and the member returns as a fresh concert. Files and folders are never moved;
  the rule is exported in backups and left out of the published copy.
- **FR-027**: Duplicate detection MUST always reflect the current catalog (after syncs,
  corrections, removals and imports). It never changes or deletes files.

**Data, privacy and backup**

- **FR-028**: All catalog data MUST be stored on the owner's machine, and the app MUST work fully
  without a network connection (Constitution Principles I and II).
- **FR-029**: The owner MUST be able to export the whole catalog, including sources, corrections,
  notes, duplicate decisions and poster choices, to a single human-readable file.
- **FR-030**: The owner MUST be able to import an export file to rebuild the catalog. If the
  catalog already has data, the app MUST warn that import replaces it and require confirmation.
- **FR-031**: Every catalog record MUST have a globally unique identifier that stays the same
  across export, import and a future move to another database.
- **FR-032**: The owner MUST be able to export the catalog as a single Postgres-compatible file
  that creates the tables and loads every record into an empty Postgres database (such as
  Supabase) with the same identifiers. Artwork image files are not included in this file; the
  export tells the owner where they are stored, so they can be uploaded separately.

**Artwork**

- **FR-033**: Each concert MUST have a poster and a backdrop. The owner's explicit choice (FR-036)
  comes first, then owner-supplied artwork (FR-046). Otherwise they are chosen in this order:
  1. sidecar artwork next to the media, in Kodi/Jellyfin naming (`poster.jpg`, `folder.jpg`,
     `cover.jpg`, `<name>-poster.jpg`; backdrops `fanart.jpg`, `backdrop.jpg`, `<name>-fanart.jpg`);
  2. the concert's official cover/backdrop found online (FR-050);
  3. cover art embedded in its media files;
  4. a frame taken from its video, for video concerts, when the machine can extract frames;
  5. the artist's image found online (FR-035) — band photos represent a band (group cards, band
     pages), so a concert uses its own artwork first;
  6. a generated poster showing artist, date and venue, with colors derived from the artist's
     name, so the same artist always looks the same.
- **FR-034**: The app MUST store its own copies of artwork, resized for display, in the app's data
  area; artwork is written next to media only as opt-in sidecars (FR-055). Artwork MUST show while
  a source is offline.
- **FR-035**: Online artwork MUST be off by default. When the owner turns it on, they can fetch
  artist images (portrait, wide backdrop and logo, where available) for all artists or for one
  artist. Fetching MUST only happen when the owner asks, MUST send only artist names, and MUST
  save the images locally so they keep working offline (Constitution Principles I and II).
- **FR-036**: The owner MUST be able to see every image available for a concert and choose which
  one is its poster and which is its backdrop. The choice MUST survive syncs. The owner MUST be
  able to reject a wrong online artist match, which removes those images for that artist.

**Fixing wrong matches**

- **FR-044**: The owner MUST be able to "Identify artist": search online with editable search
  text, see up to 10 candidates (name, a short description that tells same-name artists apart,
  country, years active, and an image when one is available), and pick one, or choose "None of
  these". This is subject to FR-035: only the search text and the chosen artist's identifier are
  sent, and only when the owner asks.
- **FR-044a**: Picking a concert in Fix → Concert poster (TMDb or MusicBrainz) MUST also fill the
  concert's empty date, venue and city as ordinary corrections, and say which. The date the text
  names (overview, TMDb tagline) wins; the release year is used only when the text names none, and
  the message says it is the release year. A date already set is never replaced, only made more
  precise when the years agree (2005 → 2005-05). Only the TMDb id is sent for the details
  (`src/lib/fix/match-details.ts`).
- **FR-045**: A match the owner picked (or "None of these") MUST be pinned. "Fetch artist images"
  for all artists MUST NOT change a pinned artist. The owner can unpin it to allow automatic
  lookup again.
- **FR-046**: The owner MUST be able to supply their own artwork for a concert (poster or backdrop)
  or for an artist (poster, backdrop or logo), by uploading an image file or by giving an image
  web address, which is downloaded once when they submit it. Owner-supplied artwork MUST take
  precedence over every automatic source in FR-033, MUST be stored like other artwork (FR-034),
  and MUST survive syncs and fetches. The owner can remove it.
- **FR-047**: The owner MUST be able to "Refresh from files" for one concert. This reads that
  concert's files again (tags, name and local artwork) without a full sync, shows which scanned
  values changed, and keeps all corrections, notes and choices.
- **FR-048**: The owner MUST be able to "Reset to scanned details" for one concert, which removes
  all its corrections at once after confirmation.
- **FR-049**: The owner MUST be able to rename an artist across all concerts at once. This sets the
  artist correction on every concert whose effective artist matches (ignoring case and accents),
  shows how many concerts will change before applying, and can be undone per concert with
  FR-048 or FR-021.

**Official covers, quality and band information**

- **FR-050**: When online artwork is on (FR-035), the owner MUST be able to fetch each concert's
  official poster and backdrop: from TMDb first (requires the owner's TMDb API key, entered in
  Settings), then from MusicBrainz/Cover Art Archive. Only artist, title and year are sent. Matches
  can be fixed with "Identify" (FR-044, extended to concerts) and are pinned once chosen.
- **FR-051**: The app MUST read each media file's technical quality locally and show Netflix-style
  badges: resolution class (SD, HD, Full HD, 4K), HDR (HDR10, HLG) and Dolby Vision, audio format
  (Dolby Atmos, DTS:X, 7.1, 5.1, Stereo) and, for audio, Lossless/Hi-Res with bit depth and sample
  rate (e.g. "Lossless 24-bit/96 kHz"). Badges appear on the concert page and the hover card; the
  best resolution badge appears on posters.
- **FR-052**: The concert page MUST show full technical details per file: resolution, video codec,
  bit depth, frame rate, HDR format, audio codec, channels/layout, sample rate, bit depth, bitrate.
- **FR-053**: When online information is on, the concert page MUST show an "About the band"
  section: biography (TheAudioDB, else the Wikipedia summary), genre, origin, formed year, band
  photo; the band logo, when available, replaces the text title in the hero.
- **FR-054**: The concert page MUST show the band's other concerts in the collection as a shelf.
- **FR-055**: Sidecar files (Constitution Principle IV): the app MUST read existing `.nfo` files
  (Kodi/Jellyfin `<movie>` format: title, year, premiered, plot, genre, studio) and sidecar artwork
  on every sync; NFO values rank above names and tags. The owner MAY turn on "Save metadata and
  artwork to the folder" per source, or use "Save to folder" on one concert; the app then writes
  `movie.nfo`, `poster.jpg`, `fanart.jpg`, `clearlogo.png` (folder concerts) or `<name>.nfo`,
  `<name>-poster.jpg`, `<name>-fanart.jpg` (single-file concerts). It MUST NOT overwrite a file it
  did not write, MUST record every file it wrote, and MUST never write to an offline or read-only
  source.

**Bands**

- **FR-056**: The app MUST offer a Bands view (like YouTube Music's artists): a grid of bands with
  their photo (round), name, number of concerts and genre, sortable A–Z, by number of concerts or
  by most recently added; each band opens a band page with its backdrop and logo, the "About"
  information (FR-053) and all of its concerts in the collection (sortable, newest first by default).
- **FR-057**: The catalog MUST offer sorting by concert date (newest/oldest), artist A–Z/Z–A, show
  title A–Z, and recently added, and filtering by genre (from band information) and media type, in
  addition to FR-016. Search (FR-014) also matches show titles.

**Artists: smart recognition and combining**

- **FR-063**: Sync MUST recognize an artist from context: a show folder whose name starts with its
  parent folder's name belongs to that artist ("David Gilmour/David Gilmour Live at the Circus
  Maximus BD2" → David Gilmour, show "Live at the Circus Maximus"; disc markers such as BD1, CD2 or
  Disc 1 are ignored), and a name or title that starts with an artist already in the catalog (with
  2+ concerts or identified online) is that artist ("Pink Floyd Shine On Live" → Pink Floyd).
  Collaborations ("Eric Clapton & Steve Winwood", "Slash ft. Myles Kennedy") are left alone, and
  corrections always win.
- **FR-064**: The owner MUST be able to combine two artists, like merging faces in Google Photos:
  "Same artist as…" on a band page (search the other bands by name and photo, confirm), and "Same
  artist?" suggestions on the Bands page with "Combine" and "Not the same" (remembered). Combining
  moves every concert as an artist correction; the emptied artist's online info is removed. While
  correcting an artist, existing band names are suggested. Dev mode only, like all edits.

**Setlist (chapters)**

- **FR-065**: A concert page MUST show its setlist when one can be read without modifying media:
  named chapters inside its video files (song titles with start times; unnamed or "Chapter 01"
  style chapters are ignored, in any language: see spec 006 FR-002), or, for folders holding one file per song ("01. Title.mkv"), the
  files in order with their durations. The published copy shows it too (titles and times only).
- **FR-066**: "Save to folder" (and opted-in sync) MUST also write each video's named chapters as an
  OGM chapter file `<video name>.chapters.txt`, and append the setlist to the NFO plot (Kodi and
  Jellyfin show it); Concert Vault ignores that appended setlist when reading NFOs back. The usual
  ownership rule applies: never overwrite a file the app didn't write.
- **FR-067**: A Stats page MUST show the catalog's totals (concerts, artists, files, playing time, size on
  disk, concerts with notes), how many concerts are complete, and breakdowns by picture quality, sound
  extras, decade, genre, most-collected artists and source. A concert is complete when it has an
  artist, a date, a venue, a cover (not a video frame) and matched band info; a setlist is counted
  separately. Concerts whose files are missing and open duplicate groups are called out.
  *Amended 2026-12-09 (spec 006 FR-012)*: the headline percentage is the share of all details filled
  in, the setlist included, rounded down; "complete" above still decides the "Fix the N that need work"
  link.
  *Amended 2026-12-22*: the page reads in three parts, each shown once: "Fix up the library" (the
  headline share above the list of gaps), your watching (the TV-style overview for the last 7–180 days
  with the bands watched most, then one all-time line and the weekly/monthly charts, most watched
  concerts and songs, unfinished ones), and the collection (totals and breakdowns, plus concert
  recordings by running time). Fix-up comes first while any concert is incomplete, has missing files or
  sits in an open duplicate group (a missing city or setlist alone doesn't count); otherwise it goes
  last. The number of library folders is left to the Sources breakdown.
- **FR-068**: Every "missing" count on the Stats page MUST link to the catalog list of exactly those
  concerts (`missing=` in the catalog URL), and the catalog MUST show that filter with a way to clear it.
  *Amended 2026-12-22*: while editing, each concert in such a list MAY be ignored for that detail (a
  home video has no venue, a bootleg no poster; band info is ignored per band). An ignored gap leaves the
  list, the Stats counts and the suggestions, and counts as filled in the headline; the list links to the
  ignored ones (`ignored=1`), where Stop ignoring brings one back. Kept in `missing_ignore`, exported in
  backups.
- **FR-069**: A concert page MUST offer "Play in VLC" on this Mac (works in production too; not in the
  published copy). It opens the concert's files in natural order as a VLC playlist, or a Blu-ray folder
  (`BDMV`) as a disc, is disabled while the drive isn't connected, and explains when VLC isn't installed.
  Files are only read; nothing leaves the Mac.
- **FR-070**: Settings MUST be one area with a menu of pages: Library (Sources, Stats) and Data &
  sharing (Covers & band info, Backup & export, Publish to the web). `/settings` opens Sources; the old
  `/sources` and `/stats` addresses redirect to their new pages.
- **FR-071**: With the owner's fanart.tv personal key, identified bands MUST get fanart.tv images (HD
  backgrounds, photos, logo; up to 4 backdrops and 3 photos per band, most liked first), looked up by
  MusicBrainz id only and asked once per band. A band backdrop MUST rank above a concert's video frame
  (not above its own sidecar, embedded or online backdrop). Images whose shape is far from their slot
  (e.g. square covers as 2:3 posters) MUST be shown whole on a blurred copy of themselves instead of
  cropped; video frames are always cropped; older stored images are re-fitted once.
- **FR-072**: In "Fix details & artwork", the owner MUST be able to add one image (file up to 4 MB, or
  a web address) and use it as the poster, the backdrop or both, each cropped or fitted to its shape and
  put in use. The original is kept in the data folder so one of the owner's images can later be used
  for the other use without uploading it again; the owner MAY keep several images per use. The Artwork
  tab MUST show Poster and Backdrop side by side, the image in use marked, "Pick automatically" to undo
  a pick, and "Find online images": on request only, every poster and backdrop of the concert's matched
  TMDb film and the band's fanart.tv images (plus its album cover for a MusicBrainz release match).
  Picking a cover in the Concert cover tab MUST put it in use. Every search and save MUST show that it
  is working (spinner, placeholders).
- **FR-073**: A band page MUST let the owner choose the band card photo (catalog band card, Bands list,
  About) and the band page backdrop from the band's own images and its concerts' images, or add one
  image for both; "Pick automatically" undoes the choice. A pick that disappears falls back silently.
- **FR-074**: Picture quality MUST be shown in three tiers, 4K · HD · SD (Full HD counts as HD; the
  stored measurement keeps them apart), each in its own colour (4K blue, HD green, SD amber, the Stats
  chart's colours) on badges, poster corners and the list view; the tier is always written, never
  colour alone. A band card shows the band's best tier.
- **FR-075**: The catalog toolbar MUST be two rows: search, sort, duplicates, group by band and the
  grid/list switch; then the genres as chips with counts in a row that scrolls sideways, and the active
  filters with "Clear". There is no media (video/audio) control (old links still work). A band card
  shows only a count badge (the caption says "N concerts"). Posters rise in one after another on load
  and lift, glow in their own colours and show a sheen on hover or focus; band stacks fan out. All
  motion respects "reduce motion".
- **FR-076**: A concert page MUST show breadcrumbs (Concerts › band › concert; Concerts keeps the
  catalog's filters), then the band logo or name with the show title, one line of facts (date, place
  when there is no show title, duration, quality badges), the description, one row of actions (Play
  first) and a quiet line of file details (format, size, drive, offline in amber).
- **FR-077**: The app MUST carry its logo (the vinyl mark and the "Concert Vault" wordmark) in the top
  bar, and a favicon, an Apple touch icon and a web app manifest (192, 512 and maskable icons) in both
  the local app and the published copy.
- **FR-078**: "Identify band" MUST fall back to TheAudioDB when MusicBrainz fails or finds nothing,
  and MUST say when neither could be reached instead of showing "no results".

**Publishing (read-only web copy)**

- **FR-058**: The owner MUST be able to publish a static, read-only snapshot of the catalog
  (`pnpm publish:site`, and a "Publish" action in Settings) to Netlify. Publishing only happens when
  the owner asks.
- **FR-059**: The snapshot MUST include concerts (effective details, show titles, dates, quality
  summary, plot), notes, band information, and artwork (resized copies), and MUST exclude local
  folder paths, source/drive names, media file names and per-file details.
- **FR-060**: The published site MUST require a password for every request (pages, data and
  images). The password is set by the owner and never stored in the published files.
- **FR-061**: The published site MUST offer Home, Concerts (search, sort, genre filter, band
  grouping), band pages and concert pages; it MUST NOT offer sync, settings, editing, online lookups
  or sidecar writing, and MUST make no requests other than to itself.
- **FR-062**: Republishing MUST replace the previous snapshot completely; the local catalog remains
  the only source of truth.

**Look and feel**

- **FR-037**: The app MUST use a dark, artwork-led visual design similar to streaming services
  (Netflix, Cinaura): a near-black background, posters as the main visual element, high-contrast
  white type, and a single accent color for focus and active states.
- **FR-038**: The home screen MUST show a featured concert (a large backdrop with artist, date,
  venue and a "View details" action) above horizontal shelves: "Recently added", "Needs
  details" (unknown artist or date), "Video concerts", "Audio concerts", one shelf per decade
  present in the catalog, and up to 5 shelves for the artists with the most concerts. Empty shelves
  are hidden. Each shelf links to the catalog list filtered the same way. The featured concert
  changes each day, chosen from concerts that have real (not generated) artwork.
- **FR-039**: Posters MUST use a 2:3 shape. When a poster is hovered or focused, it MUST expand
  to a wide card showing artist, date, venue, format and total duration, without moving other
  items on the page.
- **FR-040**: The catalog page MUST offer a poster grid (the default) and a compact list view.
- **FR-041**: The concert detail page MUST show the backdrop full-screen behind a dark gradient,
  with the artist as a large title (or the artist's logo when available) and the details as
  chips, followed by notes, corrections, files and duplicates.
- **FR-042**: Every screen MUST be fully usable with the keyboard, with a visible focus ring. Motion
  MUST be reduced when the operating system's "reduce motion" setting is on, and text MUST meet
  WCAG AA contrast against its background.
- **FR-043**: Images MUST load progressively (a blurred or color placeholder first) and MUST NOT
  cause the page layout to shift while loading.

### Key Entities

- **Source**: one folder the owner added. Has a name, a location, its status (online or offline,
  checked when needed), and the time of its last completed sync. Owns its concerts.
- **Concert**: one recorded show in one source. Has scanned artist, date (full or partial), venue
  and city; the owner's corrections to those fields; format; media type; location within its
  source; total size; total duration (when known); date added; status (present or missing from
  disk); notes; whether it is the preferred copy in its duplicate group; and the owner's chosen
  poster and backdrop, if any. Has one or more media files.
- **Artwork**: one image, either for a concert (from its folder, embedded cover art or a video
  frame), for an artist (fetched online), or supplied by the owner for either. Has its origin
  (folder, embedded, video frame, online or manual), role (poster, backdrop or logo),
  dimensions and a dominant color for placeholders. The app keeps its own resized copy.
- **Setting**: the owner's preferences, such as whether online artwork is turned on.
- **Media File**: one audio or video file that is part of a concert. Has its name, location,
  format, size and (when available) duration.
- **Note**: the owner's free text attached to one concert, with the time it was last edited.
- **Duplicate Group**: the concerts that share the same normalized artist and full date. It is
  derived from the catalog and not stored. Only the owner's decisions are stored: which copy is
  preferred, and dismissals (along with the set of copies that was dismissed).
- **Sync Result**: the outcome of one sync. Has a start and end time, which sources it covered,
  and per source the counts of concerts added, updated and missing, the skipped files with
  reasons, or "Offline".

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Starting from a fresh install, the owner can add their first source and see their
  first concerts listed in under 2 minutes for a source of 1,000 concerts.
- **SC-002**: For folders that follow a common "Artist - Date - Venue" naming pattern, at least 95%
  of concerts are listed with the correct artist and date without manual correction.
- **SC-003**: With 10,000 concerts across all sources, search, sort and filter results appear with
  no noticeable delay (under 0.2 seconds) as the owner types or changes criteria.
- **SC-004**: The owner can find a specific concert they remember (by artist, venue, year or a word
  in their notes) in under 15 seconds.
- **SC-005**: Across syncs, restarts, source location changes and an export–import round trip,
  100% of notes, corrections and duplicate decisions are preserved.
- **SC-006**: After any sync or use of the Duplicates view, the media files in every source are
  byte-for-byte identical to before (0 files changed, moved or deleted).
- **SC-007**: Every core feature works with the machine's network connection turned off.
- **SC-008**: In a test collection with known duplicate shows, 100% of same-artist, same-date
  copies with known full dates are grouped, and no concerts with different artists or dates are
  grouped together.
- **SC-009**: With one source offline, syncing all sources completes for the others, and 0
  concerts from the offline source are marked missing.
- **SC-010**: The Duplicates view opens in under 1 second with 10,000 concerts.
- **SC-011**: 100% of concerts show a poster (real or generated). No broken or empty image is ever
  shown.
- **SC-012**: With 10,000 concerts, the home screen shows its first shelves in under 1 second,
  and scrolling and hovering stay smooth, with no visible stutter.
- **SC-013**: With online artwork off, 0 network requests leave the machine during a full session.
  With it on, requests happen only during a fetch the owner started, and contain only artist
  names.
- **SC-014**: A Postgres export of a 10,000-concert catalog loads into an empty Postgres database
  without errors, and the record counts and identifiers match the app's.
- **SC-015**: The owner rates the look as comparable in polish to a streaming service, after
  using it with their real collection.
- **SC-016**: Quality badges match the files' real properties (checked against ffprobe) for 100%
  of a sample of 20 concerts, including at least one 4K/HDR and one Atmos file if present.
- **SC-017**: With online lookup on and a TMDb key, at least 80% of video concerts named
  "Artist - Title [Year]" get an official poster without manual identification.
- **SC-019**: A published snapshot of 150 concerts builds and deploys in under 3 minutes and its
  pages load in under 2 seconds on a phone; 0 occurrences of local paths or source names are found
  in the published files.
- **SC-018**: After "Save to folder", Kodi or Jellyfin shows the same title, year and poster for
  the concert; no media file's checksum changes.

## Assumptions

- There is a single owner and no sign-in. The app runs on the owner's own machine
  (Constitution Principle I).
- Syncing is manual (FR-008). Automatic syncing, syncing on start and folder watching are out of
  scope.
- "Sync" means updating the catalog from the folders. It never copies, moves or deletes files
  between folders (Constitution Principle IV).
- Duplicates are reported, never deleted. Removing extra copies from disk is out of scope, and
  would require amending Constitution Principle IV.
- Duplicate detection is by show (artist and date). Byte-level comparison of identical files is
  out of scope.
- The app is a catalog. Playback (in the app or by opening files in another player) is out of
  scope and may be a later feature.
- Online lookups cover artist identification and images (FR-035, FR-044), official concert covers
  (FR-050) and band information (FR-053). Setlists and per-track metadata are out of scope.
  Concert details are fixed manually (FR-021, FR-049), by refreshing from files (FR-047), or by
  editing the sidecar `.nfo` (FR-055).
- Moving the catalog to Supabase or any hosted database is out of scope; the only hosted form is
  the published read-only snapshot (User Story 8). This feature only makes
  the data ready for that move (FR-031, FR-032). Doing the move would require amending
  Constitution Principles I and II.
- Extracting video frames depends on a frame-extraction tool being available on the machine. When
  it isn't, video concerts fall back to the next artwork source (FR-033), and the app says so once.
- User-made collections and favorites (as in Cinaura) are out of scope; shelves are generated
  from the catalog.
- Tags, ratings and favorites beyond free-text notes are out of scope; notes cover personal
  annotation for now.
- The owner's folder and file names are mostly consistent (for example "Artist - YYYY-MM-DD -
  Venue, City"). Unusual naming is handled with manual correction (FR-021) rather than
  configurable parsing rules.
- The export file format is a human-readable structured text format. The exact format is decided
  during planning.

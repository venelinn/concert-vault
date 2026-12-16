# Feature Specification: Chapters (song lists for concert videos)

**Feature Branch**: `main` (the owner works on main)

**Created**: 2026-12-09

**Status**: Implemented (written after the fact, from the work done 2026-12-05 to 2026-12-09)

**Input**: User description: "Many of my concert videos have no song list: no chapters, or chapters
named 'Chapter 01' or 'Епизод 02'. I have a separate app, Concert Chapters, that looks up the setlist
and drafts where each song starts. Concert Vault should show which videos still need a song list, open
that app for one video, let me check the draft, and take the result back as the concert's setlist. I
want to avoid heavy work where it isn't needed."

## Context

Concert Vault reads a concert's setlist from named chapters in its video, from a `<video>.chapters.txt`
file next to it, or from one-file-per-song folders (spec 001 FR-065, FR-066). It never drafted chapters
itself, and still doesn't.

Drafting is done by the owner's separate **Concert Chapters** app, a local program in the folder beside
Concert Vault (or wherever `CONCERT_CHAPTERS_HOME` points). Concert Vault starts it for one video, shows
its page inside Settings, and reads the finished chapters back. The app has its own repository, rules
and tests; this spec covers only Concert Vault's side.

No plan, tasks or contracts files exist for this feature: it was built directly. The code is the
reference: `src/lib/chapters/` (`tool.ts`, `queue.ts`), `src/actions/chapters.ts`,
`src/components/ChaptersWorkspace/`, `src/components/ChaptersQueue/`, `src/app/settings/chapters/`,
`src/lib/setlist.ts`, tests in `tests/unit/chapters-tool.test.ts` and `tests/unit/setlist.test.ts`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See which videos have no songs (Priority: P1)

The owner opens Settings → Chapters and sees every concert video that has no song list yet, with artist,
title, venue, date and length, and a "Fix chapters" action on each.

**Why this priority**: it is the to-do list; without it the owner has to find the gaps by hand.

**Independent Test**: with a catalog that has videos with and without named chapters, the list shows
exactly the ones without; the Stats page's "Setlist … missing" count leads to the same concerts.

**Acceptance Scenarios**:

1. **Given** a concert video of 20 minutes or more with no chapters, **When** the owner opens
   Settings → Chapters, **Then** the video is listed.
2. **Given** a video whose chapters are all placeholders ("Chapter 01", "Епизод 02", "Episode 3",
   "Глава 4", "Part 5", "00:12:34"), **When** the list is built, **Then** the video is listed, and the
   concert page doesn't show those placeholders as songs.
3. **Given** a video shorter than 20 minutes that has chapters of its own, **When** the list is built,
   **Then** it is listed too (a short film cut into numbered chapters still wants their names).
4. **Given** a video with named chapters, a `.chapters.txt` file, or a one-file-per-song folder, **When**
   the list is built, **Then** it isn't listed.

---

### User Story 2 - Draft and check the chapters for one video (Priority: P1)

From the list or from a concert page the owner opens the Chapters page for one concert. Nothing heavy
starts on its own: the page explains what drafting does, and the owner presses "Fix chapters" (or "Open
the draft" when one already exists). The Concert Chapters app then appears inside the page, where the
owner checks and corrects the draft.

**Why this priority**: this is the feature.

**Independent Test**: open `/settings/chapters/<slug>` for a listed video; confirm the app isn't running
until the button is pressed, then that its page appears and belongs to that video.

**Acceptance Scenarios**:

1. **Given** the Chapters page for a concert, **When** it opens without `?start=1`, **Then** no app is
   started and the page shows what starting will do.
2. **Given** the owner pressed "Fix chapters", **When** the app is up, **Then** its page is shown in a
   frame beside the Settings menu, started with only the video's path and the concert's artist, date,
   venue and city.
3. **Given** a draft already exists for this concert, **When** the page opens, **Then** it says so and
   offers "Open the draft", which is quick and keeps earlier corrections.
4. **Given** a session is open for one concert, **When** the owner opens another concert's Chapters page
   and starts it, **Then** the first session is closed (one session at a time).
5. **Given** an open session, **When** the owner leaves the page by any link, **Then** the app is closed.
6. **Given** the owner wants to see which recording this is, **When** they press "Play in VLC" (first in
   the bar), **Then** the concert opens in VLC as on the concert page.

7. **Given** a concert with more than one video that qualifies (a show on two discs), **When** the
   Chapters page opens, **Then** a "Video" switch at the top names each video, the page is for one of
   them (`?part=N` in name order; the longest when none is named), and choosing another closes the open
   session and shows that video's draft. Starting, Done and "Put chapters into the video…" all act on
   the chosen video, and Done keeps the owner on the page to go on to the next video. *(added 2026-12-16)*

---

### User Story 3 - Finish: keep the result (Priority: P1)

When the chapters are right the owner finishes in one of two ways, shown together at the end of the bar:

- **Put chapters into the video…** (the usual last step): the app writes the chapters into the video
  file or into a copy, after its own confirmation dialog. Concert Vault then reads the chapters back
  from the file.
- **Done: save chapters**: Concert Vault writes `<video name>.chapters.txt` next to the video, the video
  itself is not changed, and the owner is taken back to where they came from.

**Why this priority**: without it the corrected draft stays inside the other app.

**Independent Test**: finish each way on a test video; the concert page shows the songs afterwards and
the video is gone from the Settings → Chapters list.

**Acceptance Scenarios**:

1. **Given** a checked draft, **When** the owner presses "Done: save chapters", **Then** a
   `.chapters.txt` file is written next to the video through the sidecar writer, the concert shows its
   setlist, and the page returns to the list or concert page the owner came from.
2. **Given** a `.chapters.txt` that Concert Vault didn't write is already there, **When** the owner
   presses Done, **Then** the file is left untouched and the owner is told why.
3. **Given** the draft isn't on screen yet, **When** the page is shown, **Then** "Put chapters into the
   video…" is disabled.
4. **Given** the app reports it wrote chapters into the video, **When** Concert Vault re-reads the file,
   **Then** the concert shows the new chapters and a short confirmation says how many.

### Edge Cases

- The Concert Chapters app isn't built or not found: Settings → Chapters says so and how to fix it;
  starting returns a clear error.
- Online lookups are off (`online_artwork`): starting is refused with the usual "online is off" message,
  because the app looks the song list up online.
- The drive is not connected or the concert's files are missing: starting is refused.
- The concert has no video that qualifies: "This concert has no video long enough to split into songs."
- The app doesn't print its page address within 20 seconds, or exits: the start fails with a message and
  nothing is left running.
- A session started from an older build of the app keeps running that build until the page is left and
  opened again.
- Production build: none of this is offered (editing is dev-only).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Settings → Chapters MUST list concert videos without a song list: present (not missing),
  no named chapters, no chapter file, not a one-file-per-song folder, and either at least 20 minutes
  long or already carrying chapters of their own.
- **FR-002**: Chapter names that are only a generic word plus a number (chapter, chapitre, kapitel,
  capitulo, capitolo, scene, track, episode, episodio, епизод, глава, part) or only a time MUST count
  as unnamed everywhere a setlist is built (amends spec 001 FR-065).
- **FR-003**: A concert page MUST link to that concert's Chapters page when it has a qualifying video
  and editing is enabled. `/concerts/<slug>/chapters` redirects to `/settings/chapters/<slug>`.
- **FR-004**: Opening a Chapters page MUST NOT start the app. It starts only when the owner presses the
  start button, or when arriving with `?start=1` from a "Fix chapters" action; that mark is removed
  from the address so a reload doesn't start it again.
- **FR-005**: The app MUST be started without a shell, with the video's path as an argument, and given
  only artist, date (a full date or a year), venue and city for its lookups. It listens on this Mac only
  (`127.0.0.1`) behind a one-time key.
- **FR-006**: Only one session MAY be open at a time; opening another concert closes the previous one.
  Leaving the page closes the session. Stopping Concert Vault closes it too.
- **FR-007**: The app's drafts MUST stay in the app's own folder (`out/vault/<concert id>/`). Concert
  Vault reads a draft only to save it.
- **FR-008**: "Done: save chapters" MUST write `<video name>.chapters.txt` next to the video through
  `src/lib/sidecar/write.ts`, under the usual ownership rule (never overwrite a file the app didn't
  write), then return the owner to where they came from.
- **FR-009**: "Put chapters into the video…" MUST only ask the framed app to open its own write dialog;
  Concert Vault itself never writes into a media file. When the app reports that it wrote, Concert Vault
  MUST re-read the chapters from the file.
- **FR-010**: The bar MUST show Play in VLC first, and the two ways to finish together at the far end:
  "Done: save chapters" in the quiet style and "Put chapters into the video…" in the accent-tinted style.
- **FR-011**: Every action MUST be refused in production builds (`EDITING_ENABLED`), and starting MUST be
  refused while online lookups are off.
- **FR-012**: The Stats headline MUST be the share of all details filled in across concerts (artist,
  date, venue, city, cover, band info and setlist), rounded down, so it shows 100% only when nothing is
  missing (amends spec 001 FR-067). City and setlist are optional: a concert without them still counts
  as fully detailed, and when only they are missing the headline says how many of each. What needs work
  lists City after the required details; "Most popular cities" ranks the top 8 cities (spellings and
  case folded together) and links each to a catalog search.
- **FR-013**: For an MP4, M4V or MOV, the app's write dialog MUST offer "Convert to MKV (lossless)"
  (only MKV chapters can be changed in place), and say why "Change the original file" is unavailable.
  Converting copies every stream as it is into `.<name>.converting.mkv` beside the video (hidden, so a
  sync skips it), with the chapters; MP4 text subtitles become SRT and cover pictures MKV attachments.
- **FR-014**: The dialog MUST show progress while it copies and while it checks. The check MUST read the
  new file back and pass only if every video and audio stream's packets hash the same as the
  original's, every stream has as many packets as were read, codec, channels, sample rate, language
  and default flag match, starts and lengths match within 50 ms, and the chapters are in. The result
  MUST be shown per stream. A failed check removes the new file and leaves the original as it was.
- **FR-015**: After a passed check the owner MUST be able to play the new file in VLC, then either move
  the original to the macOS Trash (after a confirm step that names the file) or throw the MKV away.
  Keeping both is not offered: a folder with two videos is recognised as two concerts (see Open
  Questions). Leaving the page stops a conversion and removes its unfinished file.
- **FR-016**: When the original went to the Trash, Concert Vault MUST point the same `media_file` row at
  the MKV (same id, so playback progress and watch history stay), rename a loose-file concert with it,
  and read the chapters from the MKV. It accepts only that exact swap: same folder, same name with
  `.mkv`, the MKV present and the original gone.

### Key Entities

- **Chapters session**: the running app for one concert (concert id, process, page address). Held in
  memory only; nothing is stored in the database.
- **Draft**: the chapter file the app keeps up to date in its own folder while the owner corrects it.
- **Chapter file**: `<video name>.chapters.txt` next to the video, written by Concert Vault and tracked
  in `sidecar_file` like other sidecars.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: The owner can go from "a video without songs" to "the concert page shows its setlist"
  without leaving Concert Vault or touching a terminal.
- **SC-002**: Opening Settings → Chapters or a Chapters page uses no noticeable CPU until the owner asks
  for a draft.
- **SC-003**: After finishing either way, the video is no longer in the Settings → Chapters list.
- **SC-004**: No media file is ever changed by Concert Vault's own code. The only change to the owner's
  folders from the Chapters flow is a checked MKV and the original going to the Trash, both confirmed by
  the owner for that one video (constitution 3.8.0, Principle IV).

## Assumptions

- The Concert Chapters app is installed by building it in its own folder; Concert Vault doesn't build or
  update it.
- What the app does inside its page (lookup order, listening, using a video's existing chapter times,
  "Wrong songs?", writing into the video) belongs to that project and is not specified here.
- One owner, one Mac: no locking between several people opening sessions.

## Open Questions

- **Writing a copy**: when the app writes the chapters into a copy of the video, the original still has
  no songs. Whether the copy should replace the original in the catalog is undecided.
- **A folder that gains a second video**: the concert is recognised again as separate file concerts and
  the old entry goes "missing", losing its notes and corrections (seen with a Chris Rea folder). Carrying
  the entry over is not built.
- **Settings → Chapters lead text** still says "The video itself is never changed", which isn't true for
  "Put chapters into the video…".

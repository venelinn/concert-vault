# Feature Specification: Standalone TV app

**Feature Branch**: `main` (the owner works on main)

**Created**: 2026-12-07

**Status**: Draft

**Input**: User description: "The Google TV app must work with nothing but SMB file shares: on first start
the user adds a file server and picks concert folders; the TV scans them itself using the Mac scanner's
rules, reads Kodi `.nfo`, artwork and `.chapters.txt` setlists, and falls back to folder and file names.
Optional, opt-in, off by default: a Kodi-like online lookup for missing posters and band info. Rescans
run in the background and only pick up changes, within a 2 GB Chromecast. Everything the Mac adds becomes
an enhancement (a Mac-published catalog folder, pairing with the Mac). Supersedes spec 003 US6 and the
ROADMAP item 'TV app builds its own catalog'. Enables a public setup guide whose first path is: install
the APK, add your NAS, pick folders — no Mac needed."

## Context

Today the TV app only works with a Mac running Concert Vault: either paired with it (spec 002) or
reading the catalog copy the Mac publishes to a shared folder (spec 003). On a fresh install the first
screen asks for a Mac address and pairing code, and the file-server settings can only be reached after
pairing. A friend who has concerts on a NAS but no Mac (or doesn't want to run the Mac app) can't use
the TV app at all.

This feature turns that around: the TV app is complete on its own with just file shares, like Kodi.
The Mac app's catalog becomes an optional upgrade ("Make it better"), not a requirement.

Names (constitution 3.11.0): the TV app is **Concertio**; "the Mac app" in this spec is **Concertio
Manager**, the full experience. Online lookups from the TV are allowed by the constitution's "TV online
lookups" exception.

"User" below means whoever owns the TV and the file shares: the owner, or a friend running their own
copy of the app on their own TV and shares. Each TV's library is private to that TV.

## Clarifications

### Session 2026-12-30

- Q: Where does a standalone TV keep a copy of its own data (servers without passwords, library
  folders, My list, progress, playlists) so a reset or new TV doesn't lose it? → A: In an optional
  "Concertio folder" the user picks on a share, separate from the concert folders; the TV writes its
  settings backup and viewing data there and a new TV restores from it. Without one, data stays on the
  TV only.
- Q: Which TV features beyond browsing and playing must work on a standalone TV? → A: Home shelves,
  Concerts, search, sort, filters, My list, Continue watching and progress, plus playlists, watch
  history (On this day, recently watched) and song search across setlists. Band members, Collections
  and Stats stay Concertio Manager features.
- Q: If a standalone user later installs Concertio Manager, does the TV's Concertio folder become the
  Manager's catalog folder? → A: Yes. The Concertio folder uses the same layout as the spec 003
  catalog folder (per-TV viewing files, `tv-settings.json`); when a Manager starts publishing there it
  merges the TV's viewing data, and the TV switches to the Manager's catalog, keeping My list,
  progress and playlists.
- Q: Once online lookups are on, when does the TV look things up? → A: Automatically in the
  background: right after they are turned on for every concert missing artwork or band info, then for
  new concerts after each scan; low priority and paused during playback.
- Q: Should the server address accept a custom port? → A: Yes: `host` or `host:port`, 445 when no
  port is given, saved with the server and used for every connection.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Set up a new TV with only a file server (Priority: P1)

A user installs the app on a TV, adds their NAS (address, user, password), picks one or more folders
that hold concerts, and lands on Home while the first scan fills the library. No Mac, pairing code or
catalog folder is ever asked for.

**Why this priority**: without it nobody but the owner can use the app; it's the first step of the
public setup guide.

**Independent Test**: on a TV with the app freshly installed and no Mac running, add a file server,
pick a folder with a few concerts, and check they appear and play.

**Acceptance Scenarios**:

1. **Given** a fresh install, **When** the app starts, **Then** the first screen offers "Add a file
   server" as the main step, with connecting to a Mac or a Mac-published catalog as secondary choices.
2. **Given** the user enters a server's address, user and password, **When** they test or save it,
   **Then** the TV checks the login once and says what is wrong if it fails (can't reach, login refused,
   no access), without retrying a refused login.
3. **Given** a saved server, **When** the user browses its shares and folders and chooses "Add this
   folder", **Then** the folder is added to the library and the first scan starts.
4. **Given** the first scan is running, **When** the user is on Home, **Then** concerts appear as they
   are found, with a visible "Scanning…" status, and can be played straight away.
5. **Given** the TV restarts, **When** the app opens, **Then** it goes straight to Home with the
   library it had, without asking anything again.

---

### User Story 2 - The library describes itself from the folders (Priority: P1)

The TV turns what it finds in the folders into a browsable library: each concert with artist, title,
date, venue, poster/background artwork, quality and setlist where available, using the same rules the
Mac app uses.

**Why this priority**: a list of raw file names is not the product; this is what makes the standalone
app worth using.

**Independent Test**: point the TV at folders containing (a) a concert with a Kodi `.nfo` and
`poster.jpg`, (b) a folder named "Artist - YYYY-MM-DD - Venue" with no sidecars, (c) a Blu-ray folder
(`BDMV`), (d) a lone video file with its own `.nfo`, (e) a folder with extras and samples; check each
appears as one correct concert.

**Acceptance Scenarios**:

1. **Given** a folder of video files, **When** it is scanned, **Then** it becomes one concert; disc
   sub-folders (`BDMV`, `VIDEO_TS`, "Disc 1/2") belong to their parent concert; a lone video file with
   its own `.nfo` is one concert; extras, samples and trailers are skipped.
2. **Given** a Kodi `.nfo` (movie or music video), **When** the concert is scanned, **Then** its
   title, artist, date/year, venue, plot and performers come from it.
3. **Given** `poster.jpg`, `fanart.jpg`, `clearlogo.png` (or their `<name>-poster.jpg` forms) next to
   the media, **When** the concert is scanned, **Then** they are used as the concert's poster,
   background and logo.
4. **Given** a `.chapters.txt` setlist or chapters inside the video, **When** the concert is played,
   **Then** the setlist shows and can be used to jump to songs.
5. **Given** a concert with no sidecars, **When** it is scanned, **Then** artist, date and venue come
   from the folder or file name (as the Mac app parses them), and a generated poster is shown.
6. **Given** a scanned library, **When** the user browses, **Then** Home shelves, Concerts, search,
   sort and filters, My list, Continue watching and progress work as they do with a Mac catalog.
7. **Given** a scanned library with setlists, **When** the user makes playlists, watches concerts or
   searches for a song, **Then** playlists, watch history (On this day, recently watched) and song
   search across setlists work as they do with a Mac catalog; band members, Collections and Stats
   are not shown.

---

### User Story 3 - Rescans keep the library current (Priority: P2)

When the user adds, removes or renames concerts on the NAS, the TV notices on its next scan, which runs
in the background and only reads what changed.

**Why this priority**: libraries change; without rescans the user would have to start over.

**Independent Test**: with a scanned library, add one concert folder and delete another on the NAS,
then trigger "Scan now" (or wait for the automatic scan); check only those two change and the rest
keep their progress and My list.

**Acceptance Scenarios**:

1. **Given** a scanned library, **When** the app starts or the user picks "Scan now", **Then** a
   background scan looks only at folders that changed since the last scan.
2. **Given** a concert folder was renamed or moved, **When** it is rescanned, **Then** it keeps its
   My list entry, watched mark and progress if it is recognisably the same concert.
3. **Given** a folder can't be reached during a scan (server off), **When** the scan finishes, **Then**
   its concerts stay in the library, marked unavailable, rather than being removed.
4. **Given** a scan is running, **When** the user watches a concert, **Then** playback is not
   disturbed (no stutter or buffering caused by the scan).

---

### User Story 4 - Optional online lookup, like Kodi (Priority: P2)

A user can turn on online lookups. The TV then fills in what the folders lack — posters, backgrounds,
band photos and band info — sending only artist, title and year. It is off by default.

**Why this priority**: most downloaded concerts have no sidecars; artwork makes the library pleasant,
but everything works without it.

**Independent Test**: with lookups off, check the TV makes no internet requests; turn them on and check
concerts without artwork get posters and band info, and that concerts with local artwork keep theirs.

**Acceptance Scenarios**:

1. **Given** a new install, **When** the user hasn't changed anything, **Then** online lookups are off
   and the TV contacts no internet service.
2. **Given** lookups are turned on, **When** a concert has no poster or band info, **Then** the TV
   looks them up from free services that need no key, sending only artist, title and year.
3. **Given** the user enters their own TMDb key, **When** lookups run, **Then** TMDb is also used for
   film-style concerts; the key stays on that TV and is never shown in full or shared.
4. **Given** a concert has artwork or details from its folder, **When** lookups run, **Then** local
   artwork and `.nfo` details win over online results.
5. **Given** the internet is down or a service fails, **When** lookups run, **Then** browsing and
   playback are unaffected and the TV tries again later.

---

### User Story 5 - Fix a wrong match with the remote (Priority: P3)

When a concert's name or artwork is wrong, the user can fix the common cases with the remote: choose a
different online match, or go back to the name from the folder.

**Why this priority**: folder names and lookups will sometimes be wrong; full editing stays a Mac
feature.

**Independent Test**: on a concert with a wrong poster, choose "Fix match", pick another result, and
check the change survives a rescan.

**Acceptance Scenarios**:

1. **Given** a concert, **When** the user opens "Fix match", **Then** they see a short list of online
   matches (when lookups are on) and "Use folder name".
2. **Given** the user picks a match, **When** the library is rescanned, **Then** their choice is kept.

---

### User Story 6 - The Mac app as an upgrade (Priority: P3)

A user who also runs the Mac app can still connect a Mac-published catalog folder (spec 003) or pair
with the Mac (spec 002) for richer details, their own fixes and notes, and a shared My list and progress
across TVs. Adding it never breaks what the TV already found by itself.

**Why this priority**: keeps today's owner setup working; the new standalone path must not regress it.

**Independent Test**: on the owner's TV (catalog folder already set), install the update and check the
library, My list and progress are unchanged; then add a scanned folder not covered by the catalog and
check both sets of concerts appear once each.

**Acceptance Scenarios**:

1. **Given** an existing TV with a catalog folder, **When** the app updates, **Then** it keeps working
   exactly as before, without a setup screen.
2. **Given** a TV with both a catalog folder and scanned folders, **When** the same concert is in both,
   **Then** it appears once, using the catalog's details.
3. **Given** a standalone TV, **When** the user later connects a catalog folder, **Then** My list,
   progress and watched marks for concerts found in both are kept.
4. **Given** a standalone TV with a Concertio folder, **When** the user installs Concertio Manager and
   has it publish to that same folder, **Then** the Manager merges the TV's My list, progress, watched
   marks and playlists, and the TV switches to the Manager's catalog without losing them.

### Edge Cases

- A share holds tens of thousands of files, or very deep folders: the scan finishes without running
  the TV out of memory and can be stopped and resumed.
- A folder contains only audio (no video): it is a concert too, as on the Mac.
- An `.nfo` is malformed or in an unexpected format: the concert is still added from its folder name.
- Two servers offer a share with the same name: each folder belongs to the server it was picked from.
- The server's password changes: scanning and playback say "login refused" and point to the server
  settings; nothing is retried automatically.
- The user removes a folder from the library: its concerts disappear from the library, and their My list
  entries and progress are dropped; nothing on the server is touched.
- The TV loses power during a scan: the next start continues or redoes the scan without a broken
  library.
- Song previews (thumbnails per song) are not generated on the TV; the setlist shows without them.

## Requirements *(mandatory)*

### Functional Requirements

**Setup**

- **FR-001**: On a fresh install the app MUST offer adding a file server as the first step, and MUST
  NOT require a Mac, pairing code or catalog folder to reach a usable library.
- **FR-002**: Users MUST be able to add, edit, test and remove file servers (address, user, password),
  stored only on that TV. A refused login MUST NOT be retried automatically. The address MAY include a
  port (`host:port`); without one, port 445 is used, and the port is used for every connection to that
  server (testing, browsing, scanning, playback).
- **FR-003**: Users MUST be able to browse a server's shares and folders and add or remove library
  folders; the TV MUST only read those folders and MUST NOT write anything to them.
- **FR-003a**: When a library folder is added, the TV MUST ask what it holds: Concerts (default),
  Documentaries (shown under Documentaries, not Concerts) or Home videos (spec 018 rules: every video its
  own item named after its file, kept out of Concerts and Home rows, one playlist per folder). Each folder
  on the Concert folders screen MUST show its kind and item count and open its options: change the kind
  (rescans the folder), scan again, remove (with a confirm). *Added 2026-12-30 at the owner's request.*
- **FR-004**: After setup, the app MUST open straight to Home on every start.
- **FR-005**: Settings MUST make "Connect a Mac catalog folder" and "Pair with a Mac" available as
  optional extras, reachable at any time.
- **FR-005a**: Users MAY choose a "Concertio folder" on a share, which MUST NOT be inside a library
  folder. When set, the TV MUST write there its settings without passwords (servers, library folders,
  lookups on/off) and its viewing data (My list, progress, watched marks, playlists, watch history),
  and a new or reset TV that is pointed at the same folder MUST restore them, asking only for each
  server's password. Without it, all of this stays on the TV only. Online-lookup keys are never
  written there. The Concertio folder MUST use the same file layout as the spec 003 catalog folder
  (`contracts/nas-snapshot.md`: per-TV viewing files and `tv-settings.json`), so it can later become
  a Concertio Manager's catalog folder without conversion.

**Scanning**

- **FR-006**: The TV MUST recognise concerts with the same main rules as the Mac app's scanner (folder
  of media = one concert; disc sub-folders belong to their parent; lone video with its own `.nfo` is one
  concert; extras, samples and trailers skipped; audio-only concerts included).
- **FR-007**: The TV MUST read Kodi `<movie>` and `<musicvideo>` `.nfo` files, `poster.jpg`,
  `fanart.jpg`, `clearlogo.png` (and `<name>-…` forms) and `.chapters.txt` setlists, and MUST fall back
  to artist, date and venue parsed from folder and file names the same way the Mac app does.
- **FR-008**: The TV MUST show each concert's video quality (4K, HD, SD) when it can be read from the
  file without slowing the scan noticeably; otherwise it is left out.
- **FR-009**: Scans MUST run in the background, show progress, add concerts as they are found, and
  MUST NOT disturb playback.
- **FR-010**: Rescans MUST read only folders that changed since the last scan, and MUST keep My list,
  watched marks and progress for concerts that are still there (including renamed or moved ones that
  are recognisably the same).
- **FR-011**: Concerts in folders that can't be reached MUST stay in the library, marked unavailable,
  until a scan that reaches the folder shows they are gone.
- **FR-012**: The TV MUST scan automatically when the app starts (at most once per a few hours) and
  offer "Scan now".

- **FR-012a**: A standalone TV MUST support playlists (concerts and songs), watch history (On this
  day, recently watched) and song search across setlists, built from its own index. Collections
  MUST be hidden rather than shown empty; they remain a Concertio Manager feature. Band members
  (TV 0.23.0) come from the TV's own lookups; Stats (TV 0.25.0) are worked out on the TV from its
  viewings and other TVs' in the Concertio folder, with the Manager's rules.

**Online lookup (optional)**

- **FR-013**: Online lookups MUST be off by default and turned on only by the user in Settings. When
  off, the TV MUST make no internet requests.
- **FR-014**: When on, lookups MUST send only artist, title and year (and service ids found earlier),
  MUST use services that need no key, and MAY also use TMDb with a key the user enters.
- **FR-015**: Local `.nfo` details and local artwork MUST take priority over online results.
- **FR-016**: Lookup failures MUST NOT affect browsing or playback.
- **FR-016a**: Once turned on, lookups MUST run automatically in the background: first for every
  concert missing artwork or band info, then for concerts new since the last scan. They MUST run at low
  priority, pause while a concert plays, and not repeat a lookup that found nothing until the user asks
  (for example "Look up again" or Fix match).

**Fixing and upgrades**

- **FR-017**: Users MUST be able to choose a different online match or "Use folder name" for a concert,
  and that choice MUST survive rescans.
- **FR-018**: A Mac-published catalog folder (spec 003) and Mac pairing (spec 002) MUST keep working;
  existing TVs MUST keep their setup and viewing data on update.
- **FR-019**: When a concert is in both a Mac catalog and a scanned folder, it MUST appear once, with
  the catalog's details.
- **FR-019a**: When a Concertio Manager publishes its catalog into a standalone TV's Concertio folder,
  the Manager MUST merge the TV's viewing data already there (as it merges TV viewing files today),
  and the TV MUST carry its My list, progress, watched marks and playlists over to the matching
  catalog concerts.

**Limits**

- **FR-020**: The library, scanning and lookups MUST work on a Chromecast with Google TV HD (2 GB
  memory) with a library of at least 2,000 concerts.

### Key Entities

- **File server**: a NAS or computer sharing folders over SMB; name, address (optionally with a port,
  445 by default), login. Stored on the TV.
- **Library folder**: a folder on a file server that the user added; the scan's starting point.
- **Concert**: one show found in a library folder: its files, artist, title, date, venue, details,
  artwork, quality, setlist, and where each value came from (`.nfo`, folder name, online, user's fix).
- **Scan state**: what was seen in each folder at the last scan, so the next scan reads only changes.
- **User's fix**: a chosen match or "use folder name" for one concert, kept across rescans.
- **Viewing data**: My list, watched marks and progress, as today.
- **Concertio folder**: an optional folder on a share (not inside a library folder) where a standalone
  TV keeps its password-free settings and viewing data, so another or reset TV can restore them. The
  same role the Mac's catalog folder plays for the settings backup today (spec 007).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A person with a NAS and no Mac can go from installing the app to playing a concert in
  under 5 minutes, following only the public setup guide.
- **SC-002**: The first scan of 500 concerts on a home NAS shows the first concerts on Home within 30
  seconds and finishes within 10 minutes.
- **SC-003**: A rescan with no changes finishes within 1 minute for 500 concerts.
- **SC-004**: At least 90% of concerts in the owner's own library are named correctly (artist and
  title or date) by the TV's own scan with lookups off, compared with the Mac app's catalog.
- **SC-005**: Playing a concert while a scan runs shows no extra buffering compared with no scan.
- **SC-006**: With online lookups off, the TV makes zero internet requests during setup, scanning and
  playback.
- **SC-007**: On update, the owner's existing TV keeps 100% of its My list, progress and watched marks.

## Assumptions

- The user's media is on SMB shares reachable on the home network (as in spec 003). Other protocols
  (NFS, WebDAV, cloud) are out of scope.
- Online lookups from the TV are allowed by constitution 3.11.0 ("TV online lookups"): opt-in,
  off by default, minimal queries, keys stay on the device.
- Fixing on the TV is limited to choosing a match or using the folder name; renaming, notes, merges
  and artwork uploads stay Mac features.
- Song preview images are not generated on the TV (too heavy for the device); they remain a Mac catalog
  extra.
- The TV never writes sidecars or anything else to library folders; Kodi-style "Save to folder" stays
  a Mac feature.
- Without a Concertio folder (FR-005a), My list and progress of a standalone TV stay on that TV. With
  one, a new TV restores them; live sharing between TVs that both play at once is not promised.
- Testing: the quickstart uses the Google TV emulator against a Samba server in Docker serving a test
  library with one concert per case in User Story 2 (spike 2026-12-30: login, share list and folder
  browsing work from the emulator). On the owner's Mac, Mac File Sharing holds port 445, so the test
  server is reached at its container address or on another port (FR-002).
- The app is distributed as a signed APK (a GitHub Release) and installed by sideloading; the public
  setup guide on the Netlify site is a separate, later piece of work.
- This spec supersedes spec 003 User Story 6 (tasks T049–T054, never built) and the ROADMAP item "TV
  app builds its own catalog", which should be marked as moved here.

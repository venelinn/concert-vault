# Feature Specification: Google TV App and Watch List

**Feature Branch**: `002-google-tv-app`

**Created**: 2026-11-30

**Status**: Draft

**Input**: User description: "Google TV app for Concert Vault (sideloaded APK, no Play Store), plus a
shared watch list. The watch list lives in the local catalog; the Mac serves the catalog and media to
paired TV devices on the home network; the TV app browses, searches, plays and keeps a watch list,
with resume and watched state. Phase 0 proves playback of the library's formats on the real TV before
any UI is built."

## Clarifications

### Session 2026-11-30

- Q: Which device runs the TV app? → A: Any Google TV device (dongle, streamer box or TV with Google
  TV built in). The primary test device is a Chromecast with Google TV (the lowest-powered of the
  three), connected to an AV receiver.
- Q: How is DTS / TrueHD audio heard? → A: The primary setup's receiver decodes it; the TV passes the
  audio through unchanged. Devices without such a receiver MUST still play it, decoded on the TV.
  (Planning note, research T5: the Chromecast with Google TV is reported not to pass TrueHD through and
  to pass DTS inconsistently, so decoding on the TV to multichannel PCM for the receiver is likely the
  main path on the primary device. Phase 0 confirms.)
- Q: How does the TV find the Mac? → A: The owner enters the Mac's address once while pairing; it is
  remembered. Automatic discovery is out of scope for this feature.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Pair a TV and play a concert (Priority: P1)

The owner turns on TV access in Concert Vault's settings on the Mac, which shows a short pairing code.
On the TV they open the Concert Vault app, enter the Mac's address and the code, and the TV is paired.
They pick a concert from a simple list and it plays full-screen, with sound through their receiver,
and they can pause, seek and stop with the TV remote.

**Why this priority**: Playing the owner's concerts on the TV is the reason the app exists, and it
carries the biggest unknown: whether the library's formats play on the TV without converting them.
This slice is built first as a playback test (Phase 0) on the real TV and receiver; nothing else is
built until it passes.

**Independent Test**: Pair the downstairs TV, then play one concert of each kind the library holds
(see SC-002): it starts, the picture and sound are right, seeking works, and audio reaches the
receiver.

**Acceptance Scenarios**:

1. **Given** TV access is off, **When** any device on the network asks the Mac for catalog data or
   media, **Then** it is refused and nothing about the catalog is revealed.
2. **Given** TV access is on and a pairing code is shown, **When** the owner enters the Mac's address
   and that code on the TV, **Then** the TV is paired, the code stops working, and the TV appears in
   the Mac's list of paired devices with its name and pairing date.
3. **Given** a wrong or expired code, **When** it is entered on the TV, **Then** pairing fails with a
   clear message and the owner can try again.
4. **Given** a paired TV, **When** the owner selects a concert, **Then** playback starts full-screen
   and the remote can pause, resume, skip forward/back and stop.
5. **Given** a concert made of several files, **When** it is played, **Then** the files play in their
   natural order without the owner choosing each one; a Blu-ray folder plays its main feature.
6. **Given** a paired TV, **When** the owner removes it on the Mac, **Then** that TV can no longer
   read anything and shows that it must be paired again.

---

### User Story 2 - Keep a watch list (Priority: P1)

While browsing the catalog on the Mac, the owner adds concerts they want to watch to "My list" with a
single action on the concert page or on a poster. My list appears as a row on the home screen and as
a catalog filter, newest additions first, and can be bookmarked.

**Why this priority**: It is the feature the owner asked for first, it is useful on its own in the
web app, and the TV app reuses it.

**Independent Test**: In the running web app (production mode), add three concerts to My list, see
them on the home row and in the filtered catalog, remove one, restart the app and confirm the list
persists.

**Acceptance Scenarios**:

1. **Given** a concert not on My list, **When** the owner chooses "Add to My list", **Then** it is
   added, the control shows it is on the list, and it appears first in the My list row.
2. **Given** a concert on My list, **When** the owner chooses "Remove from My list", **Then** it
   disappears from the row and the filter.
3. **Given** the app runs in production mode (where other editing is disabled), **When** the owner
   uses the My list control, **Then** it still works.
4. **Given** My list is empty, **When** the owner opens the home screen, **Then** the My list row is
   not shown.
5. **Given** the owner exports a backup, **When** they import it into an empty catalog, **Then** My
   list is restored.
6. **Given** the owner publishes the read-only snapshot, **When** it is viewed, **Then** it contains
   no trace of My list.

---

### User Story 3 - Browse the catalog on the TV (Priority: P2)

On the TV the owner sees a home screen like the web app's: a featured concert with its backdrop, then
rows of posters (My list, the existing home shelves). Moving through posters with the remote is
smooth, the focused poster is clearly highlighted, and selecting one opens the concert's page with
its backdrop, details and Play and My list actions.

**Why this priority**: Picking from a plain list (User Story 1) works but is not pleasant; this is
what makes the TV app feel like the catalog.

**Independent Test**: With a paired TV, open the app, move across and between rows with the remote,
open a concert, add it to My list, and confirm it appears on the Mac's My list too.

**Acceptance Scenarios**:

1. **Given** a paired TV, **When** the app opens, **Then** the home screen shows the featured concert
   and the same shelves as the web app's home, with My list first when it is not empty.
2. **Given** focus on a poster, **When** the owner presses select, **Then** the concert's page opens
   with backdrop, artist, title, date, venue, city, duration, quality (4K · HD · SD) and plot when
   known.
3. **Given** the concert page, **When** the owner toggles My list, **Then** the change is visible on
   the Mac's web app on its next page load, and vice versa.
4. **Given** a concert whose files are missing (drive not connected), **When** it is shown, **Then**
   it is marked unavailable and Play is disabled with an explanation.
5. **Given** the owner presses Back, **When** on any screen, **Then** the app returns to the previous
   screen with focus where it was.

---

### User Story 4 - Search on the TV (Priority: P2)

From the TV the owner types (with the on-screen keyboard or the remote's voice typing) part of an
artist, title, venue or year and sees matching concerts as they type.

**Why this priority**: Finding is the core feature of Concert Vault; with hundreds of concerts,
scrolling rows is not enough.

**Independent Test**: Search for an artist and a year on the TV and compare the results with the
same search in the web app.

**Acceptance Scenarios**:

1. **Given** a paired TV, **When** the owner enters a query, **Then** results match what the web
   app's catalog search returns for the same query.
2. **Given** no matches, **When** the query is entered, **Then** a clear "no results" message is
   shown.

---

### User Story 5 - Resume, watched and Continue watching (Priority: P3)

When the owner stops a concert part-way, the TV offers to resume from that point next time. A
"Continue watching" row shows unfinished concerts on both the TV and the web home. Concerts watched to
the end are marked as watched and leave Continue watching.

**Why this priority**: Concerts are long; resuming matters, but playback and the list come first.

**Independent Test**: Play a concert for two minutes, stop, reopen it and resume from that point;
play another to the end and confirm it shows as watched and is not in Continue watching.

**Acceptance Scenarios**:

1. **Given** a concert stopped part-way, **When** it is opened again, **Then** the owner can resume
   or start over.
2. **Given** playback reaches the watched threshold, **When** it ends, **Then** the concert is marked
   watched and removed from Continue watching.
3. **Given** a watched concert, **When** the owner marks it unwatched (TV or web), **Then** the mark
   is cleared.
4. **Given** progress recorded on the TV, **When** the owner opens the web home, **Then** the concert
   appears in Continue watching there too.

### Edge Cases

- **Mac asleep, off or unreachable**: the TV says Concert Vault cannot be reached, keeps the saved
  address and offers Retry and "Change address" (for when the Mac's address changed).
- **Mac going to sleep during playback**: while a TV is streaming, the Mac must not fall into idle
  sleep; if the connection drops anyway, playback stops with a message and progress up to that point
  is kept.
- **Format the TV cannot play** (a codec or container the device rejects): playback stops with a
  clear message naming the problem, the concert is not damaged or changed, and the owner can still
  play it on the Mac.
- **Audio the receiver cannot take**: if passthrough is not available, the TV decodes the audio
  itself; if it can do neither, it plays video with a message rather than failing silently.
- **Concert removed or re-scanned while on My list**: if the concert leaves the catalog, its My list
  entry and progress go with it; if it is marked missing, it stays on My list, shown as unavailable.
- **Several TVs paired**: each has its own pairing and can be removed alone; My list and progress
  are shared (single owner).
- **Two devices change My list at the same moment**: the last change wins; no error is shown.
- **Pairing code shown but unused**: it expires after a short time and a new one can be generated.
- **Audio-only concerts**: play with the concert's artwork on screen.
- **Very large files (tens of GB)**: seeking anywhere in the file starts quickly without the TV
  downloading the whole file.

## Requirements *(mandatory)*

### Functional Requirements

**Watch list (web)**

- **FR-001**: The owner MUST be able to add a concert to and remove it from My list from the concert
  page and from any poster, with one action each.
- **FR-002**: The home screen MUST show a "My list" row (newest additions first, empty row hidden),
  linking to the catalog filtered to My list.
- **FR-003**: The catalog MUST offer a My list filter that is reflected in the URL and combines with
  the existing search, sort and filters.
- **FR-004**: My list, playback progress and watched marks MUST be changeable in production mode;
  all other editing stays development-only as today.
- **FR-005**: My list, progress and watched marks MUST be included in backup export and restored by
  import, and MUST NOT be included in the published snapshot.

**Access from other devices**

- **FR-006**: TV access MUST be off by default and turned on explicitly by the owner in Settings.
  While it is off, the Mac MUST NOT answer catalog or media requests from other devices.
- **FR-007**: A device MUST be paired before it can read anything: the owner shows a short one-time
  pairing code in Settings (valid for a few minutes) and enters it on the device; the device then
  receives a credential it presents on every request. Requests without a valid credential MUST be
  refused.
- **FR-008**: Settings MUST list paired devices (name, paired date, last seen) and let the owner
  remove any of them, which immediately revokes its access.
- **FR-009**: Paired devices MUST be able to read: the home screen (featured concert and shelves),
  catalog search and filter results, a concert's details and artwork, and its playable files; and to
  change My list, progress and watched marks. They MUST NOT be able to change anything else.
- **FR-010**: Nothing served to devices MAY include local folder paths or source/drive names, and
  nothing is sent to any third party (constitution I).
- **FR-011**: Media MUST be served unchanged, read-only, with support for starting and seeking at
  any position, without converting or re-encoding files on the Mac.
- **FR-012**: While any device is streaming, the Mac MUST be kept from idle sleep.
- **FR-013**: The device interface MUST be versioned, so the TV app can tell when the Mac is too old
  or too new for it and say so.

**TV app**

- **FR-014**: The TV app MUST be installable directly (without an app store) on Google TV devices,
  and remember the Mac's address and its pairing.
- **FR-014a**: Every build installed on a TV MUST carry a new version (`versionName` /
  `versionCode` in `tv/app/build.gradle.kts`): small updates (fixes, UI changes within a feature)
  raise the last digit (0.4.0 → 0.4.1) and `versionCode` by 1; a new feature or spec raises the
  middle digit (0.4.x → 0.5.0). Updates install in place with the release key, keeping the TV's
  settings (quickstart: Updating the TV app).
- **FR-015**: The TV app MUST play every concert in the library whose files the device's hardware
  can decode, including multi-file concerts in order and Blu-ray folders' main feature.
- **FR-016**: Multi-channel audio (DTS, TrueHD, AC3, E-AC3) MUST be sent to a connected receiver
  unchanged when the receiver supports it, and otherwise decoded on the TV.
- **FR-017**: The remote MUST control playback: play/pause, skip back/forward, seek, stop, and Back
  to leave the player.
- **FR-018**: The TV app MUST show a home screen, concert page, search and My list as described in
  User Stories 3–4, fully operable with the remote's D-pad, with a clearly visible focus state.
- **FR-019**: Text shown in the TV app MUST come from a translation file (no hard-coded copy), with
  English as the only language for now.
- **FR-020**: The TV app MUST record playback progress on the Mac regularly and on stop, offer resume
  or start over, and mark a concert watched when 90% of its duration has been played.
- **FR-021**: The web and TV home screens MUST show a "Continue watching" row of concerts with
  progress that are not watched, most recent first.
- **FR-022**: The TV app's signing key and the Mac-side credentials MUST never be committed to the
  repository or included in exports.
- **FR-023** *(added 2026-12-01)*: The TV app's top bar MUST offer **Home · Concerts · My list**. My list
  is its own page: every concert on the list (newest added first by default, with the same sort and
  genre chips as Concerts), reachable in one press from the top bar, so the owner can line up concerts
  to watch and play them from there. It reloads whenever it is shown, so adds and removals made on a
  concert page appear at once; when empty, it explains how to add concerts (the + button). The
  concert page's My list and Start over controls are icon-only round buttons (with spoken labels),
  keeping the button row short.
  The web app's top bar has the same **My list** item (the catalog filtered to My list,
  `/catalog?list=1`); not in the published read-only copy.
- **FR-024** *(added 2026-12-01)*: The player's Info panel MUST show where the playing file comes from
  (the file server's saved name and the file's share and path, or "Mac" for the paired Mac), plus
  the video format and decoder, the audio path, dropped frames and buffered seconds, so playback
  problems can be diagnosed from the couch.
- **FR-025** *(added 2026-12-01)*: Pausing MUST show the controls with the concert's details over a
  dimmed picture: band logo, show, date and place, quality, length, picture and sound format, and the
  plot; playing again hides them.
- **FR-026** *(added 2026-12-01)*: Back in the player MUST be contextual: it closes the last thing opened
  (a seek in progress, the setlist, the Info panel, then the controls) and leaves the player only when
  nothing is open.
- **FR-027** *(added 2026-12-01)*: The Concerts and My list pages MUST offer a list view next to the
  rows view: one line per concert (band, show, year, quality, on My list), with the focused concert's
  cover, band and show on the left, updated while scrolling. The page remembers the view and the
  focused row when returning from a concert.
- **FR-028** *(added 2026-12-01)*: On the rails, Up and Down MUST always move to the previous/next row
  in one press. OK opens the concert. The open card's Play, My list and More info buttons appear,
  with Play picked, only after the card has kept focus for about 4 seconds (or at once when OK is
  held); Left/Right pick a button and move on to the next card past either end, OK acts. Moving to
  another card hides them. The remote's play key plays the focused concert.

### Key Entities

- **Watch list entry**: a concert the owner wants to watch, with when it was added. At most one per
  concert.
- **Playback progress**: for a concert, how far it was played (position, and which file for
  multi-file concerts), when, and whether it counts as watched.
- **Paired device**: a TV allowed to read the catalog; name, when paired, when last seen, and its
  (stored securely, never exported) credential.
- **Pairing code**: short-lived, single-use code shown on the Mac to pair one device.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Pairing a new TV takes under 1 minute from turning on TV access to seeing the TV's home
  screen.
- **SC-002**: On the primary TV (Chromecast with Google TV + receiver), at least one concert of each
  combination present in the library plays with correct picture and sound: H.264/HEVC/MPEG-2 video;
  AAC, AC3, E-AC3, DTS, TrueHD, FLAC, MP3, MP2 and PCM (including Blu-ray PCM) audio; MKV, M4V, MP4
  and M2TS files. At least 95% of the library's concerts play.
- **SC-003**: Playback starts within 5 seconds of pressing Play, and seeking to any point resumes
  within 3 seconds, on the home network.
- **SC-004**: The TV home screen is usable within 3 seconds of opening the app, and moving focus
  between posters shows no visible stutter.
- **SC-005**: A My list change on one device shows on the other on its next screen load.
- **SC-006**: With TV access off, a device on the network gets no catalog data or media; with it on,
  an unpaired device gets none either.
- **SC-007**: Resume returns to within 10 seconds of where playback stopped.

## Assumptions

- **Single owner, home network**: the Mac and the TVs are on the same home network; the Mac is on
  and awake (apart from FR-012) when the owner watches. Access from outside the home is out of scope.
- **Constitution amendment (MINOR)** is required before implementation: "the app may serve the
  catalog and media to the owner's paired devices on the local network, off by default and
  owner-enabled; nothing goes to third parties". The runtime constraint (localhost only) changes
  accordingly.
- **Decided for planning** (recorded here, detailed in plan.md): the TV app is a native Android TV
  app (Kotlin, Compose for TV, Media3 player with an on-device audio decoder for DTS/TrueHD
  fallback), kept in this repository under `tv/`, built and installed with `adb`. The Mac side stays
  inside the existing Next.js app (no separate service).
- **Phasing**: Phase 0 playback test on the real TV (a minimal stream + player, against SC-002)
  before any TV UI; then the web watch list (User Story 2); then device access and pairing; then the
  TV app screens (User Stories 3–4); then resume and watched (User Story 5).
- **Out of scope**: automatic discovery of the Mac, phone apps, access from outside the home,
  converting files on the Mac, subtitles and audio-track choice beyond the device player's defaults,
  chapter/setlist navigation on the TV, Trakt or other third-party sync, the Play Store.
- **Watched threshold** of 90% and progress saved at least every 15 seconds are defaults that can be
  tuned in planning.
- The existing catalog meaning of "concert", "missing", shelves, featured concert and search is
  reused unchanged from spec 001.

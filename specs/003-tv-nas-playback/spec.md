# Feature Specification: TV plays from the NAS without the Mac

**Feature Branch**: `003-tv-nas-playback`

**Created**: 2026-12-01

**Status**: Draft

**Input**: User description: "TV plays from the NAS without the Mac (keep it simple). The Mac app organizes and updates the catalog and publishes a read-only snapshot to a sync folder on the NAS; the TV app just fetches what changed, browses its local copy and plays concerts directly from the NAS, so the Mac can be off. The TV writes only its viewing data (My list, progress, watched) as one file per TV in the sync folder, merged by the Mac (newest wins). NAS address and user entered once on the TV. The Mac-served route (spec 002) stays as a fallback. Out of scope: editing or scanning on the TV/NAS, access outside the home network, running Concert Vault on the NAS."

Governed by constitution v3.2.0, Principle I "Home-NAS exception".

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Watch a concert with the Mac switched off (Priority: P1)

The owner sits down at the TV, opens Concert Vault and browses and plays a concert. The Mac is off or
asleep. The catalog (shelves, posters, setlists, My list) comes from the TV's own copy, and the video
plays straight from the NAS.

**Why this priority**: this is the point of the feature. Everything else exists to make it work.

**Independent Test**: with a snapshot already on the NAS and synced to the TV, shut the Mac down, open
the TV app, browse Home and Concerts, and play a concert from start to finish with seeking.

**Acceptance Scenarios**:

1. **Given** the TV has synced the catalog and the Mac is off, **When** the owner opens the app,
   **Then** Home and Concerts show the full catalog with artwork, as they do with the Mac on.
2. **Given** the Mac is off, **When** the owner plays a concert stored on the NAS, **Then** it starts
   within a few seconds, and seeking, the setlist and song skipping work as in spec 002.
3. **Given** the Mac is off, **When** the owner resumes a concert, **Then** it continues from where
   it was last stopped on this TV.

---

### User Story 2 - New and fixed concerts reach the TV on their own (Priority: P1)

The owner adds concerts, fixes names or artwork on the Mac as today. Without any extra step, the TV
shows those changes the next time it is opened (or within a short time if it is already open).

**Why this priority**: without it the TV's copy goes stale and the owner loses trust in it. It is
also needed for Story 1 to have anything to show.

**Independent Test**: on the Mac, add a concert and change another one's artwork; open the TV app and
check both changes appear without touching anything else.

**Acceptance Scenarios**:

1. **Given** the NAS is reachable from the Mac, **When** the owner finishes a scan or saves a fix on
   the Mac, **Then** the Mac app updates the snapshot on the NAS without being asked.
2. **Given** the snapshot on the NAS is newer than the TV's copy, **When** the TV app opens (or while
   it is open, at its next check), **Then** it downloads only what changed and shows the new catalog.
3. **Given** the owner wants to push changes now, **When** they choose "Update TV copy" in the Mac
   app's settings, **Then** the snapshot is rewritten and the result (time, number of concerts) is shown.
4. **Given** the NAS is unreachable when the Mac would publish, **Then** the Mac app says so in its
   settings and publishes at the next chance, and nothing else in the Mac app is blocked.

---

### User Story 3 - My list and progress from the TV come back to the Mac (Priority: P2)

The owner adds concerts to My list and watches part of a concert on the TV while the Mac is off.
Later, the Mac app shows the same My list, progress and watched marks.

**Why this priority**: keeps one shared viewing history, but watching works without it.

**Independent Test**: with the Mac off, add a concert to My list on the TV and watch 10 minutes of
another; start the Mac app and check both show up there and on the next TV sync.

**Acceptance Scenarios**:

1. **Given** the Mac is off, **When** the owner changes My list, progress or a watched mark on the
   TV, **Then** the TV saves the change to the NAS (or keeps it and saves it once the NAS is back).
2. **Given** TV changes are waiting on the NAS, **When** the Mac app next runs, **Then** it merges them
   into the catalog, and the next snapshot carries them to every TV.
3. **Given** the same concert was changed on the Mac and on a TV, **When** the Mac merges, **Then** the
   most recent change wins.

---

### User Story 4 - One-time setup on the TV (Priority: P2)

The owner connects the TV to the NAS once: the NAS address and a NAS user and password. After that
the TV syncs and plays without asking again.

**Why this priority**: needed once per TV; small but required before Story 1 works on a new TV.

**Independent Test**: on a fresh install, enter the NAS details, see the catalog sync, then restart the
TV and check nothing is asked again.

**Acceptance Scenarios**:

1. **Given** a fresh install, **When** the owner enters the NAS address and user, **Then** the TV checks
   the details, syncs the catalog and opens Home, or explains what is wrong (address unreachable,
   wrong password, no catalog found in the sync folder).
2. **Given** the TV is set up, **When** the owner opens Settings → Connection on the TV, **Then** they
   can see and edit the NAS address and user, test the connection, see when the catalog last synced,
   sync now, remove the NAS connection, and see or unpair the Mac route.
3. **Given** both routes are set up, **When** the owner switches the route in Connection settings,
   **Then** the app uses the chosen route at once.

---

### User Story 5 - The Mac-served route still works (Priority: P3)

A TV paired with the Mac (spec 002) keeps working as today. The owner can use either route.

**Why this priority**: a safety net while the NAS route settles in; no new value on its own.

**Independent Test**: on a TV set up for the NAS, also pair it with the Mac (or keep an existing
pairing) and check browsing and playback work with the NAS route switched off.

**Acceptance Scenarios**:

1. **Given** a TV paired with the Mac and no NAS set up, **When** the owner uses it, **Then** it behaves
   exactly as in spec 002.
2. **Given** both routes are set up, **When** the owner picks "Mac" in Connection settings, **Then**
   browsing and playback go through the Mac as in spec 002.

---

### User Story 6 - Play from shared folders without a catalog (Priority: P2)

The TV app works on its own, like a network player: the owner adds file servers and picks the folders
that hold concerts; the TV finds the concerts in them and reads each one's `.nfo`, poster, backdrop, logo
and setlist file (Kodi/Jellyfin sidecars, as the Mac's "Save to folder" writes them), then browses and
plays them. No catalog folder is needed. When a catalog folder is also set, its richer catalog is used.

**Why this priority**: the owner wants the app to work without the Mac's catalog (owner requirement
2026-12-01); the catalog stays the better route, this is the independent fallback.

**Independent Test**: on a TV with no catalog folder set, add the NAS, pick `disk/Music Video/HD` as a
concert folder; the concerts in it appear with names, posters and setlists from their sidecars and play.

**Acceptance Scenarios**:

1. **Given** no catalog folder and a concert folder picked, **When** the TV scans it, **Then** each
   concert (a folder with video files, or a video file with its own `<name>.nfo`) appears once, named from
   its `.nfo` (artist, title, year), else from the folder or file name.
2. **Given** a concert with `poster.jpg`, `fanart.jpg`, `clearlogo.png` and `.chapters.txt`, **Then** the
   TV shows them like the catalog's artwork and setlist; without them, a plain title card.
3. **Given** the folder changes (a concert added), **When** the owner presses Rescan (or at the next
   automatic rescan), **Then** the new concert appears and removed ones disappear.
4. **Given** both a catalog folder and concert folders, **Then** the catalog is used and the folders are
   ignored (one list, no duplicates).

---

### Edge Cases

- **Concert not on the NAS** (for example still on a drive attached to the Mac): the TV shows it as
  unavailable with a short reason, as it does today for an offline drive, and never fails silently.
- **NAS unreachable on the TV**: browsing keeps working from the TV's copy; playing says the NAS can't
  be reached; viewing changes are kept on the TV and saved later.
- **Sync interrupted** (TV turned off, network drop): the TV keeps using its previous complete copy;
  a half-downloaded snapshot is never used.
- **Mac publishes while a TV is syncing**: the TV either gets the previous complete snapshot or the new
  complete one, never a mix.
- **Two TVs**: each writes its own viewing file; neither overwrites the other's.
- **Concert removed on the Mac**: it disappears from the TV after the next sync; its viewing data on
  the TV is dropped.
- **TV clock wrong**: "newest wins" uses the time each change was made; a wildly wrong TV clock can
  only affect that TV's own viewing changes, never the catalog.
- **NAS share renamed or media moved on the NAS**: affected concerts show as unavailable until the Mac
  rescans and publishes again.
- **Sync folder missing or empty**: the TV says no catalog was found and how to publish one from the Mac.

## Requirements *(mandatory)*

### Functional Requirements

**Mac app: publishing the TV copy**

- **FR-001**: The owner MUST be able to choose a sync folder on the NAS in the Mac app's settings and
  turn publishing on or off (off by default).
- **FR-002**: While publishing is on, the Mac app MUST update the snapshot after every catalog change
  that the TV shows (scan finished, details or artwork fixed, concert removed, merged viewing data),
  and MUST offer "Update TV copy" to do it on demand.
- **FR-003**: The snapshot MUST contain what the TV needs to browse and play: the catalog (as the TV
  API presents it in spec 002), card-size and backdrop artwork, band logos, song previews, and for each
  playable file its location on the NAS.
- **FR-004**: The snapshot MUST NOT contain API keys, pairing tokens, device credentials, folder paths
  on the Mac itself, or anything else the published web snapshot excludes, except media locations on
  the NAS (constitution Principle I, home-NAS exception).
- **FR-005**: For each source, the Mac app MUST know where that source's files are on the NAS. A source
  whose folder is a NAS share mounted on the Mac MUST be recognised without extra setup; a source that
  is not on the NAS is published with its concerts marked "not on the NAS".
- **FR-006**: Publishing MUST replace the snapshot so that a TV reading at the same moment sees either
  the old complete snapshot or the new complete one.
- **FR-007**: Publishing MUST only write inside the chosen sync folder; media folders on the NAS are
  never modified (Principle IV).
- **FR-008**: The Mac app MUST show the last publish time, its result and any error, and MUST NOT block
  other work while publishing or when the NAS is unreachable.

**Mac app: merging viewing data**

- **FR-009**: When the Mac app runs (and while it runs, when TV files change), it MUST merge each TV's
  viewing file (My list, progress, watched marks) into the catalog, newest change wins per concert and
  per kind of data, then publish so other TVs see it.

**TV app**

- **FR-010**: The owner MUST be able to set up the NAS route on the TV with the NAS address and a NAS
  user and password, entered once; credentials stay on the TV and are never sent anywhere but the NAS.
- **FR-011**: The TV MUST check for a newer snapshot when the app opens and at least every 15 minutes
  while it is open, download only changed parts, and switch to the new copy only when it is complete.
- **FR-012**: The TV MUST browse (Home, Concerts, search, concert page) entirely from its local copy,
  with the same screens and behaviour as spec 002, including with the Mac off.
- **FR-013**: The TV MUST play media directly from the NAS over the home network, with seeking,
  resume, the setlist and audio handling as in spec 002.
- **FR-014**: The TV MUST record My list, progress and watched changes locally at once, and write them
  to its own viewing file in the sync folder; if the NAS is unreachable, it MUST keep them and write
  them when the NAS is back.
- **FR-015**: The TV's Settings MUST have a **Connection** section that shows both routes and lets the
  owner manage them without reinstalling: for the NAS route, the address and user (editable), "Test
  connection", last sync time and result, "Sync now", and "Remove" (which deletes the local copy and the
  stored login); for the Mac route (spec 002), the paired Mac's address and "Unpair"; and which route is
  in use.
- **FR-015a**: "Add a file server" MUST list the file servers it finds on the TV's network (any NAS, Mac
  or PC: Bonjour `_smb._tcp` names, then a port-445 probe of the TV's own /24 named by NetBIOS or DNS),
  marking ones already saved; picking one fills its name and address. Finding servers MUST NOT log in
  to them (DSM locks accounts after failed logins). Typing an address stays possible.
- **FR-016**: A TV MAY be set up for the NAS route, the Mac route (spec 002), or both. When both are set
  up, the owner picks the route in Connection settings (NAS by default); the choice takes effect at once,
  without restarting the app.

**Folders without a catalog (US6)** — *superseded by `specs/005-standalone-tv/` (2026-12-07); not built here.*

- **FR-019**: The owner MUST be able to pick concert folders on any file server (folder picker), and
  remove them; with no catalog folder set, the TV builds its list from them.
- **FR-020**: The TV MUST find concerts in picked folders using the Mac scanner's main rules (a folder of
  video files is one concert, disc sub-folders such as `BDMV`/`VIDEO_TS` belong to their parent, a lone
  video file with its own `.nfo` is one concert; extras and samples are skipped) and read Kodi `<movie>` /
  `<musicvideo>` `.nfo` files, `poster.jpg`, `fanart.jpg`, `clearlogo.png` (and their `<name>-…` forms) and
  `.chapters.txt` setlists.
- **FR-021**: The TV MUST keep the result as a local index (fast start, works when a server is off) and
  rescan on demand and at most once a day automatically; it MUST NOT write to the picked folders.
- **FR-022**: Browsing (Home, Concerts, search) and playback MUST work from the folder index with the same
  screens; features that need the Mac's catalog (song previews, band bios, quality badges beyond the
  file name) MAY be missing.
- **FR-023**: Without a catalog folder, My list and progress stay on the TV.

**Scope**

- **FR-017**: The TV MUST NOT edit the catalog; only viewing data changes on the TV.
- **FR-018**: Nothing in this feature works from outside the home network, and nothing is sent to
  third parties.

### Key Entities

- **TV snapshot**: a complete, read-only copy of what the TV shows, published by the Mac into the NAS
  sync folder. Has a version (when it was made), the catalog, artwork, previews and media locations.
- **Media location**: where a playable file sits on the NAS (share and path within it), or "not on the
  NAS".
- **Viewing file**: one per TV, in the sync folder; that TV's My list, progress and watched changes,
  each with the time it was made.
- **Connection settings (TV)**: the NAS address and login, last sync time and result, the Mac pairing
  (spec 002), and which route is in use; stored on that TV only.
- **Publish status (Mac)**: sync folder, on/off, last publish time, result and error.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With the Mac switched off, the owner can browse the whole catalog and play any concert
  stored on the NAS on the TV.
- **SC-002**: A concert from the NAS starts playing within 5 seconds of pressing Play, and a seek
  resumes within 3 seconds, on the home network.
- **SC-003**: A change made on the Mac (new concert, fixed artwork) appears on the TV within 1 minute of
  opening the TV app, or within 15 minutes if it was already open, without any extra step.
- **SC-004**: After the first sync, opening the TV app shows Home within 3 seconds, with or without the
  Mac and the NAS.
- **SC-005**: A later sync after a small change (a few concerts) finishes within 30 seconds.
- **SC-006**: My list, progress and watched changes made on a TV with the Mac off appear in the Mac app
  within 1 minute of the Mac app starting, and no change from either side is lost in a merge test of
  20 mixed changes.
- **SC-007**: The snapshot on the NAS contains no Mac folder paths, source or drive names on the Mac,
  API keys or tokens (checked by an automated scan of the published files).

## Assumptions

- The NAS is the owner's Synology DS118 on the home network. It shares files over the home network
  in a way the TV's player can stream with seeking (SMB, which the DS118 and macOS both serve; the plan
  decides). No software is installed on the NAS beyond Synology's own packages, and Concert Vault
  does not run on the NAS.
- The concerts on the USB drive attached to the Mac (the `8TB` source) stay there; the Mac shares that
  drive over SMB (File Sharing), and the TV plays them from that share when the Mac is on (revised
  2026-12-01: the NAS has no room for them).
- Sources the Mac reads from a mounted NAS share map to the same share on the NAS; the share name and
  path inside it are enough to find a file from the TV.
- The owner creates a NAS user for the TV with read access to the media shares and write access to the
  sync folder only. Setting this up is a documented manual step, not app work.
- The catalog has hundreds of concerts (about 410 today); a full snapshot with card-size artwork and
  previews is tens of megabytes, small enough for the TV to store.
- The TV is a Chromecast with Google TV (spec 002); playback capabilities, audio handling and UI are
  unchanged from spec 002.
- "Newest change wins" is enough for viewing data: one owner, a few TVs, rare simultaneous edits.
- Song previews and artwork are made by the Mac (as today); the TV never runs ffmpeg or scans.

# Feature Specification: Band members with photos

**Feature Branch**: `main` (work on main)

**Created**: 2026-12-25

**Status**: Built (2026-12-25), TV 0.16.1

**Input**: User description: "Add a bit more spice to the band info / concert: info about the band with
images, more like Prime Video, Netflix… who's the current band members with pictures" (reference: a
Cinaura-style TV screen with a "Cast and crew" row of round photos, name, and role in muted text).

## Decisions (owner, 2026-12-25)

- **Where:** the web app (concert page and band page) and the TV app (concert screen), together.
- **Which members:** a concert shows the lineup on its date ("In this concert"). The band page shows the
  current members, then the former ones.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See who played in this concert, with faces (Priority: P1)

The owner opens a concert on the web and sees a row of round photos of the band members who were in the
band on that concert's date, each with their name and what they played (for example "Dave Gahan · lead
vocals"). A 1985 Depeche Mode concert shows Alan Wilder; a 2023 one doesn't, and doesn't show Andy Fletcher.

**Why this priority**: it's the heart of the request and the part people see most: every concert page gets
richer without the owner doing anything.

**Independent Test**: turn on online lookups, fetch band info for one band, open two of its concerts from
different eras and check that each row lists the right people with photos.

**Acceptance Scenarios**:

1. **Given** a band whose member history is known and a concert with a date, **When** the owner opens the
   concert, **Then** an "In this concert" row shows exactly the members whose time in the band includes
   that date, each with photo (or initials), name and instruments.
2. **Given** a concert with no known date (or members with unknown dates), **When** it opens, **Then** the
   row shows the current members and is titled "Members" instead of "In this concert".
3. **Given** a solo artist, a "Various Artists" concert or a band with no known members, **When** the
   concert opens, **Then** no members row appears and the page looks as it does today.

---

### User Story 2 - Members on the TV concert screen (Priority: P1)

On the TV, the concert screen gets an "In this concert" row of large round photos with the name below and
the instruments in muted text, like the owner's reference screenshot. The row is reachable with the remote
(it scrolls sideways when there are more members than fit) and works from the Mac and from the NAS copy.

**Why this priority**: the reference is a TV screen, and the TV is where the owner watches.

**Independent Test**: install the new TV build, open a concert of a band with known members, move down to
the row and across it; repeat with the Mac switched off (NAS copy).

**Acceptance Scenarios**:

1. **Given** a concert with a known lineup, **When** the owner opens it on the TV, **Then** the members row
   shows below the concert's existing sections with photos, names and instruments, and each photo can take
   focus (it grows slightly when focused).
2. **Given** the Mac is off and the TV plays from the NAS copy, **When** the same concert opens, **Then**
   the same row with the same photos appears.
3. **Given** a member without a photo, **When** the row shows, **Then** that member has a circle with their
   initials instead of a broken image.

---

### User Story 3 - Current and former members on the band page (Priority: P2)

The band page shows "Members": the current members first, then the former members dimmed, each with the
years they were in the band ("1982–1995").

**Why this priority**: nice depth for the band page, but the concert pages carry most of the value.

**Independent Test**: open the band page of a band with former members and check the order, the dimming and
the years.

**Acceptance Scenarios**:

1. **Given** a band with current and former members, **When** the band page opens, **Then** current members
   come first (founding members first, then by when they joined) and former members follow, dimmed, with
   their years.
2. **Given** a band that has split up (no current members), **When** the band page opens, **Then** everyone
   shows as former, by when they joined.

---

### User Story 4 - Members come with the band info, no extra work (Priority: P2)

When the owner fetches band info (the existing online fetch, or "Fix band" picking the right band), the
members and their photos are fetched with it. Bands looked up before this feature get their members on the
next fetch without the owner redoing anything by hand.

**Why this priority**: the feature must fill itself; hand-entering members for hundreds of bands isn't an option.

**Independent Test**: on a catalog fetched before this feature, run the online fetch once and check that
bands already matched now have members.

**Acceptance Scenarios**:

1. **Given** online lookups are on and a band is matched, **When** the online fetch runs, **Then** its
   members and photos are stored and shown without further action.
2. **Given** online lookups are off, **When** anything runs, **Then** nothing is fetched and pages show the
   members already stored (or none).
3. **Given** the owner re-identifies a band as a different one, **When** the fetch finishes, **Then** the
   old members and their photos are replaced by the new band's.

### Edge Cases

- A person was in the band twice (left and came back): they appear once on the band page with both spans
  ("1980–1995, 2005–") and in a concert row only when the date falls inside one of the spans.
- Only the year (or year and month) of joining or leaving is known: a concert in that same year counts as
  inside the span (generous at the edges, so a member isn't wrongly missing).
- A member died or left on a date close to the concert: the span rule above decides; no special case.
- The source lists a hundred people (orchestras, collectives): the concert row and the band page show at most
  the first 12 members by the order above, then "and N more" (TV: the row ends there).
- A photo is unsuitable (no face, huge file, unavailable): the photo is skipped and initials show; a member
  never blocks the rest.
- The lookup fails midway (offline, rate limited): what was already stored stays; the next fetch tries again.
- Two band members share a name: each is its own person; nothing is merged by name.
- "Band featuring someone" entries (for example Slash featuring Myles Kennedy and the Conspirators): members
  come from the band entry the owner identified, as with the biography today.

## Requirements *(mandatory)*

### Functional Requirements

**Fetching (Mac)**

- **FR-001**: When band info is fetched for a band with a MusicBrainz id, the app MUST also fetch its member
  history: each member's name, the spans they were in the band (start and end, as precise as known), their
  instruments or roles, and whether they were a founding member.
- **FR-002**: For each member, the app MUST look for one portrait photo from Wikimedia Commons (through the
  member's Wikidata entry) and keep a resized copy in the app's data directory, like other artwork.
- **FR-003**: These lookups MUST follow the existing online rules: only when online lookups are on, only
  through the one network module, and sending only MusicBrainz and Wikidata ids and Commons file names, never
  anything about the owner's files or collection.
- **FR-004**: Bands already matched before this feature MUST get their members on the next online fetch,
  once; after that, members are refreshed when the band info is refreshed or the band is re-identified.
- **FR-005**: Re-identifying a band MUST replace its members and member photos; photos no longer used MUST be
  removed from the data directory.
- **FR-006**: Solo artists (the source says the artist is a person) MUST NOT get a members list.

**Showing (web)**

- **FR-007**: The concert page MUST show an "In this concert" row with the members whose span includes the
  concert's date (year-only and month-only dates count generously at the edges); when the concert has no
  date, or no member has a known span, it MUST show the current members under the title "Members". A dated
  concert that nobody's membership covers (before the band formed, gaps in the data) shows no row.
- **FR-008**: The band page MUST show "Members": current members first (founding members first, then by when
  they joined), then former members dimmed with their years.
- **FR-009**: Each member MUST show as a round photo (or a circle with initials when there's no photo), the
  name, and the instruments in muted text, matching the app's existing look. A small "Photos: Wikimedia
  Commons" credit MUST appear under any row that shows at least one photo.
- **FR-010**: Rows MUST show at most 12 members, then "and N more".
- **FR-011**: The published (friends) copy MUST show the same members rows as the owner's pages: members and
  their photos are public facts like the biography, and no owner data is added.
- **FR-012**: No members row (and no empty heading) MUST appear when there's nothing to show.

**Showing (TV)**

- **FR-013**: The TV concert screen MUST show the same lineup as the web concert page (same rule, same order)
  as a row of large round photos with the name and muted instruments, scrolling sideways with the remote;
  focused photos grow slightly, with motion only where the TV allows animations.
- **FR-014**: Members and their photos MUST reach the TV both from the Mac (paired) and from the NAS copy, so
  the row shows with the Mac switched off.
- **FR-015**: The TV build carrying this MUST be version 0.16.0 (shipped as 0.16.1 with FR-015a).
- **FR-015a** (owner, 2026-12-25): Settings → Playback → Concert page → **Band members** (on by default)
  turns the TV's members row on or off.

**Data rules**

- **FR-016**: Members belong to the band info: they MUST be included in backups and restored with them, and
  shown read-only in production like the rest of band info.
- **FR-017**: All visible text (row titles, "and N more", the credit, years) MUST come from the app's message
  files (web) and the TV's strings.

### Key Entities

- **Band member**: a person in a band: name, the person's MusicBrainz id, Wikidata id (when known), the
  instruments or roles, whether they were a founding member, and an optional photo. Belongs to one band
  (a band's info); the same person in two bands in the catalog is stored once per band.
- **Membership span**: one stretch of time a member was in the band: start and end, each as precise as known
  (year, year-month or full date), end empty while still in the band. A member has one or more.
- **Member photo**: a resized portrait kept in the data directory, with where it came from (the Commons file)
  so the credit can be shown; removed with its member.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After one online fetch, at least 80% of matched bands that have members on MusicBrainz show a
  members row, with a photo for at least half of the members shown.
- **SC-002**: For 10 concerts checked by hand across eras (including Depeche Mode before 1995 and after
  2022), the "In this concert" row lists the right people every time.
- **SC-003**: Opening a concert page or TV concert screen is no slower than today in normal use (members come
  from stored data; nothing is fetched while browsing).
- **SC-004**: The TV row works the same with the Mac on and off (checked on the device with screenshots).
- **SC-005**: No request leaves the Mac with online lookups off, and none carries anything but public ids
  and file names (checked against the network module's log in tests).

## Assumptions

- MusicBrainz's member history and Wikidata's portrait (Commons) are good enough for the bands in the
  catalog; members can't be edited by hand in this version (a later "Fix members" is out of scope).
- Commons photos are freely licensed; a general "Photos: Wikimedia Commons" credit is enough for a personal
  app and its private friends copy (no per-photo author line in this version).
- Members of guest musicians or touring players who aren't listed as band members on MusicBrainz don't
  appear; the row is the band as MusicBrainz records it.
- Solo artists show no row in this version (their touring band isn't recorded reliably).
- Focusing a member on the TV does nothing more than highlight it (no person page in this version).
- The existing band info fetch, artwork cache and NAS snapshot carry the new data; no new setting is added
  (online lookups already gate it).

## Checked (2026-12-25)

- Unit tests: lineup rule (Wilder 1985 in / 2023 out, Fletcher until 2022-05, rejoined member, year
  edges, no date, split band), MusicBrainz / Wikidata parsing from saved answers, store upsert / replace,
  cache repair keeps member and show photos, backup round trip, fetch with lookups off / failures /
  re-identify, and request URLs carrying only ids and file names. `pnpm test`: 366 pass, 0 fail.
- One-time fill on the owner's catalog: 186 bands checked, 122 with members, 64 solo or none; 1,509
  members. MusicBrainz sometimes answers 503; one retry after 3 s covers most of them. The first run got
  460 photos because Wikimedia throttled the downloads (429). With a 1 s pace and the retry of known
  portraits: 749 photos, and 68% of the members shown in concert rows have one (SC-001: met). 219 known
  portraits are still waiting for the next online fetch.
- MusicBrainz quirks seen: a group listed as a member ("Paul Rodgers and Company", now left out), and
  undated memberships (Paul Rodgers in Bad Company counts as "always", so a 1986 row lists him).
- Web initials: Bad Company 2002 shows "PC" on a tinted circle (before the group was left out).
- Not checked: the TV's initials circle (every hero concert's lineup has photos, and OK on search
  results or Continue watching starts playback); the TV with the Mac's TV API (it ran from the NAS copy);
  the friends copy's publish run (`sanitize.ts` keeps `band_member`, but the build wasn't run).
- Web: Depeche Mode 2006 shows Fletcher, Gahan and Gore; 2025 shows Gahan and Gore; the undated concert
  shows "Members". The band page shows current members, then former ones dimmed with "1980–2022",
  "1980–1981" and "1982–1995". Tall Commons portraits keep their top so faces stay in the circle.
- TV 0.16.1 from the NAS copy (Mac's TV API not used): Judas Priest, Epitaph (2013) shows "In this
  concert" with Hill, Halford, Tipton, Travis and Faulkner. Down from the setlist scrolls to the row,
  Right moves across it, Up goes back. Robbie Williams (solo) shows no row. With Band members off,
  The Cure shows no row.

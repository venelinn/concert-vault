# Roadmap

Ideas the owner wants later. Each becomes a spec (`/speckit-specify`) when it's picked up; nothing here
is planned work yet. Newest first.

## TV app builds its own catalog

*Moved to `specs/005-standalone-tv/` on 2026-12-07.*

*Added 2026-12-01.* When there's no catalog folder, the TV doesn't just index folders (spec 003 US6) but
creates a real catalog of its own: scans the picked folders, looks up missing details and artwork online
(TMDb, MusicBrainz, fanart.tv, as the Mac does, opt-in), lets the owner fix names and pick artwork with the
remote, and can publish that catalog to a shared folder so other TVs use it too. The Mac app stays the
richer editor; this makes the TV fully standalone.

Open questions: editing with a remote (how much is practical), where online API keys live, conflicts when
both the Mac and a TV publish a catalog (one owner of the catalog folder at a time?), constitution
(online lookups from the TV, a second place where the catalog is edited).

## Catalog folder in the cloud (Google Drive, Dropbox)

*Added 2026-12-01.* The TV reads the catalog through `SyncFiles` (spec 003 research N11), so a cloud folder
could hold it. Needs a constitution amendment: catalog data in a third party's storage.

## Google TV home "Continue watching"

*Tried in spec 003 Phase 10 (research N12): not possible.* Google TV shows Watch Next entries only from
apps it has verified; a directly installed app is filtered out. Only an option if the app is ever
distributed through Google Play (Engage SDK enrollment).

## My list as a play queue

*Added 2026-12-01.* The owner wants My list to line up concerts to play (spec 002 FR-023 adds the My list
page). Later: "Play all" on the My list page that plays the list in order, one concert after another,
and an option to drop a concert from the list once it's watched.

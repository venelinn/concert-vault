# Contract: TV deep link and Watch Next entry

> **Not delivered** (2026-12-09): Google TV ignores Watch Next entries from directly installed apps
> (spec 003 phase0-results.md, Phase 10). Kept as a record; see research R7.

## Deep link

`concertvault://play/<concertId>` — `MainActivity` intent filter (VIEW, BROWSABLE, DEFAULT).

- Opens the concert in the player at its resume point (the same resume rule as the concert page's Play).
- Unknown concert or no catalog yet: open the app home and show the usual "not found" message.
- The link carries only the concert id; it is never accepted from outside the device for anything else.

## Watch Next entry (system TV provider, `WatchNextPrograms`)

| Field | Value |
|---|---|
| type | `TYPE_MOVIE`; watch-next type `WATCH_NEXT_TYPE_CONTINUE` |
| internalProviderId | concert id |
| title | concert title, else artist |
| description | `artist · date · venue` (present parts) |
| posterArtUri | `content://app.concertvault.tv.art/<concertId>.jpg` (read-only provider, app files only) |
| durationMillis / lastPlaybackPositionMillis | from the progress report |
| lastEngagementTimeUtcMillis | time of the report |
| intentUri | the deep link above |

Lifecycle: upsert on pause/leave when progress exists and not finished; delete when finished, cleared,
missing from the catalog, or `watch_next_enabled` turns false (delete all).

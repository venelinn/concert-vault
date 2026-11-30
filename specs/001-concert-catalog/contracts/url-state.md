# Contract: Pages and URL State

All view state lives in the page address (FR-018). The same URL always shows the same view of the
same data.

## Pages

| Path | Screen | Spec |
|------|--------|------|
| `/` | Home: featured concert and shelves | US6, FR-038 |
| `/catalog` | Catalog: grid or list with search, sort and filters (parameters below) | US2 |
| `/concerts/[slug]` | Concert detail: backdrop, details, notes, corrections, files, artwork, duplicates. The slug reads `artist-title-year-<first 8 hex of the UUID>`, for example `roger-waters-this-is-not-a-drill-2023-374cb2ea`. Old full-UUID links and outdated slugs (after a rename) are redirected permanently to the current slug. | US3, US6, FR-019, FR-041 |
| `/duplicates` | Duplicate groups | US5 |
| `/settings` | Redirects to `/settings/sources` (Settings area, FR-070) | FR-070 |
| `/settings/sources` | Sources and sync | US1 |
| `/settings/stats` | Stats (FR-067); its "missing" links open `/catalog?missing=…` | FR-067, FR-068 |
| `/settings/online` | Covers & band info: online lookups, TMDb and fanart.tv keys, Fetch | FR-035, FR-071 |
| `/settings/backup` | Backup & export: JSON and Postgres export, restore | US4 |
| `/settings/publish` | Publish to the web | US8 |
| `/sources`, `/stats` | Old addresses: temporary redirects to `/settings/sources` and `/settings/stats` (not in the published copy) | FR-070 |
| `/art/[id]/[size]` | Cached artwork image (route, not a page) | R11 |

When no sources exist, `/`, `/catalog` and `/duplicates` redirect to `/settings/sources` (acceptance
scenario 1.1). An unknown or ambiguous slug shows the not-found page.

## `/catalog` parameters

| Param | Values | Default | Meaning |
|-------|--------|---------|---------|
| `q` | text | (none) | Free-text search. Split on whitespace; every word must match `search_text` (FR-014). |
| `view` | `grid` \| `list` | the `default_view` setting | FR-040. |
| `sort` | `date` \| `artist` \| `venue` \| `added` | `date` | Sort field (FR-015). `artist` uses `sort_artist`, which ignores a leading article. |
| `dir` | `asc` \| `desc` | `desc` | Sort direction. Unknown values always sort last, in both directions. |
| `artist` | text, can repeat | (none) | Matches the effective artist exactly, ignoring case. If repeated, any of the values can match. |
| `yearFrom` | `YYYY` | (none) | Inclusive. |
| `yearTo` | `YYYY` | (none) | Inclusive. |
| `format` | `FLAC`, `MKV`, … (can repeat) | (none) | If repeated, any of the values can match. |
| `media` | `audio` \| `video` | (none) | |
| `source` | source UUID (can repeat) | (none) | If repeated, any of the values can match. |
| `notes` | `1` | (none) | Only concerts with non-empty notes. |
| `missing` | `1` \| `0` | (none) | `1` shows only concerts missing from disk; `0` shows only present ones. |
| `incomplete` | `1` | (none) | Only concerts with an unknown artist or date (the "Needs details" shelf). |
| `dups` | `only` \| `preferred` | (none) | `only` shows only concerts in an open duplicate group. `preferred` hides non-preferred copies (FR-016, research R10). |
| `page` | integer ≥ 1 | `1` | 60 results per page in grid view, 100 in list view. |

Rules:

- Different parameters combine with AND (FR-016). Repeated values of one parameter combine
  with OR.
- Invalid values, including unknown source ids, are ignored as if the parameter were absent. They
  never cause an error page.
- "Clear all" (FR-017) goes to `/catalog?view=<current view>`.
- The page shows the total number of matching concerts, ignoring pagination (FR-017).
- Every home shelf has a "See all" link to the equivalent `/catalog` URL: "Recently added" →
  `sort=added`; "Needs details" → `incomplete=1`; "Video concerts" → `media=video`; "Audio
  concerts" → `media=audio`; "The 1990s" → `yearFrom=1990&yearTo=1999`; an artist shelf →
  `artist=<name>&sort=date`.
- A link to a concert carries the current query string in a `back` parameter, so returning keeps
  the view.

## `/duplicates` parameters

`source` (UUID, can repeat) limits the page to groups with at least one copy in those sources.
`dismissed=1` shows dismissed groups instead, so a dismissal can be undone.

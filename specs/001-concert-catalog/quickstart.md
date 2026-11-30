# Quickstart: Validating the Concert Catalog

This guide checks the feature by hand from start to finish (constitution: Development Workflow).
The pages, functions and export files it relies on are defined in [contracts/](./contracts/), and
the fields in [data-model.md](./data-model.md).

## Prerequisites

- Node.js 22.18 or later (`node -v`). The app uses the built-in `node:sqlite` and TypeScript type
  stripping.
- Dependencies installed with `pnpm install`.
- `ffmpeg` on `PATH` for video-frame artwork (`ffmpeg -version`). It is optional: scenario 10
  covers running without it.
- Optional, for scenario 19: a local Postgres (`psql`) or an empty Supabase project.

## Set up test sources

Run `pnpm fixture` to create two source folders under `./fixtures/` (git-ignored). The media
files are small valid stubs. Videos are 10-second color-bar clips generated with ffmpeg.

**`fixtures/source-a/`**

| Path | Expected result |
|------|-----------------|
| `Radiohead - 1997-06-28 - Glastonbury, Pilton/` with 3 `.flac` files, `folder.jpg` and `info.txt` | 1 concert, FLAC, all fields recognized. Poster from `folder.jpg`. `info.txt` is ignored. |
| `Sigur Rós - 2008-11-21 - Alexandra Palace, London/CD1/`, `CD2/`, with cover art embedded in the FLACs | 1 concert. Disc folders are merged. Poster from the embedded cover. |
| `Videos/Phish 1995-12-31 MSG.mkv`, `Videos/Phish 1997-11-22 Hampton.mkv` | 2 concerts (FR-002 rule 2). Posters from video frames. |
| `Loose Show 2001.mp3` at the source root | 1 concert, date `2001`. Generated poster. |
| `untitled bootleg/track01.mp3` | 1 concert with artist, date and venue "Unknown". Generated poster, shown in "Needs details". |

**`fixtures/source-b/`**

| Path | Expected result |
|------|-----------------|
| `Radiohead 1997.06.28 Glastonbury/` with 2 `.mp3` files | 1 concert. A duplicate of the source-a Radiohead show. |
| `Sigur Ros - 2008-11-21 - Alexandra Palace/` with 1 `.flac` | 1 concert. A duplicate of the source-a Sigur Rós show (accents ignored). |
| `Phish 1995-12-31 late show/` with 1 `.mkv` | 1 concert. A duplicate of the source-a Phish MSG show. |
| `Pearl Jam - 2000 - Seattle/` with 1 `.mp3` | 1 concert. Partial date, so never a duplicate. |
| `The Rolling Stones - 1972-07-26 - MSG, New York/` with 1 `.mp3` | 1 concert. Sorts under R. |

Expected totals: 11 concerts and 3 duplicate groups (Radiohead, Sigur Rós, Phish 1995-12-31).

## Scenarios

### Sources and sync (US1)

1. **First source**: run `pnpm dev` and open `http://localhost:3000`. You are sent to Sources.
   Add `fixtures/source-a` and sync. → 6 concerts, each showing the source "source-a". The summary
   shows 6 added and 0 skipped.
2. **Second source and overlap (1.7)**: add `fixtures/source-b`, then try adding
   `fixtures/source-a/Videos` and `fixtures`. → Both are refused, naming the overlapping source.
   Sync all. → 11 concerts.
3. **Sync one source (1.4)**: add `Wilco - 2004-06-12 - Chicago/` (one `.mp3`) to source-b, then sync
   source-b only. → It is added, and source-a's last sync time doesn't change.
4. **Offline source (1.6, SC-009)**: rename `fixtures/source-b` to `source-b-off` and sync all. →
   source-b shows "Offline", 0 of its concerts become missing, and their posters still show.
   Relocate source-b to `fixtures/source-b-off` and sync it. → Its concerts are present again.
5. **Progress (1.5)**: run `pnpm fixture -- --large` (adds `fixtures/source-large` with 10,000
   concerts), add it, and sync. → The "found" count climbs, and the home screen and catalog can be
   used during the sync.

### Look and feel (US6)

6. **Home screen**: open `/`. → A featured concert with real artwork in the hero, then the
   shelves: Recently added, Needs details (the untitled bootleg and Loose Show 2001), Video
   concerts, Audio concerts, decades, and artist shelves. No shelf is empty. Every "See all" opens
   `/catalog` with the matching filter.
7. **Artwork origins (6.1–6.4, SC-011)**: Radiohead (source-a) uses its folder image, Sigur Rós
   (source-a) its embedded cover, the Phish concerts video frames, and Loose Show a generated
   poster. Every Pearl Jam concert has the same generated colors. No broken image appears anywhere.
8. **Hover card and motion (6.8)**: hover a poster for half a second. → A wide card grows from
   it, showing artist, date · venue, format and duration, and nothing else on the shelf moves.
   Turn on macOS "Reduce motion" and reload. → The card appears without animation.
9. **Detail page (6.9)**: open Radiohead. → A full-screen backdrop with a gradient, a large title,
   and chips for date, venue, city, FLAC, duration, size and source.
10. **No ffmpeg**: start the app with `PATH` set so that `ffmpeg` can't be found, then sync a new
    video concert. → A one-time notice appears, and the video gets a generated poster.
11. **Keyboard and browsers (FR-042)**: navigate the home screen with only Tab, Shift+Tab and
    Enter. → The focus ring is always visible, focusing a poster scrolls it into view and (after a
    moment) shows its hover card, the shelf buttons work, and Enter opens the concert, with focus on
    its title. Repeat in Safari (hover card from the fallback script) and Firefox (no hover card;
    posters and captions still work).

### Online artwork and fixing matches (US6, US7)

12. **Off by default (6.5, SC-013)**: with the browser's network tab open (and, optionally, a
    proxy such as Little Snitch), browse for a minute. → No request goes anywhere except
    `localhost`.
13. **Fetch (6.6)**: in Settings, turn on online artwork and choose "Fetch artist images". →
    Progress is shown, and Pearl Jam, Phish and others get artist images (the Loose Show artist
    shows "no match"). Turn off the network and reload. → The images still show.
14. **Identify artist (7.1–7.3)**: open a Phish concert, then ⋯ → Identify artist. → Up to 10
    candidates, each with a description, country and years. Pick the right one. → The new images
    appear on all Phish concerts. Run "Fetch artist images" again. → Phish isn't changed (it's
    pinned). Choose "None of these" for another artist. → Its online images are removed.
15. **Your own artwork (7.4)**: on Loose Show, ⋯ → Choose artwork → upload a JPG as the poster. →
    It is used at once. Sync source-a. → It is still used. Paste an image address as the backdrop.
    → It appears.
16. **Refresh and reset (7.5–7.7)**: copy any JPG into `Pearl Jam - 2000 - Seattle/` as
    `cover.jpg`, open that concert and choose Refresh from files. → The poster becomes the new
    image, and the change summary says no details changed. Set the artist on the Rolling Stones
    show to "Rolling Stones", then use Reset to scanned details.
    → It is back to "The Rolling Stones". Use Rename artist everywhere on Pearl Jam → "Pearl Jam
    (band)". → The count is shown first, then every Pearl Jam concert updates.

### Finding, notes, duplicates, backup (US2–US5)

17. **Search, sort, filter (US2)**: in `/catalog`, type `sigur ros`. → 2 results. Sort by artist.
    → "The Rolling Stones" appears under R, with "The" dimmed. Filter by MKV and source-a. → 2
    results. Switch to list view and copy the URL into a new tab. → The same view appears. With
    the large source, typing and re-sorting update with no noticeable delay (SC-003).
18. **Notes, corrections and duplicates (US3, US5)**: write a note on the untitled bootleg and set
    its artist to "Wilco" and its date to 2004-06-12. → A Wilco group appears in Duplicates (5.5).
    Open Duplicates. → It shows the Radiohead, Sigur Rós, Phish and Wilco groups, and Duplicates
    opens in under 1 s with the large source (SC-010). Mark the FLAC Radiohead as preferred. →
    `/catalog?dups=preferred` hides the MP3 copy. Dismiss the Phish group. → It disappears.
19. **Backup and Postgres export (US4, SC-005, SC-014)**: export the JSON, delete
    `./data/concert-vault.db`, restart, and import. → Sources, concerts, notes, corrections,
    preferred copies, dismissals and artwork choices are all back, with the same ids in the URLs.
    Then choose "Export for Supabase / Postgres", run the file with
    `psql -v ON_ERROR_STOP=1 -f concert-vault-postgres-*.sql` against an empty database (or paste
    it into Supabase's SQL editor). → No errors, and `select count(*) from concert` matches the
    app.
20. **Read-only sources (SC-006)**: compare `pnpm fixture:hash` from before step 1 with now. →
    The only differences are the files you added or renamed yourself (steps 3, 4, 5 and 16).
    Uploaded and online artwork exist only under `./data/artwork/`.
21. **Offline (SC-007)**: turn off the network and repeat steps 6, 17 and 18. → Everything works.
22. **Published copy, built only (US8, SC-019)**: run `pnpm publish:site --no-deploy`. → It ends
    with "privacy check: clean" and `publish/out/` contains `index.html`, `catalog.html`, one page per
    concert and band, and `art/`. `grep -r "/Volumes" publish/out` finds nothing; no `.db` file is
    in `publish/out`.
23. **Published copy on Netlify (US8)**: run `pnpm publish:site --set-password` (first time: log
    in and link a site when asked). Open the printed URL on a phone. → A password prompt appears
    before anything loads; with the right password Home, Concerts (search "floyd", sort A–Z, Group
    by band), a band page and a concert page with notes work; there are no Sources/Settings, no
    file list, no "Save to folder". Change a note locally and use Settings → "Publish now". →
    The site shows the new note.

## Automated checks

```bash
pnpm typecheck   # tsc --noEmit
pnpm lint
pnpm test            # node --test: parsing, recognition, overlap, sync merge, duplicates,
                    # artwork ranking, export/import, Postgres schema parity
```

## Audit notes (2026-11-29)

- **Privacy / offline (T091)**: the only outbound HTTP is `src/lib/online/http.ts` (`getJson`,
  `getImage`), and both throw `OfflineDisabledError` unless `online_artwork` is on; the browser
  only calls the app's own `/api/*` routes (candidate thumbnails are proxied). No CDN, no web
  fonts, telemetry disabled. Filesystem writes: the artwork cache, temporary ffmpeg frames and
  `publish.log`/`publish.json` all live under the data directory; `src/lib/sidecar/write.ts` is the
  only writer next to media (opt-in, exclusive create, never overwrites files it didn't write).
  `scripts/publish.ts` writes only `publish/` and is owner-triggered.
- **Performance (T090)**, 10,000 synthetic concerts, 800 artists: catalog 1–96 ms (worst case:
  grouped A–Z), duplicates 1 ms, home shelves 5 ms, bands 9 ms. No index changes needed.
- **Frontend rules (T092)**: every component folder has `index.ts`, no `.stories.tsx`, no raw
  headings/buttons/inputs/selects outside `src/components/ui/`, no literal colors outside
  `tokens.scss`, no `!important`, no inline styles, all motion inside
  `prefers-reduced-motion: no-preference`. Added a skip link and a forced-colors focus outline for
  posters. One `<h1>` per page (extra ones are inside `<dialog>`s). Still to do by hand: keyboard-only
  pass, AA contrast on the lightest backdrop, and hover/scroll long tasks in the Performance panel.

# Concert Vault — agent notes

Local-only Next.js catalog of the owner's downloaded concerts. Governance:
`.specify/memory/constitution.md`. Features: `specs/001-concert-catalog/` (spec, plan,
research R1–R15, data-model, contracts, tasks); `specs/002-google-tv-app/` (watch list,
TV API for paired LAN devices via `server.ts`, Kotlin Google TV app under `tv/`; research T1–T16);
`specs/003-tv-nas-playback/` (Mac publishes a read-only snapshot to the NAS, TV syncs it over
SMB and plays from the owner's file shares with the Mac off; research N1–N13, contract
`contracts/nas-snapshot.md`); active: `specs/004-friend-picks/` (published copy only: friends pick
concerts in `localStorage` and send the list via Netlify Forms, `__forms.html` skeleton written by
`scripts/publish.ts`; research F1–F6, contract `contracts/picks-form.md`); `specs/006-chapters/` (spec only, written after the work: Settings →
Chapters and the separate Concert Chapters app); `specs/008-tv-screensaver/` (spec only: idle screensaver on the TV, Settings → Screensaver, `isAmbientBackdrop` in `src/lib/artwork/ambient.ts`); `specs/009-backdrop-quality/` (spec only: Posters & band info → Backdrop quality with grade filters and fixes, grades in `src/lib/artwork/backdrop-grade.ts`); `specs/010-chapter-review/` (spec only: flag a concert in the TV player with reasons — wrong chapters, won't play, sound, picture, subtitles, info — and what the player saw; `chapter_review` in `src/lib/db/chapter-review.ts`; Settings → Flagged on TV with a red count; saving chapters clears only the chapters reason); `specs/011-playlists/` (YouTube-style playlists of concerts and songs, web + TV 0.6.0: `src/lib/db/playlists.ts`,
`src/lib/playlists/`, TV API `/playlists`, NAS viewing kind `playlist`); `specs/012-smart-playlists/` (Collections from data under Playlists: series approved by the owner in Settings → Collections, festivals, venues, decades, documentaries; `src/lib/collections/`, TMDb details cache `tmdb_facts`; TV 0.7.0); `specs/014-subtitles/` (TV 0.13.0: subtitles inside the video file, Subtitles button and panel in the player,
Settings → Playback → Subtitles; `tv/.../player/Subtitles.kt`; a new track reloads the player, Media3 1.9.0); `specs/016-tv-polish/` (TV 0.14.4–0.15: 96 kHz DTS passes only its core, `player/PassthroughGuard.kt`; CC label from `quality.subtitles`; DTS sound filter; `ResolutionChip`; Documentaries keep their place); TV 0.16.2: Picture shape button in the player (Automatic, 16:9, 4:3, 16:10, 2.35:1) stretches a squeezed DVD back, kept per concert on the TV, `tv/.../player/PictureShape.kt`; `specs/015-play-next/` (TV 0.14: Play next when a concert ends, the same artist first, a 15 s card, at a credits chapter when there is one; `tv/.../player/PlayNext.kt`, Settings → Playback → Play next); `specs/007-watch-history-search/` (TV viewings →
`watch_session` history and Stats → Watching; TV search suggestions incl. songs, voice, Watch Next,
On this day, song versions; contracts `viewing-sessions.md`, `song-key.md`, `tv-links.md`); `specs/017-band-members/` (built, TV 0.16.0: band members with
round photos, "In this concert" lineup by date on web + TV 0.16.0; MusicBrainz `member of band` + Wikidata
P18 → Commons, table `band_member`, square `portrait` art served via `getArtwork`, `src/lib/members/`;
research M1–M16, contract `contracts/members.md`; Wikimedia hosts get a User-Agent with the repo URL or they answer 429; Wikipedia lead photo fallback; band page "Member photos" modal: Update photos, your own photo, remove — `photo_source` `manual`/`none` survive fetches). Later ideas: `specs/ROADMAP.md`.

## Before any UI work (components, pages, SCSS)

1. Load the `frontend-rules` skill (the owner's boats-web rules: `css-styling.mdc`,
   `html-rules.mdc`, `component-patterns.mdc`) and follow it.
2. Run Google's `modern-web-guidance`: `npx -y modern-web-guidance@latest search "<2–5 words>"`, then
   `retrieve "<id>"`. Guides used here: `carousel`, `hovercard`, `dialog`, `navigation-drawer`,
   `animate-to-from-top-layer`, `same-document-transitions`, `optimize-image-priority`, `motion`,
   `accessibility`.
3. `frontend-rules` wins conflicts. **Owner overrides**: no Storybook and no `.stories.tsx` files.

## Browser policy

Baseline Widely available is required. Newer features are allowed only as progressive
enhancement (the page must work without them). No polyfill packages.

## Conventions

- Components: `src/components/[ui/]Name/{Name.tsx, Name.module.scss, index.ts}`; props as `type`.
- All visible text from `messages/en.json` via next-intl. No hardcoded copy.
- Text is styled only through `@include typo.*` (`src/styles/_typo-mixins.scss`): no `font-size`,
  `line-height` or `font-weight` in components; a one-off size is a token passed as `$size`.
- No literal colors outside `src/styles/tokens.scss`; no `!important`; no inline styles; BEM;
  `--_` private vars swapped in states/media queries; motion only inside
  `@media (prefers-reduced-motion: no-preference)`.
- A property is never set again inside a `@media` / `@container` block: declare it once as
  `prop: var(--_block-name, <default>)` and set only the variable in the query. Variables are named
  after the block and element (they inherit). A property that exists only inside the query stays a
  plain declaration. `pnpm lint:styles` (part of `pnpm lint`) fails on a re-set property
  (`src/lib/style-check/query-overrides.ts`); it compares selectors as written and does not look at
  `:hover` / `data-*` states, which still follow the same rule by hand.
- `src/lib/**` uses relative imports with `.ts` extensions and no Next.js imports, so
  `node --test` can run it directly (type stripping: no enums, no parameter properties).
- Editing is dev-only: notes, corrections, Fix details & artwork, Band images, Find cover, Save to
  folder, remove and backup import render and run only when `EDITING_ENABLED` (`src/lib/edit-mode.ts`,
  `NODE_ENV !== "production"`); every such server action returns `err("readOnly")` otherwise.
  Exception: owner viewing data (My list `watchlist_entry`, later playback progress) changes in
  production too (constitution 3.1.0) — `src/actions/watchlist.ts` has no gate. It is exported in
  backups and wiped from the published snapshot (`src/lib/publish/sanitize.ts`).
- Privacy (constitution I/II): network calls only via `src/lib/online/http.ts` (gated by the
  `online_artwork` setting; sends artist/title/year and TMDb/MusicBrainz ids only; fanart.tv gets
  MusicBrainz ids only); API keys (`tmdb_api_key`, `fanart_api_key`) are never exported or
  published. Next.js telemetry stays disabled.
- Media files are never modified (constitution IV v2.0.0): `src/lib/artwork/` writes only inside
  the data directory; `src/lib/sidecar/write.ts` is the ONLY code that writes next to media —
  Kodi/Jellyfin sidecars, opt-in per source or "Save to folder", never overwriting files it
  didn't write (tracked in `sidecar_file`).
  Exception (constitution 3.8.0): the concert-chapters app's "Convert to MKV (lossless)" writes a
  checked MKV beside an MP4/M4V/MOV and, on the owner's confirm, moves the original to the Trash. The
  vault then only repoints the same `media_file` row (`adoptConvertedVideo`, id kept so progress stays).

- Chapters: drafting is done by the owner's separate `concert-chapters` app (folder beside this one, or
  `CONCERT_CHAPTERS_HOME`). `src/lib/chapters/tool.ts` starts it for one video (dev only, needs
  `online_artwork`; it gets artist/date/venue/city) and `/settings/chapters/<slug>` frames its page
  beside the Settings menu (`/concerts/<slug>/chapters` redirects there). Nothing starts until the
  owner presses "Fix chapters". Its drafts stay in its own `out/vault/`; "Done: save chapters"
  (`src/actions/chapters.ts`) writes `<video>.chapters.txt` through `writeChapterFile`, and chapters
  the app writes into the video are read back from the file. `/settings/chapters` lists videos without songs.
  A concert on several discs has a video per disc (`chapterVideos`, name order): the Chapters page is
  for one of them (`?part=2`; the longest when none is named), a switch at the top goes to the others,
  and every action in `src/actions/chapters.ts` takes that video. Done then stays on the page.
  A video qualifies when it is 20 minutes or longer or already has chapters of its own (`mainVideo`);
  placeholder chapter names in any language ("Chapter 01", "Епизод 02") count as unnamed (`GENERIC` in
  `src/lib/setlist.ts`). Bar order: Play in VLC, then Done (`outline`) and Put chapters into the video
  (`tinted`, a full-size accent-tinted `Button` variant).
- Joined concerts (spec 001 FR-024b): Fix → Files & name → "Same show in other files" joins a split
  show's "Part 2" / second disc into one concert, as parts or extras. Rule table `concert_join`, folded in
  by `foldJoins` at every sync and refresh (`src/lib/scan/joins.ts`, `src/lib/db/joins.ts`,
  `src/actions/joins.ts`); nothing on disk moves. `naturalCompare` reads names without the extension.
- Home videos (spec 018, `specs/018-home-videos/`): `content_type = 'home'`, set per source (Settings →
  Sources switch, `source.home_videos`, `applySourceType` after each sync) or per item (Type control,
  `type_by_owner` wins). Out of Concerts, every Home row (Continue watching and My list too), bands, stats, collections and online lookups; in
  search, My list, playlists and one Playlists card per Home videos source (`homeLists`, id
  `home-<source id>`; hand-typed elsewhere: `home-videos`). Never published. New
  catalog queries must add `content_type IS NOT 'home'` where only concerts belong.
- Stats headline: share of all details filled in, the city and setlist included (both optional for
  "fully detailed"), rounded down (spec 006 FR-012).

- Routes: Settings is one area (`src/app/settings/layout.tsx` + `SettingsNav`): `/settings/sources`,
  `stats`, `chapters`, `online`, `backup`, `publish`; `/sources` and `/stats` redirect (next.config.ts).
- Shared helpers: `src/styles/_motion.scss` (`sibling-position`, `sibling-tint`, `tone-tint`,
  `stagger-in`, `wipe-in`, `reveal-on-scroll`; keyframes per module via `motion-keyframes`),
  `resolution-tone` in `_mixins.scss` + `src/lib/resolution-tone.ts` (4K · HD · SD),
  `ui/Breadcrumbs`, `ui/Logo`, `Button` `loading`, `SettingsGroup`/`SettingsRow`, `InfoTip`.
- Uploads: 4 MB (`src/lib/upload-limits.ts` drives `serverActions.bodySizeLimit`); check sizes in the
  browser too. Artwork is fitted by shape (`fitFor` in `src/lib/artwork/process.ts`).
- Brand: sources in `design/brand/`; `pnpm brand:icons` regenerates `public/` icons. Logo explorations
  live in `design/logo/`.

## Commands

`pnpm dev` · `pnpm dev:tv` (TV API on the LAN) · `pnpm dev:lan` (dev:tv, and the whole app opens on the
owner's laptops at the Mac's address; constitution 3.9.0) · `pnpm typecheck` · `pnpm lint` · `pnpm test` · `pnpm fixture` · `pnpm brand:icons`

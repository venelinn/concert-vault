---
description: "Tasks for spec 017: band members with photos"
---

# Tasks: Band members with photos

**Input**: Design documents from `specs/017-band-members/` (plan.md, spec.md, research.md M1–M14,
data-model.md, contracts/members.md, quickstart.md)

**Tests**: included. The plan names `node --test` unit tests (the lineup rule, parsing, repair, backup,
the publish cache-key rule), and SC-002/SC-005 need them.

**Organization**: grouped by user story. US4 (fetching without extra work) comes after the stories that
show data, because US1 already brings a forced, single-band fetch. US4 adds the backfill, re-identify and
refresh rules.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: US1–US4 from spec.md

## Path conventions

Next.js app at the repository root (`src/`, `tests/unit/`, `messages/`, `db/postgres/`). TV app under
`tv/app/src/main/`. `src/lib/**` uses relative imports with `.ts` extensions and no Next.js imports (CLAUDE.md).

---

## Phase 1: Setup

**Purpose**: fixtures and the module folder.

- [X] T001 Create `src/lib/members/` and save the MusicBrainz and SPARQL responses for Depeche Mode as test
  fixtures: `tests/fixtures/members/depeche-mode-mb.json` (`artist/8538e728-ca0b-4321-b7e5-cff6565dd4c0?inc=artist-rels&fmt=json`),
  `tests/fixtures/members/depeche-mode-sparql.json` (P434 → item + P18 for its member MBIDs, research M2),
  and `tests/fixtures/members/solo-person-mb.json` (any `type: "Person"` artist). Fetch them once with the
  app's User-Agent; they contain only public data.

---

## Phase 2: Foundational (blocking prerequisites)

**Purpose**: storage, image shape, serving, cache safety, backups and the pure lineup rule. Every story needs these.

**⚠️ No story work starts until this phase is done.**

- [X] T002 Add table `band_member` to `TABLES` in `src/lib/db/schema.ts` with the columns, nullability, defaults,
  FK `ON DELETE CASCADE`, `UNIQUE (artist_key, musicbrainz_id)` and index `band_member_artist` as defined in
  data-model.md (`band_member.id`, `band_member.artist_key`, `band_member.musicbrainz_id`, `band_member.wikidata_id`,
  `band_member.name`, `band_member.roles`, `band_member.founder`, `band_member.spans`, `band_member.sort_order`,
  `band_member.photo_source`, `band_member.photo_cache_key`, `band_member.photo_width`, `band_member.photo_height`,
  `band_member.photo_placeholder`, `band_member.photo_color`, `band_member.fetched_at`). Add column
  `artist_lookup.members_checked_at` (data-model.md `artist_lookup.members_checked_at`) to the table and to
  `ADDED_COLUMNS`. The file already has uncommitted edits from other work: edit on top of them.
- [X] T003 [P] Mirror T002 in `db/postgres/schema.sql` (same table, constraints and new column; data-model.md
  `band_member.*`, `artist_lookup.members_checked_at`) so the R14 parity test in `tests/unit/portability.test.ts`
  passes. The file has uncommitted edits from other work: edit on top of them.
- [X] T004 [P] Add the `portrait` role to `src/lib/artwork/process.ts` (research M6): `ArtworkRole`, `SIZES`
  (`sm` 240×240, `lg` 480×480), `SLOT_RATIO` 1. `fitFor` always returns `crop` for it. `processImage` uses
  `sharp.strategy.attention` for portraits and a 16×16 placeholder.
- [X] T005 Add `memberPhoto(db, id)` to `src/lib/artwork/repo.ts` and call it from `getArtwork` after `showArtwork`.
  It returns the member's photo in the `ArtworkRow` shape (`role: "portrait"`, `origin: "online"`,
  `cache_key` = data-model.md `band_member.photo_cache_key`, sizes and placeholder from
  `band_member.photo_width` / `photo_height` / `photo_placeholder`) only when `photo_cache_key` is set
  (research M5). Add `memberPhotoView(row): ArtworkView | null` using `versionOf(photo_placeholder)`.
- [X] T006 [P] Fix `repairArtworkCache` in `src/lib/artwork/repair.ts` (research M9). Add
  `band_member.photo_cache_key` and `show_artwork.cache_key` to the live key set. Members whose photo file is
  missing get their photo fields set to NULL, and their band's `artist_lookup.members_checked_at` (data-model.md)
  is cleared.
- [X] T007 [P] Add `band_member` to `EXPORTED_TABLES` and `OPTIONAL_TABLES` in `src/lib/backup/format.ts`
  (research M12; `FORMAT_VERSION` stays 1). Check that import's table order puts it after `artist_lookup` (FK).
- [X] T008 [P] Write `tests/unit/members-lineup.test.ts` first (it must fail before T009), with the research
  M7 cases: Wilder in for `1985` and out for `2023-06-10`; Fletcher in for `2022-05` and out for `2023`; Clarke
  only in 1980–1981; a rejoined member (in during both spans, out between them); concert `1995` against a
  span ending `1995-06` (in); no concert date → `kind: "current"`; a split band with no date → `kind: "none"`;
  order founders → earliest begin → name; `bandMembers` years text (`"1982–1995"`, `"1980–1995, 2005–"`,
  missing begin `"?"`).
- [X] T009 Implement `src/lib/members/lineup.ts` (research M7; types from data-model.md "Derived"): date
  ranges at their real precision, `inSpan`, `lineupFor(members, concertDate)`, `bandMembers(members)`,
  `yearsText(spans)`, `sortMembers` (data-model.md `band_member.sort_order` rule), and `ROW_LIMIT = 12` with a
  `limitRow(list)` returning `{ list, more }` (FR-010). Make T008 pass.
- [X] T010 Implement `src/lib/members/store.ts`:
  - `membersFor(db, artistKey): Member[]` reads rows ordered by `sort_order` and parses
    `band_member.roles` / `band_member.spans` (data-model.md), with `photo` from `memberPhotoView`.
  - `saveMembers(db, artistKey, incoming, { replace })` follows the data-model.md upsert rule on
    `(band_member.artist_key, band_member.musicbrainz_id)`: keep `band_member.id` and the photo when
    `band_member.photo_source` is unchanged, delete members that are gone and their cached files
    (`removeCached`), and on `replace: true` delete everything first (FR-005). It runs in one transaction and
    sets `band_member.fetched_at`.
  - `setMemberPhoto(db, id, processed, source)` writes `photo_cache_key = id` (data-model.md
    `band_member.photo_cache_key`).
- [X] T011 [P] Write `tests/unit/members-store.test.ts`:
  - an upsert keeps ids and photos;
  - a removed member's row and files go;
  - `replace` clears everything;
  - `getArtwork(memberId)` returns a portrait row;
  - a member photo's `photo_cache_key` equals its `id` (the publish rule, research M11);
  - `repairArtworkCache` keeps member and show_artwork files and drops a member photo whose file is missing;
  - a backup export → import round trip keeps `band_member` rows (extend `tests/unit/backup.test.ts` if simpler).

**Checkpoint**: members can be stored, ordered, chosen for a date and served as `/art/<id>/sm`.

---

## Phase 3: User Story 1 - See who played in this concert, with faces (Priority: P1) 🎯 MVP

**Goal**: the web concert page shows "In this concert" (or "Members") with round photos, names and instruments.

**Independent Test**: online lookups on, force a fetch for one Depeche Mode concert (Fix details → fetch for
this concert), then open a 1986 and a 2023 concert: the right people with photos. A solo artist's concert
shows no row.

### Tests for User Story 1

- [X] T012 [P] [US1] Write `tests/unit/members-parse.test.ts` against the T001 fixtures:
  - `parseMembers` keeps only `member of band` relations with `direction: "backward"`;
  - it merges a person's spans;
  - it drops `original` from roles and sets `founder`;
  - it returns `{ person: true }` for the solo fixture;
  - `parsePortraits` maps MBID → `{ wikidataId, file }`, where the file is URL-decoded from the `http://…/Special:FilePath/<name>` value (research M3);
  - `commonsThumbUrl(file)` builds `https://commons.wikimedia.org/wiki/Special:FilePath/<encoded>?width=500`.

### Implementation for User Story 1

- [X] T013 [US1] In `src/lib/online/providers.ts`:
  - add `musicbrainzMembers(mbid)`: one `tryJson` call to `artist/<mbid>?inc=artist-rels&fmt=json`, returning `null` on failure (research M1);
  - add `wikidataPortraits(mbids)`: one SPARQL GET to `https://query.wikidata.org/sparql` with `Accept: application/sparql-results+json`, sending only MBIDs (research M2);
  - add the pure `parseMembers`, `parsePortraits` and `commonsThumbUrl` used by T012;
  - add `commons.wikimedia.org`, `upload.wikimedia.org` and `thumb.wikimedia.org` to `ARTWORK_HOSTS`.

  If `getJson` / `tryJson` in `src/lib/online/http.ts` can't send the SPARQL `Accept` header, add an optional
  `accept` parameter there. Make no other change to `http.ts`.
- [X] T014 [US1] Implement `fetchMembers(db, artistKey, mbid, { replace, refreshPhotos })` in
  `src/lib/members/fetch.ts` (research M8, M14):
  1. MusicBrainz members. On failure, return and leave `artist_lookup.members_checked_at` NULL.
  2. For a Person or no members, store none and set `members_checked_at`.
  3. Otherwise run the SPARQL portraits lookup and `saveMembers`.
  4. Download each member's photo that is missing or has a changed source (`getImage(commonsThumbUrl(file))`
     → `processImage(bytes, "portrait", id)` → `setMemberPhoto`), up to 40 per band. A failed photo is
     skipped (initials).
  5. Set data-model.md `artist_lookup.members_checked_at`.
- [X] T015 [US1] Call `fetchMembers` from `fetchBand` in `src/lib/online/fetch.ts` after band info is stored,
  when an MBID is known (`identified?.mbid ?? info.musicbrainzId`). A forced single-concert fetch passes
  `refreshPhotos: true`. Report progress through the existing job label.
- [X] T016 [P] [US1] Before any markup or SCSS, load the `frontend-rules` skill and run
  `npx -y modern-web-guidance@latest search "horizontal scroll row"` and `search "accessible image list"`,
  then `retrieve` the useful guides (CLAUDE.md "Before any UI work"). Note the guide ids in the commit message.
- [X] T017 [US1] Create `src/components/MembersRow/{MembersRow.tsx, MembersRow.module.scss, index.ts}`:
  - props `type MembersRowProps = { title: string; members: MemberView[]; more: number; dimmed?: boolean; showYears?: boolean }`;
  - each member renders as a round photo (`/art/<id>/sm?v=…`, placeholder background) or a tinted initials circle, then the name, then muted roles;
  - "and N more" ends the row;
  - a "Photos: Wikimedia Commons" credit shows when any member has a photo;
  - markup is a `<ul>` list;
  - layout is a wrapping grid on wide screens and a scroll-snap row on narrow ones, with no new dependency;
  - BEM, `@include typo.*` only, tokens only, motion only in `prefers-reduced-motion: no-preference`, query
    overrides via `--_members-*` variables (CLAUDE.md conventions).
- [X] T018 [P] [US1] Add `Band.members.inThisConcert`, `Band.members.members`, `Band.members.current`,
  `Band.members.former`, `Band.members.more` (`and {count} more`), `Band.members.credit` and
  `Band.members.photoAlt` to `messages/en.json`.
- [X] T019 [US1] Load members in `src/app/concerts/[slug]/data.ts`: call `membersFor(db, artistKey)` and pass
  `lineupFor(members, concert.date)` (the effective date at its real precision, not `sort_date`) through
  `limitRow`. Render `MembersRow` as its own section just before "About the band" in
  `src/app/concerts/[slug]/page.tsx`, titled by `kind`. Render nothing for `kind: "none"` or an empty list (FR-012).
- [X] T020 [US1] Render the same section in `src/app/concerts/[slug]/page.publish.tsx` (FR-011). Check that
  `scripts/publish.ts` copies `art/<memberId>/sm` (research M11).

**Checkpoint**: US1 works on its own: concert pages show the dated lineup with faces.

---

## Phase 4: User Story 2 - Members on the TV concert screen (Priority: P1)

**Goal**: the TV concert screen shows the same row, as large round photos, from the Mac and from the NAS copy.

**Independent Test**: install 0.16.0, open the 1986 Depeche Mode concert, move down to the row and across it.
Do the same with the Mac off (NAS copy). Take screenshots of each state.

- [X] T021 [US2] Add `TvMember` / `TvMembers` and `ConcertDetail.members` to `src/lib/tv/present.ts` exactly as
  in `contracts/members.md`. `toDetail` takes a `members` input and maps photos with `artUrl(view, "sm")`.
  Fill it in `loadDetail` in `src/lib/tv/catalog.ts` with `membersFor` → `lineupFor(item.date)` → `limitRow`
  (null for `kind: "none"` or empty).
- [X] T022 [US2] In `buildCatalog` in `src/lib/tvsync/snapshot.ts`, map each `members.list[].photo` through
  `snapshotArt(db, photo, files)`, so the NAS copy gets `art/<id>-<v>-sm.webp` and ships the file
  (contracts/members.md).
- [X] T023 [P] [US2] Extend `tests/unit/tv-present.test.ts`: `toDetail` returns `members` with `art/<id>/sm?v=`
  photos and `more`, and returns `members: null` when there are none.
- [X] T024 [P] [US2] Add `TvMember` / `TvMembers` (`@Serializable`) and `members: TvMembers? = null` on
  `ConcertDetail` in `tv/app/src/main/kotlin/app/concertvault/tv/data/Models.kt`. Add the same field to
  `ConcertNas` and pass it through `detail(c)` in `tv/app/src/main/kotlin/app/concertvault/tv/data/nas/NasSource.kt`,
  resolving NAS photo paths the way that file already resolves `poster` / `backdrop`.
- [X] T025 [P] [US2] Add strings `members_in_this_concert`, `members_title` and `members_more` (`and %1$d more`)
  to `tv/app/src/main/res/values/strings.xml`.
- [X] T026 [US2] Create `tv/app/src/main/kotlin/app/concertvault/tv/ui/MembersRow.kt` (research M10):
  - a title, then a `LazyRow` of 176 dp circles loaded with Coil, using the same image loader and URL
    resolution as `ui/Images.kt`;
  - initials on a tinted circle when there's no photo;
  - the name below, and roles muted with an ellipsis (theme type styles from `ui/theme/Theme.kt`);
  - focusable tiles that scale to 1.08 on focus, like other cards;
  - a non-focusable "and N more" tile at the end.

  Follow the TV design memory: Figtree, small type, airy rows.
- [X] T027 [US2] Place `MembersRow` on `tv/app/src/main/kotlin/app/concertvault/tv/ui/ConcertScreen.kt` below the
  existing sections, shown only when `detail.members?.list` isn't empty, with D-pad focus reaching it from the
  section above and returning to it.
- [X] T028 [US2] Set `versionName = "0.16.0"` and `versionCode = 72` in `tv/app/build.gradle.kts`. Back up first
  per the device memory, build and install on the TV, and take screenshots: the row, a focused member, a
  member with initials, then the Mac off (restart `pnpm dev:lan` first so the NAS copy has the new code). Fix
  what the screenshots show before calling it done.

**Checkpoint**: US2 works with the Mac on and off.

---

## Phase 5: User Story 3 - Current and former members on the band page (Priority: P2)

**Goal**: the band page shows "Members": current first, then former members dimmed, with years.

**Independent Test**: open Depeche Mode's band page: Gahan and Gore first, then Clarke, Fletcher and Wilder
dimmed with "1980–1981", "1980–2022", "1982–1995".

- [X] T029 [US3] In `src/app/artists/[slug]/view.tsx` (and its data loader), add a "Members" section after the
  biography. Use `bandMembers(membersFor(db, artistKey))`: one `MembersRow` for current members (title
  `Band.members.current`, or `Band.members.members` when everyone is current), and one for former members
  with `dimmed` and `showYears` (title `Band.members.former`). Each list goes through `limitRow`. Show nothing
  when the band has no members.
- [X] T030 [US3] Add the `dimmed` and `showYears` variants to `src/components/MembersRow/MembersRow.module.scss`
  and `MembersRow.tsx`: a lower-opacity token through a `--_members-*` variable, and the years line in muted
  text under the roles. Do the same in the published artist page `src/app/artists/[slug]/page.publish.tsx`
  if it renders the view separately.

**Checkpoint**: US3 works on its own on any band with former members.

---

## Phase 6: User Story 4 - Members come with the band info, no extra work (Priority: P2)

**Goal**: one normal online fetch fills members for every matched band. Re-identifying replaces them, and
with lookups off nothing is fetched.

**Independent Test**: on a catalog fetched before this feature, run Settings → Online → fetch once. Matched
bands now have members. A second run makes no member calls.

- [X] T031 [US4] Add the backfill pass to `startOnlineFetch` in `src/lib/online/fetch.ts` (research M8). After
  the existing band pass, run `fetchMembers` for `artist_lookup` rows with `state = 'matched'`, a
  `musicbrainz_id`, and data-model.md `artist_lookup.members_checked_at IS NULL`, one at a time, with the
  job label showing the band.
- [X] T032 [US4] In `fetchBand` (`src/lib/online/fetch.ts`), when `identified` (re-identify) is set, call
  `fetchMembers` with `replace: true` (FR-005). Also clear `artist_lookup.members_checked_at` (data-model.md)
  wherever band info is reset for a refetch (search `looked_up_at = NULL` in `src/lib/online/` and
  `src/actions/`).
- [X] T033 [P] [US4] Write `tests/unit/members-fetch.test.ts` with `fetch` stubbed by fixture responses:
  - lookups off → `fetchMembers` throws `OfflineDisabledError` and makes no calls;
  - the backfill picks only bands with NULL `members_checked_at`, and a second run makes no calls;
  - a failed MusicBrainz call leaves `members_checked_at` NULL;
  - a failed photo download still sets it and keeps the member with no photo;
  - re-identify replaces members;
  - every request URL carries only MBIDs, Wikidata ids or Commons file names (SC-005).

**Checkpoint**: all four stories work; members fill themselves.

---

## Phase 7: Polish & cross-cutting

- [X] T034 [P] Link `specs/017-band-members/contracts/members.md` from the `ConcertDetail` type in
  `specs/002-google-tv-app/contracts/tv-api.md` and from `concerts[]` in
  `specs/003-tv-nas-playback/contracts/nas-snapshot.md`.
- [X] T035 [P] Update the spec 017 entry in `CLAUDE.md` from "planned" to built, with the TV version, and set
  `Status` in `specs/017-band-members/spec.md`.
- [X] T036 Run `pnpm typecheck`, `pnpm lint` (including `lint:styles`) and `pnpm test`, and fix what fails.
- [X] T037 Run `specs/017-band-members/quickstart.md` end to end (fetch, web checks, backup round trip,
  publish to a local folder, TV with screenshots). Record what was checked in a "Checked" section at the end
  of `spec.md`.
- [ ] T038 Commit to `main` with only this feature's files. Stage the two schema files by hunk so the other
  work's uncommitted edits in `db/postgres/schema.sql` and `src/lib/db/schema.ts` stay out (`git add -p`
  isn't available, so write a patch of just these hunks and `git apply --cached` it). Release the APK with
  the `tv-apk-release` skill when the owner asks.

---

## Dependencies & execution order

- **Setup (T001)** → **Foundational (T002–T011)** → stories.
- Inside Foundational: T002 before T005, T006, T007 and T010. T008 before T009. T004 and T005 before T010.
  T011 after T010.
- **US1 (T012–T020)** depends only on Foundational. It's the MVP and the source of the data the other stories show.
- **US2 (T021–T028)** needs Foundational, and US1's fetch (T013–T015) to have data to show. It doesn't need
  US1's web UI.
- **US3 (T029–T030)** needs Foundational, US1's `MembersRow` (T017) and data from T015.
- **US4 (T031–T033)** needs T014–T015. It's independent of the UI stories.
- **Polish** after the stories it touches.

## Parallel opportunities

- Foundational: T003, T004, T006, T007 and T008 together once T002 is in.
- US1: T012, T016 and T018 together. T017 after T016.
- US2: T023, T024 and T025 together. Kotlin work (T024–T027) can run beside the server work (T021–T022)
  against the contract.
- US3 and US4 can run in parallel once US1 is done.

## Parallel example: User Story 2

```text
Task: "T023 [US2] tv-present test for members"
Task: "T024 [US2] Kotlin TvMembers model + NasSource pass-through"
Task: "T025 [US2] TV strings"
```

## Implementation strategy

1. **MVP**: Setup, Foundational, then US1. Check one band on the web, with a forced fetch for one concert.
2. **TV**: US2, then build 0.16.0 and check it on the device with screenshots, Mac on and off.
3. **Depth**: US3 (band page) and US4 (backfill for the whole catalog, re-identify).
4. **Polish**: contracts, docs, the full quickstart, and the commit.

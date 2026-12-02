# Implementation Plan: Friend Picks

**Branch**: `main` | **Date**: 2026-12-02 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/004-friend-picks/spec.md`

## Summary

On the published, password-protected static copy only, friends add concerts to "My picks" (kept in
their browser's `localStorage`), see them on a `/picks` page with sizes, and send name + note + a
readable list through **Netlify Forms** on the same site; Netlify emails the owner. The Mac app
changes only in what it publishes: each concert's total size (FR-008), the picks UI in the
`*.publish.tsx` routes, and a static form skeleton written into `publish/out` so Netlify detects the
form. Nothing is read back into the Mac app.

## Technical Context

**Language/Version**: TypeScript (strict), Next.js 16.4 static export (`CONCERT_VAULT_PUBLISH=1`), React 19.3

**Primary Dependencies**: none new. Netlify Forms (host feature), the existing password edge function
`netlify/edge-functions/auth.ts`

**Storage**: friend side: `localStorage` key `cv-picks-v1` (research F3); owner side: nothing new
(submissions live in Netlify + email)

**Testing**: `node --test` for `src/lib/picks` (pick list rules, message text); manual check on a
Netlify draft deploy (quickstart)

**Target Platform**: modern browsers (Baseline Widely available), phones first

**Project Type**: web app (published static copy of the existing Next.js app)

**Performance Goals**: picking is instant (local only); send under 3 s on a phone

**Constraints**: no new third-party scripts or services (constitution 3.5.0); request body
urlencoded; the published copy keeps passing the privacy scan

**Scale/Scope**: a handful of friends, occasional use; up to ~100 picks per list

## Constitution Check

*GATE: before Phase 0 and after Phase 1.*

| Principle | Check | Result |
|---|---|---|
| I. Private by Default | Picks stay in the friend's browser; the send goes only to the site's own host (friend-picks exception, v3.5.0) with name, note, concert ids/titles/sizes; the privacy scan still runs on `publish/out` including the form skeleton; nothing read back into the Mac app. | ✅ |
| II. Offline-First | The Mac app is unchanged at runtime; only the published copy talks to its host. | ✅ |
| III. Simplicity / YAGNI | No backend, no new dependency, no Mac-side request handling (owner reads email). | ✅ |
| IV. Media Never Modified | Nothing touches media; only the publish output changes. | ✅ |
| V. Finding Is the Core | Picks build on existing posters/concert pages; browsing unchanged. | ✅ |
| Tech: hosted copy | Static only; the one allowed request is the form POST to its own host (Technology Constraints, v3.5.0). | ✅ |

Post-design re-check (after Phase 1): unchanged, ✅. Netlify's own spam filter (Akismet) runs inside
the host's form handling; it is part of "the site host's own form handling" and adds no script or
request from the page (research F5).

## Project Structure

### Documentation (this feature)

```text
specs/004-friend-picks/
├── spec.md
├── plan.md              # this file
├── research.md          # F1–F6
├── data-model.md        # Pick, pick list storage, submission fields
├── quickstart.md        # draft-deploy validation
└── contracts/
    └── picks-form.md    # the Netlify form: fields, encoding, skeleton, email
```

### Source Code (repository root)

```text
src/lib/picks/
├── picks.ts             # pure: parse/serialize stored list, add/remove, limits, totals
└── message.ts           # pure: readable list text + form fields for a submission
src/components/
├── PicksProvider/       # client store: localStorage + useSyncExternalStore, storage event sync
├── PickButton/          # "Add to my picks" / "Picked" (poster overlay + concert page)
├── PicksCount/          # top-bar link with count (published layout only)
└── PicksForm/           # /picks page body: list, totals, name/note, Send, thank-you
src/app/picks/page.publish.tsx        # /picks route (published build only)
src/app/layout.publish.tsx            # + PicksCount in TopBar actions
src/components/PublishedCatalog/      # + PickButton on posters (publish only)
src/app/concerts/[slug]/page.publish.tsx  # + PickButton, real totalBytes
src/lib/publish/catalog.ts            # PublishedItem gains totalBytes (FR-008)
scripts/publish.ts                    # writes out/__forms.html (static skeleton)
messages/en.json                      # Picks.* copy
tests/unit/picks.test.ts
```

**Structure Decision**: everything lives in the existing app; picks UI is only wired into
`*.publish.tsx` routes and the published layout, so the owner's Mac UI never shows it (FR-007).

## Complexity Tracking

None.

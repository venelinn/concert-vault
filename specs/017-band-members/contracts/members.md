# Contract: members on the TV (spec 017)

Additions to `specs/002-google-tv-app/contracts/tv-api.md` (GET /concerts/:id and every other place that
returns a `ConcertDetail`) and to `specs/003-tv-nas-playback/contracts/nas-snapshot.md` (`concerts[]` in
`catalog-<hash>.json`). Both are additive, so no version bump is needed: older TVs ignore the field
(`ignoreUnknownKeys`), and new TVs treat a missing field as `null`.

## Types

```ts
type TvMember = {
  id: string            // band_member id: stable across refreshes (upsert by MBID); new only when the band is re-identified
  name: string          // "Dave Gahan"
  roles: string[]       // ["lead vocals"]; may be empty
  photo: string | null  // 480 px portrait. Mac API: "art/<id>/lg?v=<version>" · NAS: "art/<id>-<version>-lg.webp" · null = initials
  initials: string      // "DG": shown on a tinted circle when there's no photo
  tone: number          // 1–6: the circle's tint (same hues as the web's tone-tint)
}

type TvMembers = {
  kind: "lineup" | "current"  // title: "In this concert" | "Members"
  list: TvMember[]            // at most 12, in display order
  more: number                // members not in `list` ("and N more"); 0 when none
}

type ConcertDetail = /* existing fields */ & {
  members: TvMembers | null   // null: solo artist, no artist, nothing known, or no current members on an undated concert
}
```

## Rules

- `list` is exactly what the web concert page shows (same `lineupFor`, same order, same limit).
- Photos use the large (`lg`, 480 px) portrait: the TV's circles are about 120 dp, which is about 240–360 px at
  TV densities (analysis H1). The NAS snapshot ships that file for each member photo it references.
- `GET /art/:id/:size` serves member photos like other artwork (immutable, `image/webp`).
- No owner data in this field: it's public band facts.

## TV behaviour

- `members == null` or an empty `list`: no row and no heading.
- Otherwise a row titled from `kind`, below the screen-high concert page. Moving down to it scrolls the page
  up. Each tile can take focus (it grows to 1.08 with the system's animation settings), and focusing does
  nothing beyond the highlight (spec assumption). A `more` tile isn't focusable. A small
  "Photos: Wikimedia Commons" credit follows a row with photos.

# Spec 009: Backdrop quality

*Written 2026-12-10, with the work.* Status: built, checked on the owner's library (423 concerts).

## What the owner asked for

Show backdrop image quality in Stats, with a way to fix the bad ones ("some of them are very bad").

## Grades (`src/lib/artwork/backdrop-grade.ts`, pure)

- **FR-001** Every concert's backdrop, resolved as the web resolves it (`chooseArtwork`), gets one grade:
  - **Good**: a real backdrop at least 1900 × 1000 (after letterbox bars are cut) with none of the
    issues below.
  - **Soft**: 1280–1900 px wide ("medium"), a video frame ("frame"), or blurry ("blurry").
  - **Poor**: a poster standing in ("poster"), a square cover on a blurred copy ("fill"), under
    1280 × 500 ("small"), nearly black ("dark"), or black bars left and right ("bars").
  - **None**: no image at all (the generated poster).
- **FR-002** Sharpness, brightness and side bars are measured from the cached `sm` image (480 px
  greyscale; Laplacian variance inside the bars, mean luma, `findBars`) and stored in
  `artwork.backdrop_check` with the image version (`versionOf(placeholder)`). A re-made image is
  measured again. Unmeasured images are graded by size and kind only.
- **FR-003** Thresholds, calibrated on the owner's 888 backdrops: dark below a mean luma of 6 (title
  cards measure 0–1, dark real photos 9+); blurry below 50 (clean studio portraits measure 60–130, so
  blurry alone only makes a backdrop soft).
- **FR-004** "Keep this one" sets `artwork.kept_backdrop`: the image counts as good everywhere it's
  used and leaves the queue. It is exported in backups like the other artwork columns.
- **FR-005** The screensaver count stays `isAmbientBackdrop` (spec 008), unchanged; kept images don't
  count toward it.

## Stats (`/settings/stats`)

- **FR-006** "Backdrop quality" card in the collection grid: Good / Soft / Poor (poor includes none)
  segmented bar, how many are good enough for the TV screensaver, how many you kept, and (editing
  builds) "Fix N backdrops". Not part of the "Fully detailed" headline (spec 006 FR-012).
- **FR-007** Editing builds measure unmeasured images in use when Stats or the queue opens (about
  2.4 s for 423 the first time, then only new or re-made images). Read-only builds never write.

## Fix queue (`/settings/stats/backdrops`, editing builds only)

- **FR-008** One section per band (most concerts to fix first), one card per image in use (or none):
  the image with its grade and size, who owns it (band image behind N concerts, or the concert's
  own), the reasons, its concert(s), "Fix artwork" (Fix details & artwork, opened on Artwork) and
  "Keep this one".
- **FR-009** "Band images" per band (the band page's modal): your own band backdrop shows behind
  every concert of the band without a backdrop of its own.
- **FR-010** When the band has a good backdrop of its own, "Use the band backdrop for N concerts" sets
  it as those concerts' backdrop pick (`concert.backdrop_artwork_id`). The band page's own backdrop
  pick still only affects the band page (FR-071 unchanged).
- **FR-011** Both pickers (Fix details → Artwork, Band images) show grade and size on each backdrop,
  best first.

## Not done

- "Look online for all": most bands already have their fanart.tv backgrounds downloaded (checked
  once per band), so a bulk lookup would mostly find nothing new. The per-concert online search in
  Fix details → Artwork and "Use the band backdrop" cover it.

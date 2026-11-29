# Contract: Screens and Visual Design (FR-037–FR-043, research R13)

This is the visual contract that every screen follows. The implementation follows the owner's `frontend-rules` skill (from boats-web) and Google's `modern-web-guidance` skill, as described in research R13. Where they disagree, `frontend-rules` wins. The reference is the browse and detail
screens of Cinaura (cinaura.tv/features/library) and Netflix: a black canvas, artwork first, and
very little chrome. The tokens, motion and accessibility rules are in research R13.

## Shared components

| Component | Contract |
|-----------|----------|
| **TopBar** | Fixed, transparent over the hero, becoming `#0b0b0d` at 90% opacity with a backdrop blur after 40 px of scrolling. Left: the logo wordmark "Concert Vault". Center: pill navigation (Home, Catalog, Duplicates with a count badge, Sources), where the active pill has a filled `#ffffff1a` background. Right: a search icon (it expands to an input and submits to `/catalog?q=`), a sync button that spins while a sync runs, and Settings. |
| **Poster** | 2:3. A `dominant_color` background, then the blurred placeholder, then the image fading in over 200 ms. A generated poster (R11) is used when there's no artwork. It shows status badges in the top-right corner: "Missing" (amber), "Offline" (grey), and a duplicate-count badge. Never shows a broken-image icon (SC-011). |
| **HoverCard** | Progressive enhancement (research R13): a `popover="hint"` with `role="tooltip"`, triggered by `interestfor` on the poster link (a small script stands in where interest invokers are missing), and positioned with CSS anchor positioning. The whole feature is skipped where anchor positioning is unsupported. It appears after about 500 ms of hover or focus. It is a 16:9 card, 1.5× the poster's width, anchored over the poster and flipping to stay inside the viewport, scaled from 0.9 to 1 using transform and opacity only, with `@starting-style`. It is never focused, and it only repeats information from the detail page. It shows the backdrop, the artist (with the article dimmed), `date · venue, city`, and chips for format, media type and duration (`2h 05m`). It contains no interactive content: the poster link itself opens the details. Pressing Escape or moving away closes it. Other shelf items don't move (FR-039). |
| **Shelf** | A title (20 px, 600 weight) and "See all ›" (a `/catalog` URL from url-state.md). A horizontal scroll-snap row of Posters with a 12 px gap. A named `region` (`aria-roledescription="carousel"`) whose items are `role="group"` with "N of M" labels. Previous and next `Button`s (chevron icons with accessible names and at least 24 px targets) sit at the edges over a fade. They are disabled at the ends, and focus moves to the opposite button when one becomes disabled. The track uses `scroll-snap-type: x mandatory`, `overscroll-behavior-x: contain` and a hidden scrollbar. Native Tab and scrolling are kept, with no custom arrow keys. At most 30 items. |
| **Chip** | A pill with a `#ffffff14` background, 13 px text, and an optional icon. |
| **Hero** | 70vh, with a full-bleed backdrop, two gradients from the `--background` token (to the right over 60%, and upward over 40%), the artist logo or a 56 px title, chips, the first 2 lines of notes if any, and a "View details" button. |
| **EmptyState** | Matches `html-rules.mdc` → Empty States: `icon` (the page's nav icon), `title`, `description`, an optional `action` (`secondary` variant, shown only when the collection is truly empty), and `bordered`. |
| **Modal** | A native `<dialog>` opened with `showModal()`, labelled with `aria-labelledby`, and never given `role="dialog"`. Pickers use `closedby="any"`; forms with unsaved input use `closedby="none"` with a `cancel` guard. Entry and exit are animated with `@starting-style` and `allow-discrete` (instant where unsupported). Background scroll is contained with `overscroll-behavior`, never `overflow: hidden` on `body`. |
| **FilterSheet** | A drawer-only `<dialog>` that slides in from the inline end (guide `navigation-drawer`). |

## Screens

| Screen | Layout |
|--------|--------|
| **Home `/`** | Hero (the featured concert of the day, chosen from concerts with real artwork, seeded by the date; FR-038), then the Shelves in this order: Recently added, Needs details, Video concerts, Audio concerts, decades (newest first), then the top 5 artists. A shelf is hidden when it's empty. While the first sync runs, the shelves show skeleton posters. |
| **Catalog `/catalog`** | A sticky toolbar with the search field, sort, a filter button (it opens a side sheet with every FR-016 filter and the result count), a grid/list toggle and "Clear all". Grid: auto-fill Posters with `minmax(160px,1fr)` and the HoverCard. List: rows with a 48 px poster thumbnail, artist, date, venue, city, format, source, duration and badges. Pagination at the bottom. |
| **Concert `/concerts/[id]`** | A full-bleed backdrop (FR-041), with the logo or title, chips (date, venue, city, format, media type, duration, size, source and its online state) and, below, sections for Notes (the editor), Details (correction fields), Artwork (every image available as small cards, with "Use as poster" and "Use as backdrop", plus "Reject artist match" for online images), Files, and "Also in your collection" (duplicates, as a Shelf). In the top right, a "⋯" menu, as in Kodi's info screen, with: Refresh from files, Identify artist…, Choose artwork…, Rename artist everywhere…, and Reset to scanned details (FR-044–FR-049). |
| **Identify artist (modal)** | A search field prefilled with the artist name (or the last query). Results are a list of up to 10 rows, each with a 56 px square image (a skeleton until it loads), the name in bold, the disambiguation in muted text, the country flag and code, and the years active. The current match is marked "Current". The footer has "None of these" and "Cancel". Picking a row shows a spinner on that row, then closes the modal, and the new artwork fades in across the page. |
| **Choose artwork (modal)** | Tabs for Poster, Backdrop and (for the artist) Logo. A grid of every available image, labelled by origin (Folder, Embedded, Video frame, Online, Yours), with the current one ticked, plus an "Add your own" tile: a drop zone or file picker, or "Paste image address". Owner-supplied images have a remove button. |
| **Duplicates `/duplicates`** | One card per group: the artist and date as the header, and the copies side by side as Posters with source, format and size, a "Preferred" radio, and "Not duplicates". |
| **Sources `/sources`** | A card per source (name, path, an online dot, concert count, last sync, actions), "Add source" (the folder picker in a modal), "Sync all", and the sync panel with progress per source. |
| **Settings `/settings`** | An online artwork toggle with an explanation of exactly what is sent; "Fetch artist images" with progress; the default view; the frame-extraction status; and Backup (export JSON, export for Supabase/Postgres with a warning that it contains local paths and notes, import). |

## Quality bar

- There is no layout shift while images load (FR-043): every image box has fixed dimensions.
- The first shelves render on the server with no client-side waterfall. Below-the-fold posters use
  `loading="lazy"`, and the hero image uses `fetchpriority="high"`.
- The keyboard alone can reach every action. `:focus-visible` shows a 2 px ring in the `--primary`
  token with a 2 px offset (FR-042).
- Only the hero image gets `fetchpriority="high"`. Posters beyond the first visible screen of a
  shelf get `loading="lazy"` and `fetchpriority="low"` (guide `optimize-image-priority`).
- Poster → detail uses a same-document view transition where it is supported. Focus then moves to
  the detail page's `h1` (guide `same-document-transitions`).
- All visible text comes from `messages/en.json` through `next-intl`. Colors only come from
  tokens (`frontend-rules`).
- All motion is declared inside `@media (prefers-reduced-motion: no-preference)`, so a reduced-motion
  setting gets no scale, slide, fade or view-transition animation (FR-042). `!important` is never used.

# Spec 010: Chapters review (flag wrong chapters on the TV)

Status: built (TV 0.5.16–0.5.17, web). Written with the work.

## Why

Some concerts have wrong chapters: a song mark is off, or names are swapped. The owner notices this
while watching on the TV, but chapters are fixed on the Mac (spec 006). There was no way to remember
which concert needed fixing.

## User story

While a concert plays on the TV, the owner presses **Flag** in the player controls. The TV confirms it
("Chapters flagged · fix them in Concertio on the Mac"). Later, on the Mac, a red count on **Settings**
(top bar) and on **Settings → Chapters** shows how many concerts wait. Settings → Chapters lists them,
newest first, with the song and time the owner was at, the TV, and when. **Fix chapters** opens the
Concert Chapters app for that video. Saving the chapters takes the concert off the list. A dismiss
button (✕) removes it by hand.

## Requirements

- **FR-001** The TV player has a Flag control for video concerts, beside Setlist and Info. Pressing it
  flags the concert and records the position in the current file and the current song. Pressing it
  again unflags. When flagged, the control keeps a faint fill.
- **FR-002** A short confirmation shows top right for 4 s: flagged, unflagged, or "couldn't reach the
  Mac" (the flag is then undone on screen).
- **FR-003** The TV concert page shows a "Chapters flagged" chip while the concert is flagged.
- **FR-004** It works with the Mac on (paired: `PUT`/`DELETE /review/:id`) and with the Mac off
  (NAS: a `review` change in the TV's viewing file, merged on the Mac's next publish). Newest wins,
  as for My list.
- **FR-005** The Mac keeps one flag per concert (`chapter_review`): `flagged_at`, the position, the song,
  and the TV's name. A newer flag replaces the spot.
- **FR-006** Saving chapters (Done: save chapters), reading chapters the app wrote into the video, or
  adopting a converted MKV with chapters clears the flag. So does the dismiss button. Clearing records
  `viewing_removal.review_removed_at`, so an older flag from a TV can't bring it back.
- **FR-007** Web: a red count on the top bar's Settings pill and on the Chapters item of the Settings
  menu (on the icon's corner, so it shows when the menu is collapsed to icons). Both have the count in
  their accessible name. Settings → Chapters shows a "Flagged on TV" group above the app status when
  there is at least one flag.
- **FR-008** Flags are owner viewing data (constitution 3.1.0): they change in production too, are
  exported in backups (optional table, so older backups still import), and are wiped from the
  published copy.

## Data

`chapter_review` (concert_id PK → concert ON DELETE CASCADE, flagged_at, position_seconds?, song?,
device?) and `viewing_removal.review_removed_at`. Code: `src/lib/db/chapter-review.ts`.

## Contracts

See `contracts/chapter-review.md`.

## Update 2026-12-24 (TV 0.15): reasons and Settings → Flagged on TV

- **FR-009** Flag opens "What's wrong?" in the player (a panel like Audio): Wrong chapters, Won't play,
  Sound problem, Picture problem, Subtitles problem, Wrong info or artwork, each with a line saying what it
  covers. OK flags a reason (ticked) or takes it off; several can be flagged. The confirmation names it
  ("Sound problem flagged · see it in Concertio on the Mac").
- **FR-010** Each flag carries what the player saw (`detail`): container and codec, picture size and
  decoder, sound and how it plays (passed through / decoded), where playback is, dropped frames, the last
  error. So a "won't play" can be looked into from the Mac.
- **FR-011** One row per concert keeps the set of reasons (`chapter_review.reasons`, JSON; null = chapters).
  Saving chapters takes only the `chapters` reason off (`clearReason`); Dismiss takes the whole flag off.
- **FR-012** The list moved to its own page, **Settings → Flagged on TV** (`/settings/flagged`), with the red
  count on its menu item; the top bar's Settings pill opens it while anything is flagged. Each row shows the
  reasons as chips, where the owner was, the TV, when, and "TV saw: …". Fix chapters shows only for a
  chapters flag. Settings → Chapters no longer lists flags.
- **FR-013** The TV concert page chip reads "Flagged: Sound problem, Wrong chapters".

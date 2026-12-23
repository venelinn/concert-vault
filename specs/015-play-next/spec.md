# Spec 015: Play next on the TV

Status: built (2026-12-23), TV 0.14.3. Spec written with the work.

## Why

A concert ended and the player went back to its page. The owner wants the next concert to start by
itself, with a short preview first, and before the credits when the video has a credits chapter.

## Decisions (owner, 2026-12-23)

- **What plays next:** the same artist's next concert by date (one not watched yet; the same date or
  year counts as later; after the latest it wraps round to the earliest). When the artist has none:
  a concert in Continue watching, then one in My list, then any unwatched one. "Various Artists" is
  not an artist.
- **Preview:** a card at the bottom right (backdrop, logo, title, "Starts in 15 s", a bar that
  empties) while the video plays on behind it. OK plays it now, Back cancels.
- **Setting:** Settings → Playback → Player → Play next, on by default.

## Rules

- The card shows at the start of a closing-credits chapter in the last quarter of the concert
  ("Credits", "End credits", "22. Credits", "Générique", "Abspann", "Надписи"…), else 15 s before the end.
- The countdown runs only while playing (pause stops it). Seeking back before that point hides the card;
  it shows again when playback gets there. After Cancel, the end goes back to the page, as before.
- Starting the next one over the credits counts the concert as played to its end (watched, and a
  finished viewing in the history).
- Playlists, a show's episodes and a single song keep their own next; a test or an extra has none.

## How (TV only)

- `player/PlayNext.kt`: `cueAt` (credits or end − 15 s), `pick`, `UpNext`; `player/UpNextCard.kt`.
- `PlayerScreen`: `upNext` / `onPlayNext`; the clock shows the card and counts down; `goNext()` sends the
  last report as the end (`finishedEarly`) and `SessionTracker.reachEnd`.
- `App.kt` `pickUpNext`: the catalog index, summaries for the artist's concerts and a sample (watched,
  available), and Home's shelves for Continue watching and My list. The next one replaces the player.

## Checked (TV, 0.14.x)

Adele, Live in New York City → card 15 s before the end with "At The BBC [2015]", which started when the
count ran out. Cheek to Cheek Live → card at the Credits chapter (1:12:22 of 1:14:38); the count ran out,
the next one started and the concert showed Watched; Back on the card cancelled it and playback went on.

# Spec 014: Subtitles on the TV

Status: built (2026-12-23), TV 0.13.0. Spec written with the work.

## Why

Documentaries and films often carry subtitles inside the video file (interviews, foreign parts, lyrics).
The TV player switched all subtitle tracks off (Media3 1.9.0 crash, spec 003 phase0-results.md), so
they could not be seen. Model: Cinaura's subtitles (cinaura.tv/features/subtitles), without the online
part (no download, no search).

## Decisions (owner, 2026-12-23)

- Only subtitles **inside the video file** (MKV/MP4 tracks). Separate `.srt` files beside a video are
  left for later (one documentary has one today).
- The **Subtitles button** shows in the player wherever the playing file has subtitles, concerts too.
  **On by default** turns them on by itself only for documentaries and films (`film`, spec 013).
- No timing offset.

## What the owner sees

- Player: a Subtitles button in the right-hand group (after Audio), marked while subtitles show. It
  opens a panel on the right: **Off**, then every track ("English", "English · SDH", "English · forced
  for foreign parts", "Bulgarian"…), the one on screen ticked. A Blu-ray's 30 languages scroll.
- The choice is kept **per video** on this TV (a track, or Off) and used the next time it plays.
- While the player's controls show, text subtitles move up above the progress bar.
- Settings → Playback → **Subtitles**: On by default for documentaries; Language (Bulgarian, Dutch,
  English, French, German, Italian, Portuguese, Russian, Spanish; default English); Style (White with
  outline, White on a dark box, Yellow with outline, White with shadow); Text size (Small, Medium,
  Large, Extra large); Position (Low: in a widescreen film's black bar, Standard, Higher); Bold; and a
  preview drawn by the player's own subtitle view. Defaults: off by default, English, White with
  outline, Medium, Standard, not bold. The text is Figtree, like the app.
- Style, size and bold apply to text subtitles (SRT/ASS/WebVTT). Blu-ray (PGS) and DVD (VobSub)
  subtitles are pictures and keep their own look; Settings says so.

## Rules

- When a video opens: a track chosen before for it wins; else, for a documentary/film with On by
  default, the preferred language: full subtitles first, then SDH, "forced" last; a single track that
  doesn't say its language counts as the film's own. Otherwise none.
- The file's own default/forced flags never switch subtitles on.

## How (TV only)

- `player/Subtitles.kt`: settings, `SubtitleChoice` (want, pick, labels, signature), `applyLook`.
- `PreferringTrackSelector.selectTextTrack` picks the track when playback starts.
- Media3 1.9.0 crashes when a text track that was not selected is selected later in the same playback
  (fixed in 1.11, which the FFmpeg audio decoder doesn't support yet). So: text tracks stay disabled
  unless subtitles are wanted when the video opens; picking a different track **reloads** the playlist
  at the same position (`reload()` in `PlayerScreen.kt`); Off only hides the subtitle view, so turning
  the same track back on is instant. The song playlist and song-version players keep text disabled.
- `ConcertDetail.film` (Mac TV API `toDetail`, NAS snapshot `film`) tells a documentary apart.
- Settings are stored in the TV's DataStore (`subtitles_*`, `subtitle_choices`, newest 500 videos).

## Checked (emulator, 0.13.0)

This Is It (31 PGS tracks): panel lists all, English shows, switching to another language reloads
without a crash. Thriller 40 (SRT): English in the chosen style, remembered on the next play, lifted
above the controls. A heavy Blu-ray remux overloads the emulator's video (frames stall); not seen on a
device yet.

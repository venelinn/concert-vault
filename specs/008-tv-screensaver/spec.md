# Spec 008: TV screensaver

*Written 2026-12-10, with the work.* Status: built, tried on the Google TV emulator.

## What the owner asked for

When the TV app sits idle, show something like Google TV's ambient mode or Netflix's idle screen that
suggests a concert to watch. Only concerts with good-quality backdrops. Optionally only those with
better sound (5.1, DTS). A way to start it straight away.

## Behaviour

- **FR-001** After N minutes without a key press (Settings → Screensaver: 1, 5 (default), 10, Never) on
  Home, a concert page, Concerts, My list, Search, a song's versions or Settings, the app shows the
  screensaver. Also over a concert the viewer paused (FR-010); never over playing video, pairing,
  file-server or sync screens.
- **FR-002** "Start screensaver now" in Settings → Screensaver starts it at once; the row says how many
  concerts it has.
- **FR-003** One concert at a time, 20 s each: its backdrop full screen with a slow zoom and pan, a
  crossfade to the next, the artist logo (or name), show, date and place, a picture badge (4K, HD or
  SD: the cards' tier, Full HD counts as HD; from `quality` in `GET /index`), then the best sound badge
  (5.1, 7.1, Atmos · DTS:X, Lossless, Hi-Res, DTS, Dolby TrueHD, Dolby Digital (Plus)), and the time
  (bottom right).
- **FR-004** Order: shuffled; concerts not watched yet come up earlier more often.
- **FR-005** Left and right step to the previous or next concert (the one stepped to gets its full
  time on screen), OK opens the concert shown, Play plays it, Volume keys work as usual, any other key
  (Back too) just leaves; the key that leaves never reaches the screen under it.
- **FR-006** Only backdrops that are a real picture (not a video frame, not the poster standing in),
  Full HD or larger after black bars are cropped, and filling 16:9 (not a cover on a blurred copy).
  Decided on the Mac (`isAmbientBackdrop`), sent in `GET /index` and the NAS snapshot.
- **FR-007** "Better sound only": concerts tagged 5.1, 7.1 or immersive, or whose first file is DTS or
  TrueHD. If none qualify, all are shown.
- **FR-008** The screen stays on while it shows, for two hours at most; then the TV may sleep.
- **FR-009** Settings → Screensaver → Options: "Show clock" (default on) hides the time; "Show shade"
  (default on) is a fade along the bottom 40% of the screen, 75% dark at the edge, so the text
  and clock stay readable. Off shows the backdrop untouched.
- **FR-010** Over a paused concert the hint says which concert is paused and where ("Vasco Rossi paused
  at 1:02:13 · Any key to go back · Play to resume"); left and right still browse. Any other key
  closes it and shows the player at the paused spot with its controls and Play focused; Play (or
  Play/Pause) on the remote closes it and plays on. A NAS test playback never gets it.

## Notes

- Works with the Mac paired and from the NAS copy (needs a publish from the Mac for `ambient`).
- 2026-12-10 data: 223 of 420 concerts qualify, 111 with better sound.

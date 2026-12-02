# Phase 0 results: WebDAV on the DS118

Run 2026-12-01 from the Mac (wired) against `http://10.0.1.12:5005` as `concertvault-tv`
(script: quickstart §2). Test file: the largest remux on `disk`, 22.45 GB MKV (AVC, DTS-HD MA 5.1).

| Check | Result | Verdict |
|---|---|---|
| Login methods offered | `Basic` only | OK: OkHttp/Media3 send Basic headers (research N1) |
| Login + PROPFIND `disk/` | 207 | OK |
| Wrong password | 401 | OK |
| Range at start / 11 GB / last 1 KB | 206, 1024 B each | OK: seeking works across > 4 GB offsets |
| Seek latency (5 random 1 MB ranges) | first byte 18–28 ms | OK (target: seek ≤ 3 s) |
| Throughput (200 MB) | 110 MB/s | OK: ~18× a Blu-ray remux's ~6 MB/s (Mac wired; TV over its own link TBD) |
| PUT / MOVE (overwrite) / GET / DELETE in `ConcertVaultTV` | 201 / 201 / content back / 204 | OK: viewing file write scheme works (contract) |
| PUT to `disk/` | **500**, no file created (checked over SMB) | OK as a refusal, but DSM answers 500, not 403: the TV must treat any non-2xx on write as "no write access" |

## Lessons

- **Lockouts**: repeated failed logins (an early script bug sent empty passwords) made DSM refuse even
  the correct password until the account was unblocked under Control Panel → Security (Account
  Protection / Auto Block). The TV app MUST NOT retry failed logins in a loop: after a 401 it stops
  and shows "wrong user or password" in Connection settings (N8). Quickstart notes how to unblock.
- Commands run from Claude Code with `!` can't read typed input; password checks run in Terminal.app.

## On the TV (2026-12-01)

- [x] The 22 GB remux plays on the Chromecast straight from the NAS (Settings → NAS playback test,
  Basic auth): owner confirmed it plays, with the Mac not involved.
- First attempt crashed in Media3 1.9.0 (`SampleQueue.commitSample` NPE): the remux has ~20 PGS
  subtitle tracks, and 1.9.0 resets an unselected track's queue (clearing its format), then crashes if
  the track is selected again. Fixed upstream in 1.11 (`ControlledTrackOutput` no longer resets), but
  the FFmpeg decoder exists only for 1.9.0. Workaround: the player disables text tracks
  (`PlayerFactory.kt`); it has no subtitle view anyway. Affects the Mac route (spec 002) too.
- [ ] M2TS Blu-ray folder (PCM/TrueHD) from the NAS, when one is there.

## Phase 0b: SMB instead of WebDAV (2026-12-01)

The owner wants the TV app to work on its own like a network player (connect shared folders, play),
including the Mac's shared 8TB drive, so SMB replaces WebDAV (research N1, owner decision).

- Library: smbj 0.15.0 (SMB2/3, maintained; jcifs-ng last released 2023). No ready Media3 SMB data
  source was found, so `tv/…/data/smb/SmbDataSource.kt` reads with a 1 MB read-ahead and seeks by offset.
- [x] The 22 GB remux plays on the Chromecast straight from `smb://10.0.1.12/disk/…`, twice in a row.
- Bugs found and fixed on the way: `smb://` URLs were resolved against the Mac's API base ("Malformed
  URL"); a kept session went stale between plays ("Broken pipe": now reconnects once, never re-tries a
  refused login); sessions are keyed per server and user.
- DSM: the TV user needs **SMB: Allow** (it was denied for WebDAV-only); `STATUS_ACCESS_DENIED` at
  login means that, or a wrong password.
- APK grows to ~18 MB (smbj + Bouncy Castle, kept whole for R8).
- [ ] Sound check (DTS-HD MA) via Stats while playing over SMB.
- [ ] A file from the Mac's shared 8TB drive (macOS File Sharing, sharing-only user).

## Phase 10: Google TV "Continue watching" (2026-12-01, T046)

- [x] Result: **no.** The test entry was written to the TV provider without error, but the Google TV
  launcher (`com.google.android.apps.tv.launcherx`, Chromecast with Google TV, Android 14) never shows
  it and logs `SetWatchNextVerification: Watch next verification data is empty`. Google TV shows Watch
  Next entries only from apps it has verified; this app is installed directly (no installer package).
- Per T046, Phase 10 stops here: T047/T048 dropped, the test action, `WatchNext.kt`, `tvprovider` and the
  `concertvault://` deep link were removed. The app's own Home "Continue watching" rail is unaffected.

# Quickstart: validating spec 002

## Prerequisites

- Android Studio (stable) installed and opened once (SDK + bundled JDK). `adb` on PATH.
- Google TV device in Developer mode with **Network debugging** on; note its IP (Settings → Network).
- Mac and TV on the same network. Recommended: a DHCP reservation for the Mac so its address is stable.
- The receiver connected to the TV device over HDMI.
- Optional, once: your own signing key (otherwise release builds use the debug key). Keep it out of
  the repo (FR-022):
  `keytool -genkeypair -v -keystore ~/.android/concert-vault.jks -alias concert-vault -keyalg RSA -keysize 4096 -validity 36500`,
  then add `signing.storeFile`, `signing.storePassword`, `signing.keyAlias`, `signing.keyPassword` to
  `tv/local.properties` (git-ignored). Changing the key later means uninstalling the app once.
- Gradle needs a JDK: use Android Studio's,
  `export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`.

## Updating the TV app

1. Raise the version (FR-014a) in `tv/app/build.gradle.kts`: a small update bumps the last digit
   (`0.4.0` → `0.4.1`, `versionCode` + 1); a new feature bumps the middle one (`0.5.0`).
2. `bash scripts/tv-release.sh`: builds `tv/build/release/concert-vault-tv-<version>.apk` and refuses
   a debug-signed APK (the TV only accepts updates signed with the same release key).
3. Connect: the TV's wireless-debugging port changes; find it with `adb mdns services`
   (`_adb-tls-connect`), then `adb connect <ip>:<port>`. If it's refused, the Mac isn't paired anymore:
   on the TV, Settings → System → Developer options → Wireless debugging → **Pair device with pairing
   code**, then `adb pair <ip>:<pairing-port> <code>` (`_adb-tls-pairing` in `adb mdns services`) and
   connect again.
4. Before installing, record the installed version
   (`adb shell dumpsys package app.concertvault.tv | grep -E "versionName|versionCode|signatures"`) in
   a dated folder under `~/Documents/chromecast-backup/` with a README on how to undo.
5. `adb -s <ip>:<port> install -r tv/build/release/concert-vault-tv-<version>.apk`: an in-place update
   that keeps settings, file servers, logins and My list. Never uninstall to update (that wipes them).
6. Open the app on the TV and check the changed screens (screenshots: `adb exec-out screencap -p`).

## Phase 0 — playback test (SC-002)

1. On the Mac: `pnpm dev:tv`, then Settings → TV: turn on access and show a pairing code (the dev token is gone since US1-B). Allow incoming connections
   if macOS asks.
2. From another machine (or `curl` with the Mac's LAN IP — not `localhost`):
   - `GET /` → `404` (web UI is not on the LAN).
   - `GET /api/tv/v1/info` → `{ "app": "concert-vault", "api": 1 }`.
   - `GET /api/tv/v1/dev/samples` without the token → `401`.
   - `curl -r 0-1023 -H "Authorization: Bearer …" …/media/<id> -o /dev/null -w "%{http_code}"` → `206`.
3. Build and install the TV app: `adb connect <tv-ip>:5555`, then `pnpm tv:install`.
4. On the TV, pair (address + code from Settings → TV), then **Settings → Playback test** on the TV;
   play every sample with **Stats** on in the player. For each, record in
   `specs/002-google-tv-app/phase0-results.md`: starts (Y/N, seconds), picture OK, sound OK, what the
   receiver's display says (e.g. "DTS", "PCM 5.1", "Dolby Digital"), seek OK.
5. Repeat the DTS and TrueHD samples with the TV setting **Audio output: Always decode on TV**.

**Pass**: every combination except possibly M2TS / Blu-ray PCM plays with correct sound (research T7).
**If DTS/TrueHD fail in both audio modes**: stop and revisit research T5/T6 before building UI.

## Watch list (User Story 2)

1. `pnpm build && pnpm start` (production mode).
2. Add three concerts to My list (concert page and a poster). Home shows "My list" newest first.
3. `/catalog?list=1` shows exactly those; combine with `q=` and `sort=` — URL round-trips.
4. Remove one; restart the app; the other two remain.
5. Settings → Backup: export, import into an empty data directory → My list restored.
6. `pnpm publish:site`; search the output for a My list concert id in a list/shelf context → none.

## Pairing and access (User Story 1, FR-006–FR-010, SC-006)

1. TV access **off**: from the LAN, `GET /api/tv/v1/info` → `404`.
2. Turn it on in Settings → TV; the page shows the address(es) to type and a pairing code.
3. Wrong code 5 times → `423`; generate a new code; correct code → TV paired, listed in Settings.
4. Remove the device in Settings → the TV's next request fails and it asks to pair again.
5. `GET /api/tv/v1/concerts/<id>` response contains no `/Volumes/…` or source name (also a unit test).
6. Pair in under a minute from turning access on (SC-001).

## TV app (User Stories 3–4)

- Home loads in under 3 s; focus moves across rows smoothly; Back restores focus (SC-004).
- Concert page: backdrop, details, Play, My list; toggle → visible in the web app after reload (SC-005).
- Offline source: concert shows unavailable, Play disabled.
- Search "1994" and an artist → same results as the web catalog.
- Home rows: pause on a poster → it pops up as a wide card over its neighbours (the row doesn't
  move); Left/Right reach the next poster; Down → Play / My list / More info, OK runs one, Up returns;
  the last poster of a row opens to the left. **Concerts** (top bar) lists the whole catalog.
- Player: the setlist (Down) and the concert page's song row show a preview frame per song; the first
  look takes a moment (ffmpeg on the Mac), later ones are instant (`data/thumbs/`).

## Resume and watched (User Story 5)

- Play 2 min, stop, reopen → Resume lands within 10 s of the stop point (SC-007).
- Seek to 95% and let it end → watched; gone from Continue watching on TV and web.
- Mark unwatched on the web → progress cleared.

## Without the TV: the emulator

Android Studio → Device Manager → **Google_TV_API_34** (Google TV image, API 34, as the Chromecast).
Keyboard: arrows, Enter = OK, Esc = Back (the AVD needs `hw.keyboard=yes`). The emulator reaches the
Mac at `10.0.2.2:<port>`; its traffic arrives as local, so TV access needn't be on, and the LAN gate
and passthrough audio can only be checked on the real TV.

## Gates

`pnpm typecheck` · `pnpm lint` · `pnpm test` · `cd tv && ./gradlew lint assembleRelease`

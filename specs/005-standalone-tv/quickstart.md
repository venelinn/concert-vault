# Quickstart: test the standalone TV app (spec 005)

Every step runs on the **Google TV emulator** against a **fake NAS** (Samba in Docker). The owner's real
TV and NAS are not touched until the final device check. Take a screenshot of each state and look at it
before calling a step done.

## Prerequisites

- Android SDK with the `Google_TV_API_34` emulator; OrbStack (Docker) running (`orb start`); ffmpeg.
- A real TV may also be connected to adb: **always** pass `-s emulator-5554`.
- Mac File Sharing holds port 445 on the owner's Mac, so the fake NAS never uses 445 on the host.

## 1. Start the fake NAS

```sh
scripts/tv-fake-nas.sh up      # builds the golden test library, starts Samba on host port 1445
scripts/tv-fake-nas.sh ip      # prints the container address (for checks without host:port)
scripts/tv-fake-nas.sh down
```

Library: one concert per case in User Story 2 (from `tests/fixtures/scan-golden/cases.json`, research
S10). Login `tv` / `concerts`. Two shares, as on the owner's NAS: `Concerts` (read-only for `tv`: a write
to a library folder fails loudly) and `ConcertioTV` (read-write: the Concertio folder).

## 2. Start the emulator and install a debug build

```sh
~/Library/Android/sdk/emulator/emulator -avd Google_TV_API_34 -no-snapshot-save -no-audio &
(cd tv && ./gradlew assembleDebug)
adb -s emulator-5554 install -r tv/app/build/outputs/apk/debug/app-debug.apk
```

If the install fails with `INSTALL_FAILED_UPDATE_INCOMPATIBLE`, uninstall the release-signed copy on
the emulator first (emulator only).

Driving the app: it ignores taps. Use D-pad key events; press `DPAD_CENTER` on a text field before
`adb shell input text …`; `BACK` hides the keyboard (without a keyboard it closes the screen).

## 3. Scenarios

| # | Do | Expect | Checks |
|---|---|---|---|
| Q1 | Fresh install, open the app | Welcome screen: "Add a file server" first; Concertio Manager catalog and Pair are secondary | US1-1, FR-001 |
| Q2 | Add server `10.0.2.2:1445`, `tv`/`concerts`, press Test | "Connected"; a wrong password says "Login refused" once, never retried | US1-2, FR-002 |
| Q3 | Browse → `Concerts` → "Add this folder" | Home opens with "Scanning…"; first concerts within 30 s; playable at once | US1-3/4, SC-002 |
| Q4 | Open each test concert | Names, dates, poster, fanart, setlist as listed in the golden cases; BDMV and disc folders are one concert each; extras/sample not separate concerts | US2, FR-006/007, SC-004 |
| Q5 | Play Pink Floyd, open the setlist, jump to song 2 | Plays from SMB; jump lands at 00:07 | US2-4 |
| Q6 | Force-stop and reopen | Straight to Home with the library | US1-5, FR-004 |
| Q7 | On the Mac: add a folder, delete one, rename one in the fake NAS dir; "Scan now" | Only those change; the renamed one keeps My list and progress | US3, FR-010, SC-003 |
| Q8 | `scripts/tv-fake-nas.sh down`, reopen | Concerts stay, marked unavailable; nothing removed | US3-3, FR-011 |
| Q9 | Play during a scan (`Scan now` then play) | No extra buffering | SC-005, FR-009 |
| Q10 | Lookups off: browse, scan and play; then check `adb -s emulator-5554 logcat -s LibraryHttp` | No `LibraryHttp` request lines (the unit tests prove it is the only HTTP path and refuses while off; device-wide traffic tools can't tell LAN from internet and the system image makes its own requests) | SC-006, FR-013 |
| Q11 | Turn lookups on | Concerts without art get posters, bands get photos/bio; local art kept | US4, FR-014–016a |
| Q12 | Fix match → "Use folder name"; Scan now | Choice kept | US5, FR-017 |
| Q13 | Set the Concertio folder to share `ConcertioTV`; add My list items, a playlist and a Fix match; `adb -s emulator-5554 shell pm clear app.concertvault.tv`; add the server again and pick `ConcertioTV` | Settings restored except passwords; My list, progress, playlist and fix back | FR-005a, US5-2 |
| Q14 | Throwaway Manager (never the owner's): mount `smb://tv@<container ip>/Concerts` and `ConcertioTV` in Finder; `CONCERT_VAULT_DATA_DIR=/tmp/cv-q14 pnpm dev --port 3100`; add the mounted `Concerts` as a source, sync, turn on Publish to NAS into `ConcertioTV` | TV switches to the catalog; My list, progress and playlists kept on the matching concerts; no duplicates; the owner's real data dir and TV untouched | US6-4, FR-019/019a |
| Q15 | Playlists, watch history ("On this day"), song search for "Learning to Fly" | All work; band members and Stats (from this TV's and other TVs' viewings) shown, no Collections | FR-012a |
| Q15b | SC-004 parity: emulator adds the **real NAS** with a read-only login and the owner's library folders; after the scan `adb -s emulator-5554 exec-out run-as app.concertvault.tv cat databases/library.db > /tmp/library.db`; `node scripts/tv-parity.ts /tmp/library.db` | ≥ 90% of concerts match the Mac catalog on artist and title-or-date; the report lists misses (audio-only concerts named from tags on the Mac are the expected shortfall, since the TV reads no tags) | SC-004 |
| Q16 | Owner's real TV (after a backup, see memory "backup before device changes"): update in place | Library, My list, progress unchanged; no setup screen | US6-1, FR-018, SC-007 |

## 4. Automated checks

```sh
pnpm test                                   # includes tests/unit/scan-golden.test.ts
(cd tv && ./gradlew testDebugUnitTest)      # includes ScanGoldenTest, SmbAddress, id + merge tests
pnpm typecheck && pnpm lint
```

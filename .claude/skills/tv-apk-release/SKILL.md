---
name: tv-apk-release
description: "Build, install and publish a new Concert Vault Google TV APK: bump the version, build the signed release, update the owner's TV in place, check it with screenshots, then tag and publish a GitHub release with the APK, its SHA-256 and notes. Use when the owner says \"new APK release\", \"release the TV app\", \"push the TV build\", \"publish the APK\" or invokes /tv-apk-release."
argument-hint: "Optional: patch | minor (default: patch, or the version already bumped and installed)"
---

# Concert Vault TV: APK release

The whole flow from a finished TV change to a GitHub release. Read the steps through once, then run
them in order. Details of the update steps: `specs/002-google-tv-app/quickstart.md` → "Updating the
TV app" (FR-014a).

## 0. Preconditions

- `git status` is clean for `tv/`, and you're on `main` (the owner commits straight to main).
- `pnpm typecheck && pnpm lint && pnpm test` pass if web/lib code changed with it.
- `tv/local.properties` has the `signing.*` lines. **Never** release a debug-signed APK, and never
  change the key: the TV only takes updates signed with the same key (cert SHA-256
  `ded60a65a5e96edaab7f1e34b9911cfb93fb6ef34e84d03cb9ba68af2e378a02`).

## 1. Version

- Find the last release: `gh release list --limit 3`, and `versionName` / `versionCode` in
  `tv/app/build.gradle.kts`.
- If the current `versionName` is already installed on the TV but has no GitHub release yet, release
  that build as it is. Don't bump again.
- Otherwise bump: a small update bumps the last digit (`0.5.1` → `0.5.2`); a new feature or spec bumps
  the middle one (`0.5.x` → `0.6.0`). `versionCode` + 1 either way.

## 2. Build

```bash
bash scripts/tv-release.sh   # → tv/build/release/concert-vault-tv-<version>.apk + .sha256
```

The script refuses a debug-signed APK and prints the file and cert SHA-256. If `tv/` changed after an
existing APK of this version was built, rebuild it.

## 3. Install on the owner's TV (in place)

1. `adb devices`. If the TV isn't listed, `adb mdns services` (`_adb-tls-connect`) gives the current
   port, then run `adb connect <ip>:<port>`. If the connection is refused, ask the owner for a
   pairing code (TV: Developer options → Wireless debugging → Pair device). Don't guess.
2. Check what's in the foreground (`dumpsys activity activities | grep topResumedActivity`). If the
   owner is in another app, ask before taking over the TV.
3. Record the installed version before changing anything:
   `adb shell dumpsys package app.concertvault.tv | grep -E "versionName|versionCode"`. The previous
   APK in `tv/build/release/` is the rollback (`adb install -r -d <old apk>`).
4. `adb -s <ip>:<port> install -r tv/build/release/concert-vault-tv-<version>.apk`.
   **Never uninstall to update**: that wipes settings, file servers, logins and My list, and none of
   them can be backed up (allowBackup=false).
5. Relaunch: `adb shell am start -n app.concertvault.tv/.MainActivity`.

## 4. Check on the device

Use `adb exec-out screencap -p > <scratchpad>/x.png` and `adb shell input keyevent …` to walk every
screen this release changed (Settings shows `v<version>` bottom left), and **look at** the
screenshots. Unit tests alone don't count. Report which screens were checked.

## 5. Commit, tag, publish

1. Commit the version bump (if not committed yet) and push `main`.
2. Release notes in `tv/build/release/notes-<version>.md` (git-ignored). Follow the shape of earlier
   releases (`gh release view <last tag> --json body -q .body`):
   - one opening line (installs over earlier builds and keeps settings, file servers, logins, My list)
   - **Install or update**: the 3 steps (developer options + unknown sources on first install;
     download `concert-vault-tv-<version>.apk`; open the app)
   - **New since <last release>**: user-facing bullets built from
     `git log v<last>..HEAD --format='%s%n%b' -- tv/` plus TV-facing server changes, in plain words,
     no file names or internals
   - **Verify the download**: file SHA-256 (from the `.sha256`) and the signing cert SHA-256
3. Publish:
   ```bash
   git tag -a v<version> -m "Concert Vault TV <version>" && git push origin v<version>
   gh release create v<version> tv/build/release/concert-vault-tv-<version>.apk \
     tv/build/release/concert-vault-tv-<version>.apk.sha256 \
     --title "Concert Vault TV <version>" --notes-file tv/build/release/notes-<version>.md --latest
   ```
4. Verify: `gh release view v<version> --json assets -q '.assets[] | "\(.name) \(.size)"'` lists both
   files, and `gh release list` shows it as Latest.

## 6. Report

Give the release URL, the version, the file SHA-256, what was checked on the TV (with screenshot
paths), and anything skipped.

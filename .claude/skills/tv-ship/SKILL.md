---
name: tv-ship
description: "Ship finished TV work in one go: run the tests, commit to main, push, then build and publish the signed APK as a GitHub release (updating the owner's TV in place). Use when the owner says \"commit, test, push and release\", \"commit push release the apk\", \"ship it\", \"once you're done commit and release\" or invokes /tv-ship."
argument-hint: "Optional: patch | minor, and a one-line summary for the commit"
---

# Concertio TV: test, commit, push, release

One pass from finished work to a published APK. Stop and report at the first step that fails:
never commit, push or release over a failing test.

## 1. Look at what's being shipped

- `git status --short` and `git diff --stat`. You're on `main` (the owner commits straight to
  main).
- Leave out files that must never be committed: `tv/local.properties` (signing and the built-in
  TMDb/fanart.tv keys), `.env*`, anything with a key or password. Check the keys aren't in the diff:
  `git diff | grep -F "$(grep -E '^lookups\.(tmdbKey|fanartKey)=' tv/local.properties | cut -d= -f2)"`
  must print nothing.
- Test fixtures changed only for a manual check (`fixtures/fake-nas/…`) go back to how they were,
  unless the change is meant to ship.

## 2. Test

- TV code changed: `cd tv && ./gradlew -q testDebugUnitTest`. Count tests and failures from
  `app/build/test-results/testDebugUnitTest/*.xml`; a failure means stop, read its message, fix it.
- Web or `src/lib` changed: `pnpm typecheck && pnpm lint && pnpm test` (always pnpm).
- A change on screen is checked on the emulator (`emulator-5554`) or the TV with screenshots, as
  the memory "test on device with screenshots" asks. Unit tests alone don't count.

## 3. Version

Follow `tv-apk-release` step 1. Every build that reaches a TV has a new version: a fix bumps the
last digit, a feature the middle one, `versionCode` + 1. If the version was already bumped for the
emulator build and has no GitHub release yet, keep it.

## 4. Commit and push

- Stage only what belongs to this work (by path, not `git add -A`).
- Message: first line `TV <version>: <what changed, in plain words>`; body with a short line per
  change; end with the attribution lines the session asks for.
- `git push origin main`.
- Spec notes (`specs/…/tasks.md`, FR changes) go in the same commit when the work changes them.

## 5. Release

Run the `tv-apk-release` skill from step 2 (build with `scripts/tv-release.sh`, back up and install
on the owner's TV in place (never uninstall), check with screenshots, notes, tag, `gh release create
… --latest`, verify). Ask first if the owner is using another app on the TV.

## 6. Report

The commit hash, the test counts, the release URL, version and file SHA-256, what was checked on the
TV or emulator (with screenshot paths), and anything skipped or left out of the commit.

# Quickstart: TV plays from the NAS without the Mac

Validation guide for spec 003. Layout and formats: [contracts/nas-snapshot.md](./contracts/nas-snapshot.md).

## 1. NAS setup (once, in DSM on the DS118)

1. Package Center → install **WebDAV Server** → enable **HTTP** (port 5005).
2. Control Panel → Shared Folder → create **`ConcertVaultTV`** (no Recycle Bin): the sync folder.
   A separate share, because DSM can't give a user write access to a sub-folder of a share where
   that user is read-only.
3. Control Panel → User → create `concertvault-tv`:
   - shared folders: `disk` (and any other media share) **Read only**, `ConcertVaultTV` **Read/Write**,
     everything else **No access**; the owner's own account also gets Read/Write on `ConcertVaultTV`;
   - applications: **WebDAV Server → Allow**, every other application **Deny** (the `users` group
     allows most of them, and Deny beats Allow).
4. On the Mac, mount the sync share once (Finder → ⌘K → `smb://nas.local/ConcertVaultTV`) and add it
   to Login Items so it mounts after a restart.
5. From the Mac: `curl -u concertvault-tv -I http://10.0.1.12:5005/disk/` → `200`/`207`, not `401`.

## 2. Phase 0 spike (before building)

Run with a throwaway build that plays a hard-coded NAS URL with Basic auth:

| Check | Expected |
|---|---|
| Ranged GET: `curl -u … -r 0-1023 -o /dev/null -w "%{http_code}" http://10.0.1.12:5005/disk/<file>` | `206` |
| Play the heaviest M2TS (Blu-ray, PCM/TrueHD) on the TV | starts ≤ 5 s, no stalls for 10 min |
| Seek forward/back 10× | each resumes ≤ 3 s |
| `PUT` then `MOVE` a test file into `ConcertVaultTV` as the TV user | `201`/`204`; `disk` refuses `PUT` (`403`) |

Record results in `phase0-results.md`. If ranges or Basic auth fail, stop and switch to research N1b.

If the correct password suddenly gets `401`, DSM has probably blocked the account or the Mac after
failed logins: unblock it under Control Panel → Security → Account → Account Protection and
Protection → Auto Block, then test with a single request before running the script again.
Writes refused by DSM come back as `500` (not `403`); any non-2xx on a write means "no write access".

## 3. Mac: publish

1. Settings → TV → NAS: choose `/Volumes/ConcertVaultTV`, turn **Publish to NAS** on.
2. Press **Update TV copy** → status shows the time, number of concerts and files, no error.
3. In the sync share: `manifest.json`, one `catalog-*.json`, `art/`, `thumbs/`.
4. `pnpm test` includes the forbidden-content scan; also `grep -r "/Volumes" /Volumes/ConcertVaultTV`
   → no matches.
5. Fix a concert's artwork → within about a minute a new manifest version appears (no button pressed).

## 4. TV: connect and watch with the Mac off

1. TV Settings → Connection → NAS: address `10.0.1.12`, user `concertvault-tv`, password, sync folder
   `ConcertVaultTV` → **Test connection** passes → first sync completes.
2. Shut the Mac down.
3. Home and Concerts show the whole catalog; search works.
4. Play a concert from `disk` → starts ≤ 5 s; seek, setlist, next/previous song work.
5. A concert from the `8TB` source (until moved) shows "not on the NAS".
6. Pull the NAS network cable: browsing still works; Play says the NAS can't be reached.

## 5. Viewing data round trip

1. With the Mac off: add a concert to My list, watch 10 min of another, mark a third watched.
2. Start the Mac app → within a minute the three changes show on the Mac (My list, Continue watching,
   watched).
3. On the Mac, remove the first concert from My list → after the next sync the TV no longer shows it,
   and it doesn't come back on later merges.
4. Two TVs (or the emulator plus the TV): each has its own `viewing/<id>.json`; changes from both arrive.

## 6. Connection settings

1. Change the NAS password on the TV to a wrong one → Test connection says "wrong user or password".
2. With the Mac route also paired, switch the route to **Mac** → browsing and playback go through the
   Mac immediately; switch back to **NAS**.
3. **Remove** the NAS connection → local copy and login are gone; the app asks to connect again.

## Gates

`pnpm typecheck` · `pnpm lint` · `pnpm test` · `cd tv && ./gradlew lintDebug`

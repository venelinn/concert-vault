# Quickstart: TV plays from the NAS without the Mac

Validation guide for spec 003. Layout and formats: [contracts/nas-snapshot.md](./contracts/nas-snapshot.md).

## 1. File shares (once)

**NAS (DSM on the DS118)**
1. Control Panel → Shared Folder → create **`ConcertVaultTV`** (no Recycle Bin): the sync folder.
2. Control Panel → User → `concertvault-tv`: shared folders `disk` (and other media shares) **Read only**,
   `ConcertVaultTV` **Read/Write**, everything else **No access**; applications: **SMB → Allow**,
   everything else **Deny**. The owner's own account also gets Read/Write on `ConcertVaultTV`.
3. On the Mac, mount `smb://nas.local/ConcertVaultTV` once and add it to Login Items.

**Mac (drives attached to the Mac, e.g. 8TB)**
1. System Settings → Users & Groups → add a **Sharing Only** user for the TV.
2. System Settings → General → Sharing → File Sharing on → add the drive's folder (e.g. `8TB`), give the
   TV user Read Only; Options → SMB on for that user.
3. `sharing -l` lists it (the Mac app maps the source to that share automatically).

If a correct password suddenly gets refused, DSM may have blocked the account after failed logins:
unblock it under Control Panel → Security (Account Protection, Auto Block).

## 2. Phase 0 (done): see phase0-results.md (0a WebDAV, 0b SMB)

## 3. Mac: publish

1. Settings → TV → NAS: choose `/Volumes/ConcertVaultTV`, turn **Publish to NAS** on.
2. Press **Update TV copy** → status shows the time, number of concerts and files, no error.
3. In the sync share: `manifest.json`, one `catalog-*.json`, `art/`, `thumbs/`.
4. `pnpm test` includes the forbidden-content scan; also `grep -r "/Volumes" /Volumes/ConcertVaultTV`
   → no matches.
5. Fix a concert's artwork → within about a minute a new manifest version appears (no button pressed).

## 4. TV: connect and watch with the Mac off

1. TV Settings → Connection → **Add server**: NAS `10.0.1.12`, user `concertvault-tv`; and the Mac
   `10.0.1.111` with its sharing user → each **Test connection** passes; sync share `ConcertVaultTV`
   → first sync completes; the share checklist shows `disk` on NAS, `8TB` on Mac.
2. Shut the Mac down.
3. Home and Concerts show the whole catalog; search works.
4. Play a concert from `disk` → starts ≤ 5 s; seek, setlist, next/previous song work.
5. A concert from the `8TB` share plays from the Mac's share (Mac on, Concert Vault not running).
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

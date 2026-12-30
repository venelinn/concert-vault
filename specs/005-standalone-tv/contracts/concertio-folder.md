# Contract: the Concertio folder (standalone TV)

A spec 003 catalog folder without a Mac. On the TV it is the existing sync-folder setting
(`syncShare`); a missing `manifest.json` (`NasCheck.NoCatalog`) is the normal state while library
folders are configured. Same layout and file formats as
[`specs/003-tv-nas-playback/contracts/nas-snapshot.md`](../../003-tv-nas-playback/contracts/nas-snapshot.md);
this file lists only what differs. It MUST NOT be inside a library folder (FR-005a).

## Layout

```text
<Concertio folder>/
├── tv-settings.json        spec 007, written by any TV (password-free); gains libraryFolders + lookupsOn
├── viewing/<deviceId>.json one per TV, unchanged format (kinds list, progress, watched, clear,
│                           session, review, playlist, songlist) plus the new kind `fix` (below)
└── (manifest.json, catalog-*.json, art/   only after a Concertio Manager publishes here)
```

## `tv-settings.json` additions

```json
{
  "libraryFolders": [{ "share": "Concerts", "path": "Live/Video" }],
  "lookupsOn": false
}
```

- Server entries gain `"port": 4445` when not 445. No passwords, no API keys (constitution "TV online
  lookups"); a restoring TV asks for each server's password only.

## Viewing change kind `fix` (US5)

```json
{ "concertId": "lib-3f9a0c1e2b4d5a6f", "kind": "fix", "choice": "folder-name", "at": "2026-12-30T20:00:00.000Z" }
```

- `choice`: `folder-name` or `match:<service>:<id>`; newest per concert wins. A TV keeps only its newest
  `fix` per concert. A Mac skips the kind (unknown kinds are skipped by the merge).
- A TV writes nothing to this folder except its own viewing file and `tv-settings.json` (constitution,
  home file-shares exception).

## Concert ids

- `lib-` + first 16 hex of SHA-256 of the concert's location key: `<share>/<path>` of its folder (or lone
  file), Unicode NFC, lower case, `/`-separated, no leading or trailing `/`.
- Every TV on the same shares computes the same id for the same concert.

## Reading viewing files without a Mac

- No `manifest.json` → nobody merges. Each TV reads every `viewing/*.json`, applies all changes
  newest-wins with the Mac's merge rules (nas-snapshot.md, "Merge on the Mac"), and writes only its own
  file. A TV never deletes another TV's file.
- A TV keeps its whole change history in its file while there is no manifest (no `merged` watermark to
  drop through), compacted to the newest change per concert and kind group.

## When a Concertio Manager starts publishing here (FR-019a)

1. A TV sees a `manifest.json` it understands.
2. It maps each `lib-` id it knows to a catalog concert: a catalog concert whose `playlist[].location`
   or `extras[].location` contains one of the scanned concert's file locations (else whose files share
   the scanned concert's folder).
3. It appends to its own viewing file the current state of every mapped concert (My list, progress,
   watched, playlists with item ids rewritten) under the catalog ids, with fresh `at` times.
4. It switches to the catalog (`NasSource`). The Manager merges as for any TV; `lib-` changes it
   doesn't know are skipped.

# Contract: song key

`songKey(title) → string | null` — the same on the Mac (`src/lib/history/song-key.ts`) and the TV
(`data/search/SongKey.kt`). `null` means "not a song".

1. Unicode NFKD; remove combining marks; lower case.
2. `&` → ` and `.
3. Remove a trailing part in `()`/`[]`, or after ` - `, when it contains only these words (plus spaces,
   digits): live, intro, outro, acoustic, unplugged, edit, version, remix, instrumental, extended, short,
   radio, album, single.
4. Remove `'` `’` `"` `“` `”` and `` ` ``; every other character that is not a letter or digit → space.
5. Collapse spaces, trim.
6. `null` when empty, when the original matches the generic-chapter pattern of `src/lib/setlist.ts`
   (`Chapter 01`, `12`, `00:03:59.439`, …), or when the key is one of: intro, outro, encore, interlude,
   credits, end credits, opening, applause, break, interview, soundcheck, tuning, crowd.

Test vectors: `tests/fixtures/song-keys.json` — `[{ "in": "Summer Of '69 (Live)", "out": "summer of 69" }, …]`;
both test suites MUST pass the same file.

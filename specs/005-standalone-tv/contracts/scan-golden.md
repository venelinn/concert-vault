# Contract: shared scanner golden fixture

`tests/fixtures/scan-golden/cases.json`, read by both scanners (research S2):

- Mac: `tests/unit/scan-golden.test.ts` runs each case through `recognize` + `nameFor`
  (`src/lib/scan/names.ts`) + `resolveDetails` (no disk, no ffprobe: tags are given in the case).
- TV: `tv/app/src/test/.../library/ScanGoldenTest.kt` reads `File("../../tests/fixtures/scan-golden/cases.json")`
  (as `SongKeyTest.kt` reads `song-keys.json`) and runs the Kotlin port.

A scanner change on either side adds or edits a case first. Both suites must pass.

## Format

```json
{
  "format": 1,
  "cases": [
    {
      "name": "nfo, artwork and a chapter file win over the folder name",
      "files": [
        { "path": "Pink Floyd - Pulse (1994)/Pink Floyd - Pulse (1994).mkv", "size": 4000 },
        { "path": "Pink Floyd - Pulse (1994)/Pink Floyd - Pulse (1994).nfo",
          "text": "<musicvideo><title>Pulse</title><artist>Pink Floyd</artist><premiered>1994-10-20</premiered></musicvideo>" },
        { "path": "Pink Floyd - Pulse (1994)/poster.jpg" },
        { "path": "Pink Floyd - Pulse (1994)/Pink Floyd - Pulse (1994).chapters.txt",
          "text": "CHAPTER01=00:00:00.000\nCHAPTER01NAME=Shine On You Crazy Diamond\n" }
      ],
      "expect": [
        {
          "location": "Pink Floyd - Pulse (1994)", "kind": "folder", "mediaType": "video",
          "artist": "Pink Floyd", "date": "1994-10-20", "venue": "Pulse", "city": null,
          "files": ["Pink Floyd - Pulse (1994).mkv"], "extras": [], "images": ["poster.jpg"],
          "songs": ["Shine On You Crazy Diamond"]
        }
      ]
    }
  ]
}
```

- The input is what the folder walk sees: names starting with "." are hidden; `BDMV`, `VIDEO_TS`,
  `CERTIFICATE`, `MAKEMKV`, `AUDIO_TS` and `Sample(s)` folders, `.vob` files and sample clips are
  ignored (a raw Blu-ray or DVD folder alone is not a concert; the playable `.mkv` beside it is);
  files of other kinds (`.txt`) are not in the tree but their `text` can be read as sidecars.
- `files[].text` is given for sidecars the scanner reads (`.nfo`, `<video stem>.chapters.txt` in OGM
  format); other files need only `path` (and `size`).
- `venue` is the show name: an `.nfo` `<title>` fills it (the Mac's `scanned_venue`).
- `files`, `extras`, `images` are paths inside the concert folder (a loose file: its name).
- `songs` are the usable chapter titles of the concert's video files from `.chapters.txt`
  (placeholder names like "Chapter 01" make no setlist).
- `tags` (optional) maps a file path to `{ artist, date, venue, city }` as the Mac's tag reader would
  return them; the TV reads no tags, so such cases set `"tvSkip": "<reason>"`.
- `expect` lists every concert in location order; fields not listed are not compared.
- `GOLDEN_DUMP=1 node --test tests/unit/scan-golden.test.ts` prints the Mac's output per case.

## Cases the first version MUST include

Each case in spec 005 User Story 2's independent test (a Blu-ray folder means a `BDMV` structure beside its playable copy), plus: dated folder with one file per date
(rule 2), disc sub-folders (`CD1`/`CD2`, `Disc 1`, `VIDEO_TS`, `BDMV`), `Extras/` folder (rule 3a),
sample file and folder (new rule), a trailer beside the show (an extra) and a lone trailer (stays), taper shorthand and dotted scene names (`parseName`), parent folder
as artist and "Artist - Collection" ancestor (`namesFrom`), venue and city split on the last comma,
audio-only concert, malformed `.nfo` (falls back to the name), placeholder chapter names (`GENERIC`).

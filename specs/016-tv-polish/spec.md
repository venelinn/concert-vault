# Spec 016: TV fixes and polish (2026-12-24, TV 0.14.4–0.15.5)

Status: built. Written with the work, from the owner's notes after a night of watching.

## Fixes

- **Song name stuck (0.14.4).** The song name in the corner stayed up ("Intro") after a jump to another
  song while it showed: the jump cancelled its wait before it cleared. Each new song clears the last name
  first (`PlayerScreen`).
- **96 kHz DTS-HD (0.14.5–0.14.6).** Depeche Mode *LiVE SPiRiTS* stood at 0:00: its DTS-HD MA 96 kHz track,
  passed through, stops the Amlogic audio chip's clock at 0.4 s and the picture waits with no error.
  Decoding it on the TV (FFmpeg) chopped (ALSA underruns: lossless 96 kHz is too heavy for one core). Now
  such tracks pass through only their DTS core (48 kHz 5.1, in every frame): `player/PassthroughGuard.kt`
  cuts each access unit to its core frames and declares plain DTS 48 kHz. Where the chip takes no DTS at
  all, the track goes to FFmpeg. 15 concerts have such a track.

## Polish

- **Documentaries keep their place.** Back from a film or show returns to the same scroll position and
  focuses the card opened (`DocumentariesState`, held by App like `ConcertsState`).
- **CC label.** A concert whose main file has subtitles the player can show (`SUBTITLE_CODECS`: SRT, ASS,
  WebVTT, mov_text, PGS, VobSub, DVB) gets "CC" beside HD / SD on cards, the concert page and the player.
  The scan records `quality.subtitles`; `scripts/backfill-subtitles.ts` filled it in for earlier scans.
- **DTS in the Sound filter** (web and TV), from `quality.dts` (the main file's best track is DTS).
- **One resolution badge everywhere on the TV** (`ResolutionChip`): the web's look, a border and light fill
  in the tier's colour (4K blue, HD green, SD amber, as `src/lib/resolution-tone.ts`).
- **The focused card shows the sound** after HD and CC ("PCM Stereo", "DTS 5.1"), from `quality.audioCodec`
  and the channels, named as on the concert page.
- **Tighter durations on the TV:** "2h 25min", "47min".
- **Info panel shows the file size** ("17.1 GB"; `PlayableFile.bytes`, also in the NAS snapshot).
- **The chapters / setlist panel closes after 10 s without a key** (`SETLIST_HIDE_AFTER_MS`).
- **Back on Home goes to the top first:** from any rail, Back returns to the featured concert's Play (the
  menu just above); from the top it asks to exit, as before (`RailsState.toTop`).
- Flag reasons and Settings → Flagged on TV: spec 010 (update 2026-12-24).

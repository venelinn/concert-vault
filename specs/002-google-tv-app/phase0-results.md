# Phase 0 results — playback on the real TV

**Date**: 2026-11-30 · **Device**: Chromecast with Google TV (`sabrina`, Android 14) → AV receiver over
HDMI · **App**: `tv/` 0.1.0, Media3 1.9.0 + Jellyfin FFmpeg decoder 1.9.0+1 · **Server**: `pnpm dev:tv`
on the Mac, streamed over Wi-Fi/LAN.

The TV's HDMI audio policy lists AC3, E-AC3, DTS, IEC61937 and PCM — **no TrueHD**.

| Sample | Audio | Mode | Result |
|---|---|---|---|
| Slash — Live At The S.E.R.P.E.N.T. Festival (MKV · H.264) | DTS 5.1 | Automatic | ✅ Passed through; receiver shows DTS. Picture and sound OK. |
| Depeche Mode M (MKV · H.264) | Dolby Digital 5.1 | Automatic | ✅ Passed through; receiver shows Dolby Digital. Picture and sound OK. |
| Def Leppard — Diamond Star Heroes (MKV · H.264) | TrueHD 7.1 | both | ⏳ Not tested yet |
| Whitesnake — Forevermore (MKV · H.264) | PCM stereo | Automatic | ⏳ Not tested yet |
| Black Sabbath — Back to the Beginning (MKV · HEVC) | E-AC3 stereo | Automatic | ⏳ Not tested yet |
| M2TS / Blu-ray PCM samples | pcm_bluray | both | ⏳ Not tested yet |

## Also verified

- Connect flow with the remote: address and token fields (OK to type, Done/Back to close the keyboard).
- Streaming with HTTP Range from the Mac; starts quickly, no stutter reported.

## Still open

TrueHD (expected: decoded on the TV by FFmpeg → multichannel PCM), M2TS and Blu-ray PCM (research
T7). These don't block the web watch list (US2); test them before building the TV browse UI (US3).

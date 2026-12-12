import { test } from "node:test"
import assert from "node:assert/strict"
import { bestOf, bestSound, soundTags, qualityBadges, qualityFromAudioFormat, qualityFromProbe, resolutionClass, summarizeQuality } from "../../src/lib/scan/quality.ts"

// Real stream data from the owner's "Def Leppard - Diamond Star Heroes" MKV (ffprobe).
const defLeppard = {
  streams: [
    { codec_type: "video", codec_name: "h264", profile: "Constrained Baseline", width: 1920, height: 1080, pix_fmt: "yuv420p", color_transfer: "unknown", r_frame_rate: "30000/1001", bits_per_raw_sample: "8" },
    { codec_type: "audio", codec_name: "dts", profile: "DTS-HD MA", channels: 6, sample_rate: "48000", bits_per_raw_sample: "24" },
    { codec_type: "audio", codec_name: "truehd", profile: "Dolby TrueHD + Dolby Atmos", channels: 8, sample_rate: "48000", bits_per_raw_sample: "24" },
  ],
  format: { bit_rate: "31900603" },
}

test("best audio track wins: TrueHD Atmos 7.1 over DTS-HD MA 5.1", () => {
  const q = qualityFromProbe(defLeppard)
  assert.equal(q.audioCodec, "truehd")
  assert.equal(q.audioChannels, 8)
  assert.equal(q.frameRate, 29.97)
  const summary = summarizeQuality([{ bytes: 1, quality: q }])
  assert.deepEqual(qualityBadges(summary), [
    { key: "resolution", value: "Full HD" },
    { key: "atmos" },
    { key: "channels", value: "7.1" },
  ])
})

test("HDR10, HLG and Dolby Vision detection", () => {
  const v = (extra: object) => qualityFromProbe({ streams: [{ codec_type: "video", codec_name: "hevc", width: 3840, height: 2160, pix_fmt: "yuv420p10le", ...extra }] })
  assert.equal(v({ color_transfer: "smpte2084" }).hdr, "HDR10")
  assert.equal(v({ color_transfer: "arib-std-b67" }).hdr, "HLG")
  assert.equal(v({ color_transfer: "smpte2084", side_data_list: [{ side_data_type: "DOVI configuration record" }] }).hdr, "DV+HDR10")
  assert.equal(v({ codec_tag_string: "dvhe" }).hdr, "DV")
  assert.equal(v({}).videoBitDepth, 10)
  assert.deepEqual(qualityBadges(summarizeQuality([{ bytes: 1, quality: v({ color_transfer: "smpte2084" }) }])), [
    { key: "resolution", value: "4K" },
    { key: "hdr", value: "HDR10" },
  ])
})

test("resolution classes tolerate cropped encodes", () => {
  assert.equal(resolutionClass(1918, 1076), "Full HD")
  assert.equal(resolutionClass(3840, 1600), "4K")
  assert.equal(resolutionClass(1280, 720), "HD")
  assert.equal(resolutionClass(720, 576), "SD")
  assert.equal(resolutionClass(null, null), null)
})

test("cover art streams are not mistaken for video", () => {
  const q = qualityFromProbe({ streams: [{ codec_type: "video", codec_name: "mjpeg", width: 500, height: 500, disposition: { attached_pic: 1 } }, { codec_type: "audio", codec_name: "flac", channels: 2 }] })
  assert.equal(q.width, null)
  assert.equal(q.lossless, true)
})

test("audio files: Lossless / Hi-Res labels", () => {
  const hiRes = summarizeQuality([{ bytes: 1, quality: qualityFromAudioFormat({ codec: "FLAC", lossless: true, bitsPerSample: 24, sampleRate: 96000, numberOfChannels: 2 }) }])
  assert.deepEqual(qualityBadges(hiRes), [{ key: "lossless", bitDepth: 24, sampleRate: 96000, hiRes: true }])
  const cd = summarizeQuality([{ bytes: 1, quality: qualityFromAudioFormat({ codec: "FLAC", lossless: true, bitsPerSample: 16, sampleRate: 44100, numberOfChannels: 2 }) }])
  assert.equal(cd.hiRes, false)
  const mp3 = summarizeQuality([{ bytes: 1, quality: qualityFromAudioFormat({ codec: "MPEG 1 Layer 3", lossless: false, sampleRate: 44100, numberOfChannels: 2, bitrate: 320000 }) }])
  assert.deepEqual(qualityBadges(mp3), [])
})

test("sound tags: immersive, layout, lossless and hi-res", () => {
  const base = { resolution: null, hdr: null, atmos: false, dtsx: false, channels: null, lossless: false, hiRes: false, bitDepth: null, sampleRate: null } as const
  assert.deepEqual(soundTags({ ...base, atmos: true, channels: "7.1", lossless: true }), ["immersive", "7.1", "lossless"])
  assert.deepEqual(soundTags({ ...base, channels: "Mono" }), ["stereo"])
  assert.deepEqual(soundTags({ ...base, channels: "Stereo", lossless: true, hiRes: true }), ["stereo", "lossless", "hires"])
  assert.deepEqual(soundTags(null), [])
})

test("a card's best sound: Atmos over DTS:X over 7.1 over 5.1 over Hi-Res over Lossless; stereo gets none", () => {
  const base = { resolution: "HD" as const, hdr: null, atmos: false, dtsx: false, channels: "Stereo" as const, lossless: false, hiRes: false, bitDepth: null, sampleRate: null }
  assert.equal(bestSound({ ...base, atmos: true, dtsx: true, channels: "7.1" }), "atmos")
  assert.equal(bestSound({ ...base, dtsx: true, channels: "7.1" }), "dtsx")
  assert.equal(bestSound({ ...base, channels: "7.1", lossless: true }), "s71")
  assert.equal(bestSound({ ...base, channels: "5.1", hiRes: true, lossless: true }), "s51")
  assert.equal(bestSound({ ...base, lossless: true, hiRes: true }), "hires")
  assert.equal(bestSound({ ...base, lossless: true }), "lossless")
  assert.equal(bestSound(base), null)
  assert.equal(bestSound(null), null)
})

test("a band card takes the best resolution and the best sound of any of its concerts", () => {
  const base = { resolution: "HD" as const, hdr: null, atmos: false, dtsx: false, channels: "Stereo" as const, lossless: false, hiRes: false, bitDepth: null, sampleRate: null }
  const best = bestOf([base, { ...base, resolution: "SD", channels: "5.1" }, { ...base, resolution: "Full HD" }, null])
  assert.equal(best?.resolution, "Full HD")
  assert.equal(bestSound(best), "s51")
  assert.equal(bestOf([null, undefined]), null)
})

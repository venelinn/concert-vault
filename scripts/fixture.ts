// Builds the quickstart.md test sources under ./fixtures (git-ignored).
//   pnpm fixture              → fixtures/source-a, fixtures/source-b
//   pnpm fixture -- --large   → also fixtures/source-large (10,000 concerts)
//   pnpm fixture:hash         → sorted SHA-256 list of every file under fixtures/ (SC-006)
// Media is generated with ffmpeg (short silence / colour bars). Without ffmpeg, stub files are written.

import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import path from "node:path"

const ROOT = path.resolve("fixtures")
const TEMPLATES = path.join(ROOT, ".templates")
const args = new Set(process.argv.slice(2))

function hasFfmpeg(): boolean {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" })
    return true
  } catch {
    return false
  }
}

const FFMPEG = hasFfmpeg()

function ffmpeg(argsList: string[]) {
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...argsList], { stdio: "inherit" })
}

/** Creates one template per kind once, then copies it (fast for --large). */
function template(kind: "flac" | "mp3" | "mkv" | "jpg" | "flac-cover"): string {
  mkdirSync(TEMPLATES, { recursive: true })
  const file = path.join(TEMPLATES, `t.${kind === "flac-cover" ? "cover.flac" : kind}`)
  if (existsSync(file)) return file
  if (!FFMPEG) {
    writeFileSync(file, `stub ${kind}`)
    return file
  }
  const silence = ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo"]
  const twoSeconds = ["-t", "2"] // output option: must come after every -i
  switch (kind) {
    case "flac":
      ffmpeg([...silence, ...twoSeconds, file])
      break
    case "mp3":
      ffmpeg([...silence, ...twoSeconds, "-b:a", "64k", file])
      break
    case "jpg":
      ffmpeg(["-f", "lavfi", "-i", "gradients=s=600x900:c0=0x1d3557:c1=0xe63946:seed=7", "-frames:v", "1", file])
      break
    case "flac-cover": {
      const cover = path.join(TEMPLATES, "cover-src.jpg")
      ffmpeg(["-f", "lavfi", "-i", "gradients=s=500x500:c0=0x2a9d8f:c1=0x264653:seed=3", "-frames:v", "1", cover])
      ffmpeg([...silence, "-i", cover, ...twoSeconds, "-map", "0:a", "-map", "1:v", "-c:v", "mjpeg", "-disposition:v", "attached_pic", file])
      break
    }
    case "mkv":
      ffmpeg(["-f", "lavfi", "-i", "testsrc2=size=640x360:rate=24", "-t", "10", "-c:v", "mpeg4", "-q:v", "6", file])
      break
  }
  return file
}

function put(dir: string, name: string, kind: Parameters<typeof template>[0] | "text") {
  mkdirSync(dir, { recursive: true })
  const target = path.join(dir, name)
  if (kind === "text") writeFileSync(target, "Lineage: SBD > DAT > FLAC\n")
  else copyFileSync(template(kind), target)
}

function buildSmall() {
  const a = path.join(ROOT, "source-a")
  const b = path.join(ROOT, "source-b")

  const radiohead = path.join(a, "Radiohead - 1997-06-28 - Glastonbury, Pilton")
  for (const t of ["01 Lucky.flac", "02 Airbag.flac", "03 Karma Police.flac"]) put(radiohead, t, "flac")
  put(radiohead, "folder.jpg", "jpg")
  put(radiohead, "info.txt", "text")

  const sigur = path.join(a, "Sigur Rós - 2008-11-21 - Alexandra Palace, London")
  put(path.join(sigur, "CD1"), "01 Svefn-g-englar.flac", "flac-cover")
  put(path.join(sigur, "CD1"), "02 Glósóli.flac", "flac-cover")
  put(path.join(sigur, "CD2"), "01 Popplagið.flac", "flac-cover")

  put(path.join(a, "Videos"), "Phish 1995-12-31 MSG.mkv", "mkv")
  put(path.join(a, "Videos"), "Phish 1997-11-22 Hampton.mkv", "mkv")
  put(a, "Loose Show 2001.mp3", "mp3")
  put(path.join(a, "untitled bootleg"), "track01.mp3", "mp3")

  put(path.join(b, "Radiohead 1997.06.28 Glastonbury"), "01.mp3", "mp3")
  put(path.join(b, "Radiohead 1997.06.28 Glastonbury"), "02.mp3", "mp3")
  put(path.join(b, "Sigur Ros - 2008-11-21 - Alexandra Palace"), "01.flac", "flac")
  put(path.join(b, "Phish 1995-12-31 late show"), "set1.mkv", "mkv")
  put(path.join(b, "Pearl Jam - 2000 - Seattle"), "01.mp3", "mp3")
  put(path.join(b, "The Rolling Stones - 1972-07-26 - MSG, New York"), "01.mp3", "mp3")
}

function buildLarge() {
  const root = path.join(ROOT, "source-large")
  const artists = ["Grateful Dead", "Phish", "Pearl Jam", "Radiohead", "Wilco", "Neil Young", "The Who", "Sigur Rós", "Björk", "Bob Dylan"]
  const venues = ["Fillmore, San Francisco", "MSG, New York", "Red Rocks, Morrison", "Royal Albert Hall, London", "Olympia, Paris"]
  for (let i = 0; i < 10_000; i++) {
    const artist = artists[i % artists.length]
    const year = 1965 + (i % 60)
    const month = String((i % 12) + 1).padStart(2, "0")
    const day = String((i % 28) + 1).padStart(2, "0")
    const dir = path.join(root, artist, `${artist} - ${year}-${month}-${day} - ${venues[i % venues.length]} #${i}`)
    put(dir, "01.mp3", "mp3")
  }
}

function hashAll() {
  const out: string[] = []
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      if (name === ".templates") continue
      const p = path.join(dir, name)
      if (statSync(p).isDirectory()) walk(p)
      else out.push(`${createHash("sha256").update(readFileSync(p)).digest("hex")}  ${path.relative(ROOT, p)}`)
    }
  }
  if (existsSync(ROOT)) walk(ROOT)
  process.stdout.write(out.join("\n") + "\n")
}

if (args.has("--hash")) {
  hashAll()
} else {
  if (!FFMPEG) console.warn("ffmpeg not found: writing stub media files (no tags, durations or video frames).")
  buildSmall()
  if (args.has("--large")) buildLarge()
  console.log(`Fixtures ready in ${ROOT}`)
}

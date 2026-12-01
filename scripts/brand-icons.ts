// `pnpm brand:icons` — renders the app's icons from the waveform mark (design/brand/*.svg):
// public/ gets favicon.ico (16/32/48), icon.svg, apple-touch-icon.png, icon-192/512.png and a maskable
// 512; the TV app gets its launcher icon and home-screen banner (tv/app/src/main/res/).
// Run again after changing the mark. Writes only those files.

import { readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import sharp from "sharp"

const root = process.cwd()
const pub = path.join(root, "public")
const mark = await readFile(path.join(root, "design/brand/mark.svg"))
const small = await readFile(path.join(root, "design/brand/mark-small.svg"))
const BACKGROUND = "#0b0b0d" // the app's --background

/** The mark centred on a full-bleed dark square, at `scale` of the side (platforms round the corners). */
async function onSquare(size: number, scale: number): Promise<Buffer> {
  const inner = Math.round(size * scale)
  const art = await sharp(mark, { density: 384 }).resize(inner, inner).png().toBuffer()
  return sharp({ create: { width: size, height: size, channels: 4, background: BACKGROUND } })
    .composite([{ input: art, gravity: "centre" }])
    .png()
    .toBuffer()
}

/** The small mark alone on transparency (favicon sizes). */
const tiny = (size: number) => sharp(small, { density: 384 }).resize(size, size).png().toBuffer()

/** An .ico is a 6-byte header, a 16-byte entry per image, then the images (PNG is allowed inside). */
function ico(images: { size: number; png: Buffer }[]): Buffer {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(images.length, 4)
  let offset = 6 + 16 * images.length
  const entries = images.map(({ size, png }) => {
    const e = Buffer.alloc(16)
    e.writeUInt8(size >= 256 ? 0 : size, 0)
    e.writeUInt8(size >= 256 ? 0 : size, 1)
    e.writeUInt8(0, 2)
    e.writeUInt8(0, 3)
    e.writeUInt16LE(1, 4)
    e.writeUInt16LE(32, 6)
    e.writeUInt32LE(png.length, 8)
    e.writeUInt32LE(offset, 12)
    offset += png.length
    return e
  })
  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)])
}

const sizes = [16, 32, 48]
await writeFile(path.join(pub, "favicon.ico"), ico(await Promise.all(sizes.map(async (size) => ({ size, png: await tiny(size) })))))
await writeFile(path.join(pub, "icon.svg"), small)
await writeFile(path.join(pub, "apple-touch-icon.png"), await onSquare(180, 0.72))
await writeFile(path.join(pub, "icon-192.png"), await onSquare(192, 0.78))
await writeFile(path.join(pub, "icon-512.png"), await onSquare(512, 0.78))
// Maskable: launchers crop to a circle or squircle; keep the mark inside the central 80 % safe zone.
await writeFile(path.join(pub, "icon-maskable-512.png"), await onSquare(512, 0.6))

// Google TV: a 192 px launcher icon and a 320×180 dp banner (640×360 at xhdpi) with the name beside the mark.
const tvRes = path.join(root, "tv/app/src/main/res")
await writeFile(path.join(tvRes, "mipmap-xhdpi/ic_launcher.png"), await onSquare(192, 0.62))
const bannerMark = await sharp(mark, { density: 384 }).resize(150, 150).png().toBuffer()
// The name in the TV app's own font (Figtree), set by Pango from the font file: no system font needed.
const bannerName = await sharp({
  text: {
    text: '<span foreground="#f5f5f7">Concert</span> <span foreground="#e5484d">Vault</span>',
    font: "Figtree ExtraBold",
    fontfile: path.join(root, "tv/app/src/main/res/font/figtree.ttf"),
    rgba: true,
    dpi: 230,
  },
})
  .png()
  .toBuffer()
const name = await sharp(bannerName).metadata()
// Mark and name centred together on the banner.
const markLeft = Math.round((640 - (150 + 26 + (name.width ?? 0))) / 2)
await writeFile(
  path.join(tvRes, "drawable-xhdpi/banner.png"),
  await sharp({ create: { width: 640, height: 360, channels: 4, background: BACKGROUND } })
    .composite([
      { input: bannerMark, left: markLeft, top: 105 },
      { input: bannerName, left: markLeft + 176, top: Math.round(180 - (name.height ?? 0) / 2) },
    ])
    .png()
    .toBuffer(),
)
console.log("Icons written to public/ and the TV app's res/")

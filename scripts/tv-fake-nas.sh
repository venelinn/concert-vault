#!/usr/bin/env bash
# Fake NAS for testing the TV app in the Google TV emulator (spec 005 quickstart, research S10).
#
#   scripts/tv-fake-nas.sh up     build the test library and start Samba on host port 1445
#   scripts/tv-fake-nas.sh ip     print the container's own address (reachable from the emulator too)
#   scripts/tv-fake-nas.sh down   stop and remove the container (the library stays in fixtures/fake-nas)
#
# Library: every case in tests/fixtures/scan-golden/cases.json as real files (short ffmpeg clips),
# share "Concerts" (read-only for the TV user, like the owner's media shares) and "ConcertioTV"
# (read-write: the Concertio folder). Login tv / concerts. Mac File Sharing holds port 445 on the owner's
# Mac, so the emulator reaches this server at 10.0.2.2:1445, or at the container address on 445.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIR="$ROOT/fixtures/fake-nas"
NAME="cv-fake-nas"
PORT="${FAKE_NAS_PORT:-1445}"

build_library() {
  command -v ffmpeg >/dev/null || { echo "ffmpeg is needed" >&2; exit 1; }
  mkdir -p "$DIR/templates" "$DIR/Concerts" "$DIR/ConcertioTV"
  local t="$DIR/templates"
  [ -f "$t/v.mkv" ] || ffmpeg -y -loglevel error -f lavfi -i "testsrc2=size=1280x720:rate=25" -f lavfi -i "sine=f=440" -t 12 -c:v libx264 -preset ultrafast -c:a aac -shortest "$t/v.mkv"
  [ -f "$t/v.mp4" ] || ffmpeg -y -loglevel error -i "$t/v.mkv" -c copy "$t/v.mp4"
  [ -f "$t/v.m2ts" ] || ffmpeg -y -loglevel error -i "$t/v.mkv" -c copy -f mpegts "$t/v.m2ts"
  [ -f "$t/a.flac" ] || ffmpeg -y -loglevel error -f lavfi -i "sine=f=330" -t 8 "$t/a.flac"
  [ -f "$t/a.mp3" ] || ffmpeg -y -loglevel error -f lavfi -i "sine=f=330" -t 8 "$t/a.mp3"
  [ -f "$t/i.jpg" ] || ffmpeg -y -loglevel error -f lavfi -i "testsrc=size=600x900" -frames:v 1 "$t/i.jpg"
  node --input-type=module - "$ROOT/tests/fixtures/scan-golden/cases.json" "$DIR/Concerts" "$t" <<'JS'
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, existsSync } from "node:fs"
import path from "node:path"
const [cases, out, t] = process.argv.slice(2)
const templates = { mkv: "v.mkv", mp4: "v.mp4", m4v: "v.mp4", m2ts: "v.m2ts", flac: "a.flac", mp3: "a.mp3", jpg: "i.jpg", jpeg: "i.jpg", png: "i.jpg" }
let n = 0
for (const c of JSON.parse(readFileSync(cases, "utf8")).cases) {
  for (const f of c.files) {
    const target = path.join(out, f.path)
    mkdirSync(path.dirname(target), { recursive: true })
    if (existsSync(target)) continue
    const ext = path.extname(f.path).slice(1).toLowerCase()
    if (f.text !== undefined) writeFileSync(target, f.text)
    else if (templates[ext]) copyFileSync(path.join(t, templates[ext]), target)
    else writeFileSync(target, "stub")
    n++
  }
}
console.log(`library: ${n} new files in ${out}`)
JS
  # Setlists stored only inside the video (spec 005 Phase 10): an MKV and an MP4 with named chapters.
  chaptered() {
    local target="$1"; shift
    [ -f "$target" ] && return
    mkdir -p "$(dirname "$target")"
    local meta; meta="$(mktemp)"
    { echo ";FFMETADATA1"; local start=0; for title in "$@"; do
        printf '[CHAPTER]\nTIMEBASE=1/1000\nSTART=%d\nEND=%d\ntitle=%s\n' "$start" $((start + 3000)) "$title"; start=$((start + 3000)); done; } > "$meta"
    ffmpeg -y -loglevel error -i "$t/v.mkv" -i "$meta" -map 0 -map_chapters 1 -c copy "$target"
    rm -f "$meta"
  }
  chaptered "$DIR/Concerts/Pink Floyd - 1988 - Delicate Sound of Thunder/Pink Floyd - Delicate Sound of Thunder.mkv" "Shine On You Crazy Diamond" "Learning to Fly" "Sorrow" "Comfortably Numb"
  chaptered "$DIR/Concerts/Queen - 1985-07-13 - Live Aid, Wembley/Queen - Live Aid.mp4" "Bohemian Rhapsody" "Radio Ga Ga" "Hammer to Fall" "We Are the Champions"
  cat > "$DIR/smb.conf" <<'CONF'
[global]
    server string = fake-nas
    security = user
    server min protocol = SMB2
    load printers = no
    printing = bsd
    printcap name = /dev/null
    disable spoolss = yes
    unix charset = UTF-8

[Concerts]
    path = /srv/Concerts
    browseable = yes
    read only = yes
    force user = tv

[ConcertioTV]
    path = /srv/ConcertioTV
    browseable = yes
    read only = no
    force user = tv
CONF
}

case "${1:-}" in
  up)
    build_library
    docker rm -f "$NAME" >/dev/null 2>&1 || true
    docker run -d --name "$NAME" -p "$PORT:445" \
      -e USER=tv -e PASS=concerts \
      -v "$DIR/smb.conf:/etc/samba/smb.conf:ro" \
      -v "$DIR/Concerts:/srv/Concerts" \
      -v "$DIR/ConcertioTV:/srv/ConcertioTV" \
      dockurr/samba >/dev/null
    echo "fake NAS up: emulator → 10.0.2.2:$PORT (or $("$0" ip):445), login tv / concerts, shares Concerts (ro) and ConcertioTV (rw)"
    ;;
  ip) docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' "$NAME" ;;
  down) docker rm -f "$NAME" >/dev/null && echo "fake NAS down" ;;
  *) echo "usage: $0 up|ip|down" >&2; exit 2 ;;
esac

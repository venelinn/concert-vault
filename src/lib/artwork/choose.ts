// Pure artwork selection (data-model.md "Automatic poster", FR-033). No I/O — unit-tested.

export type ArtworkOrigin = "folder" | "embedded" | "video_frame" | "online" | "manual"
export type Role = "poster" | "backdrop" | "logo"

export type ArtworkRef = {
  id: string
  concert_id: string | null
  artist_key: string | null
  origin: ArtworkOrigin
  role: Role
  rank: number
}

/**
 * Precedence (FR-033 as amended): a concert poster always prefers ITS OWN artwork — owner's manual →
 * sidecar/folder images → official online cover → embedded cover → a frame from its video — and
 * only then the band's images (manual, online), then the generated poster. (Band photos represent
 * a band group card, not each of its concerts.) Backdrops differ in one step: a band backdrop comes
 * before a video frame (FR-071).
 */
const CONCERT_ORDER: ArtworkOrigin[] = ["manual", "folder", "online", "embedded", "video_frame"]
const ARTIST_ORDER: ArtworkOrigin[] = ["manual", "online"]
const LAST_RESORT: ArtworkOrigin[] = []

function best(rows: ArtworkRef[], role: Role, owner: "concert" | "artist" | "last"): ArtworkRef | null {
  const order = owner === "concert" ? CONCERT_ORDER : owner === "artist" ? ARTIST_ORDER : LAST_RESORT
  const candidates = rows
    .filter((r) => r.role === role && (owner === "artist" ? r.artist_key !== null : r.concert_id !== null))
    .filter((r) => order.includes(r.origin))
    .sort((a, b) => order.indexOf(a.origin) - order.indexOf(b.origin) || a.rank - b.rank)
  return candidates[0] ?? null
}

/**
 * Resolves a concert's poster or backdrop: the owner's choice (if it still exists and belongs to
 * this concert or its artist) → concert artwork → artist artwork → null (generated poster).
 * Backdrops fall back to the chosen poster image.
 */
export function chooseArtwork(
  rows: ArtworkRef[],
  role: "poster" | "backdrop",
  chosenId: string | null,
  concertId: string,
  artistKey: string | null,
): ArtworkRef | null {
  const owned = rows.filter((r) => r.concert_id === concertId || (artistKey !== null && r.artist_key === artistKey))
  const chosen = chosenId ? owned.find((r) => r.id === chosenId && r.role === role) : undefined
  if (chosen) return chosen
  // Backdrops: a band backdrop (yours, or online such as an HD fanart.tv background) beats a random
  // frame from the video, but not the concert's own sidecar, embedded or online backdrop.
  if (role === "backdrop") {
    const own = best(owned.filter((r) => r.origin !== "video_frame"), role, "concert")
    const pick = own ?? best(owned, role, "artist") ?? best(owned, role, "concert")
    if (pick) return pick
    return chooseArtwork(rows, "poster", null, concertId, artistKey)
  }
  const found = best(owned, role, "concert") ?? best(owned, role, "artist") ?? best(owned, role, "last")
  if (found || role === "poster") return found
  return chooseArtwork(rows, "poster", null, concertId, artistKey)
}

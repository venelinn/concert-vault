// How resolution is shown: three tiers, 4K · HD · SD (Full HD and 720p both read as HD). The stored
// measurement keeps "Full HD" apart; only labels, colours and Stats group them. Colours match the
// Stats "Picture quality" chart: 4K = chart-1 (blue), HD = chart-3 (green), SD = chart-4 (amber).

export type ResolutionTier = "4K" | "HD" | "SD"
export type ResolutionTone = "uhd" | "hd" | "sd"

export function resolutionTier(resolution: string | null | undefined): ResolutionTier | undefined {
  if (resolution === "4K") return "4K"
  if (resolution === "Full HD" || resolution === "HD") return "HD"
  if (resolution === "SD") return "SD"
  return undefined
}

const TONES: Record<ResolutionTier, ResolutionTone> = { "4K": "uhd", HD: "hd", SD: "sd" }

export function resolutionTone(resolution: string | null | undefined): ResolutionTone | undefined {
  const tier = resolutionTier(resolution)
  return tier ? TONES[tier] : undefined
}

// Turns a raw biography (TheAudioDB / Wikipedia) into readable paragraphs. Sources mix blank-line,
// single-newline and no paragraph breaks; very long paragraphs are split every few sentences.

const SENTENCE_END = /(?<=[.!?]["”’)]?)\s+(?=["“‘(]?[A-Z0-9])/

/** Splits on sentence ends, keeping common abbreviations ("St.", "Mr.", "U.S.") intact. */
function sentences(text: string): string[] {
  const parts = text.split(SENTENCE_END)
  const out: string[] = []
  for (const part of parts) {
    const prev = out[out.length - 1]
    if (prev && /\b(?:St|Mr|Mrs|Ms|Dr|Jr|Sr|vs|No|Vol|[A-Z])\.$/.test(prev)) out[out.length - 1] = `${prev} ${part}`
    else out.push(part)
  }
  return out
}

export function bioParagraphs(text: string | null, maxChars = 550): string[] {
  if (!text) return []
  const raw = text
    .replace(/\r\n?/g, "\n")
    .split(/\n+/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean)
  const out: string[] = []
  for (const para of raw) {
    if (para.length <= maxChars) {
      out.push(para)
      continue
    }
    let chunk = ""
    for (const s of sentences(para)) {
      if (chunk && chunk.length + s.length + 1 > maxChars) {
        out.push(chunk)
        chunk = s
      } else chunk = chunk ? `${chunk} ${s}` : s
    }
    if (chunk) out.push(chunk)
  }
  return out
}

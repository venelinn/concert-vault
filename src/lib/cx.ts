// Conditional class names (frontend-rules → CSS Modules: never concatenate strings by hand).
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ")
}

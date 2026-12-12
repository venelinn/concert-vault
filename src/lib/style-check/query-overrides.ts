// Finds declarations that re-set a property inside a `@media` / `@container` block when the
// same selector already sets it outside one. The rule (frontend-rules, css-styling "Responsive"):
// declare the property once reading a `--_` variable with its default as the fallback, and
// change only the variable inside the query.
//
//   gap: var(--_nav-gap, var(--spacing-2));
//   @media (width >= 62rem) { --_nav-gap: var(--spacing-6); }
//
// Not reported: a property that is set only inside a query (nothing is overridden), and `--`
// custom properties. A plain text scan, not a Sass parser: selectors are compared as written,
// so a base rule spelled `.nav__link` and an override nested as `&__link` are not matched up.

export type QueryOverride = {
  line: number
  selector: string
  property: string
  query: string
}

/** Blank out comments, keeping line numbers. */
function withoutComments(source: string): string {
  const blank = (text: string) => text.replace(/[^\n]/g, " ")
  return source
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/(^|[^:])\/\/.*$/gm, (match, before: string) => before + blank(match.slice(before.length)))
}

const isQuery = (head: string) => head.startsWith("@media") || head.startsWith("@container")

export function findQueryOverrides(source: string): QueryOverride[] {
  const text = withoutComments(source)
  const stack: string[] = []
  // "selector path|property" -> where it is declared, in or out of a query.
  const seen = new Map<string, { base: boolean; inQuery: QueryOverride[] }>()
  let buffer = ""
  let line = 1
  let parens = 0
  let interpolation = 0

  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (char === "\n") line++
    if (text.startsWith("#{", i)) {
      interpolation++
      buffer += "#{"
      i++
      continue
    }
    if (char === "}" && interpolation > 0) {
      interpolation--
      buffer += char
      continue
    }
    if (char === "(") parens++
    if (char === ")") parens--

    if (char === "{" && parens === 0) {
      stack.push(buffer.replace(/\s+/g, " ").trim())
      buffer = ""
    } else if (char === "}" && parens === 0) {
      stack.pop()
      buffer = ""
    } else if (char === ";" && parens === 0) {
      const declaration = buffer.replace(/\s+/g, " ").trim()
      buffer = ""
      const match = /^([a-zA-Z_-][\w-]*)\s*:\s*.+$/.exec(declaration)
      if (!match || declaration.startsWith("@") || declaration.startsWith("$")) continue
      const property = match[1]
      if (property.startsWith("--")) continue
      const queries = stack.filter(isQuery)
      const selector = stack.filter((head) => !head.startsWith("@")).join(" ")
      const key = `${selector}|${property}`
      const entry = seen.get(key) ?? { base: false, inQuery: [] }
      if (queries.length === 0) entry.base = true
      else entry.inQuery.push({ line, selector, property, query: queries[queries.length - 1] })
      seen.set(key, entry)
    } else {
      buffer += char
    }
  }

  return [...seen.values()]
    .filter((entry) => entry.base)
    .flatMap((entry) => entry.inQuery)
    .sort((a, b) => a.line - b.line)
}

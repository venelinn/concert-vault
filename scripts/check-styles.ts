// `pnpm lint:styles` — fails when a stylesheet re-sets a property inside a `@media` or
// `@container` block instead of swapping a `--_` variable (see
// src/lib/style-check/query-overrides.ts for the rule and what it leaves alone).

import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import { findQueryOverrides } from "../src/lib/style-check/query-overrides.ts"

const root = path.join(process.cwd(), "src")
const entries = await readdir(root, { recursive: true })
const files = entries.filter((name) => name.endsWith(".scss")).sort()

let count = 0
for (const file of files) {
  const overrides = findQueryOverrides(await readFile(path.join(root, file), "utf8"))
  for (const o of overrides) {
    count++
    console.error(`src/${file}:${o.line}  ${o.selector} { ${o.property} } is set again inside ${o.query}`)
  }
}

if (count > 0) {
  console.error(
    `\n${count} override${count === 1 ? "" : "s"}. Declare the property once with a --_ variable ` +
      "(default in the var() fallback) and set only the variable inside the query.",
  )
  process.exit(1)
}
console.log(`${files.length} stylesheets: no property is re-set inside a media or container query.`)

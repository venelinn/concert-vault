import assert from "node:assert/strict"
import { test } from "node:test"
import { findQueryOverrides } from "../../src/lib/style-check/query-overrides.ts"

test("a property set again inside a media query is reported", () => {
  const found = findQueryOverrides(`
.nav {
  gap: var(--spacing-2);

  @media (width >= 62rem) {
    gap: var(--spacing-6);
  }
}`)
  assert.deepEqual(found, [{ line: 6, selector: ".nav", property: "gap", query: "@media (width >= 62rem)" }])
})

test("swapping a private variable is the accepted form", () => {
  assert.deepEqual(
    findQueryOverrides(`
.nav {
  gap: var(--_nav-gap, var(--spacing-2));

  @media (width >= 62rem) {
    --_nav-gap: var(--spacing-6);
  }
}`),
    [],
  )
})

test("a property that exists only inside the query overrides nothing", () => {
  assert.deepEqual(
    findQueryOverrides(`
.nav {
  display: flex;

  @media (width >= 62rem) {
    position: sticky;
  }
}`),
    [],
  )
})

test("nested elements, container queries and a query that wraps the selector", () => {
  const found = findQueryOverrides(`
.table {
  &__end {
    text-align: end; // right edge
  }

  @container (width < 720px) {
    &__end {
      text-align: start;
    }
  }

  @media (forced-colors: active) {
    &__end {
      /* text-align: center; */
      color: CanvasText;
    }
  }
}`)
  assert.deepEqual(
    found.map((o) => [o.line, o.selector, o.property]),
    [[9, ".table &__end", "text-align"]],
  )
})

test("interpolation and parentheses do not break the scan", () => {
  assert.deepEqual(
    findQueryOverrides(`
.a {
  inline-size: calc(100% - #{$gap});
  &:not(#{&}--wide) { color: red; }
  @media (min-width: map.get($bp, "md")) { inline-size: 50%; }
}`).map((o) => o.property),
    ["inline-size"],
  )
})

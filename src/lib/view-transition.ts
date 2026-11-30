// Poster → concert backdrop morph (T065, guide `same-document-transitions`). Progressive
// enhancement: without View Transitions (or with reduced motion) links navigate normally.
//
// Only two elements ever carry the shared name: the clicked poster (marked before the old snapshot)
// and the new page's backdrop (marked by `markViewReady` after the new page has rendered).

type Router = { push: (href: string, options?: { scroll?: boolean }) => void }

const NAME_ATTR = "data-vt-concert"
let resolveReady: (() => void) | null = null

function supported(): boolean {
  return typeof document !== "undefined" && "startViewTransition" in document && !window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

/** Returns true when it handled the navigation (the caller then prevents the default click). */
export function navigateWithMorph(router: Router, href: string, source: HTMLElement): boolean {
  if (!supported()) return false
  source.setAttribute(NAME_ATTR, "source")
  const transition = document.startViewTransition(
    () =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(() => done(), 1500) // never freeze the page if the target never mounts
        const done = () => {
          clearTimeout(timer)
          resolveReady = null
          source.removeAttribute(NAME_ATTR)
          resolve()
        }
        resolveReady = done
        router.push(href)
      }),
  )
  transition.finished.finally(() => {
    document.documentElement.removeAttribute(NAME_ATTR)
    source.removeAttribute(NAME_ATTR)
    document.getElementById("concert-title")?.focus({ preventScroll: true })
  })
  return true
}

/** Called by the concert page once it has rendered: names its backdrop and lets the morph run. */
export function markViewReady(): void {
  if (!resolveReady) return
  document.documentElement.setAttribute(NAME_ATTR, "target")
  resolveReady()
}

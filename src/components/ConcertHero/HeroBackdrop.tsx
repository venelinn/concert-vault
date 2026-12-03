"use client"

import { useEffect, useRef, useState } from "react"

type HeroBackdropProps = { src: string; className: string }

// The concert backdrop fades in once it has loaded (first in the hero's entrance order); until then
// the hero is plain black. Also after a poster → backdrop morph: the poster grows and dissolves into
// the black hero, then the backdrop fades in.
export function HeroBackdrop({ src, className }: HeroBackdropProps) {
  const ref = useRef<HTMLImageElement>(null)
  const [loaded, setLoaded] = useState(false)

  // A server-rendered image can finish before hydration attaches onLoad.
  useEffect(() => {
    if (ref.current?.complete) setLoaded(true)
  }, [])

  return (
    <img
      ref={ref}
      className={className}
      src={src}
      alt=""
      fetchPriority="high"
      decoding="async"
      data-loaded={String(loaded)}
      onLoad={() => setLoaded(true)}
      onError={() => setLoaded(true)}
    />
  )
}

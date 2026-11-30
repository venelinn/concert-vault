// The app's icons and manifest (files in public/, made by `pnpm brand:icons`), shared by the local
// layout and the published copy's layout. The colour is the --background token (browser chrome
// can't read CSS variables).

import type { Metadata, Viewport } from "next"

export const BRAND_METADATA: Pick<Metadata, "icons" | "manifest"> = {
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: "/apple-touch-icon.png",
  },
  manifest: "/manifest.webmanifest",
}

export const BRAND_VIEWPORT: Viewport = { themeColor: "#0b0b0d", colorScheme: "dark" }

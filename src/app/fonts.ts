import localFont from "next/font/local"

// Urbanist (OFL-1.1), served from this app: no font requests to Google or anyone else (constitution I).
// Variable weight, Latin and Latin Extended; the system stack in tokens.scss stays as the fallback.
export const urbanist = localFont({
  src: [
    { path: "../../node_modules/@fontsource-variable/urbanist/files/urbanist-latin-wght-normal.woff2", weight: "100 900", style: "normal" },
    { path: "../../node_modules/@fontsource-variable/urbanist/files/urbanist-latin-ext-wght-normal.woff2", weight: "100 900", style: "normal" },
    { path: "../../node_modules/@fontsource-variable/urbanist/files/urbanist-latin-wght-italic.woff2", weight: "100 900", style: "italic" },
  ],
  variable: "--font-urbanist",
  display: "swap",
})

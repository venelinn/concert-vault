import type { NextConfig } from "next"
import path from "node:path"
import createNextIntlPlugin from "next-intl/plugin"

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts")

// `CONCERT_VAULT_PUBLISH=1` builds the read-only static copy (FR-058, research R19): only
// `*.publish.tsx` files become routes, and the output is plain HTML/JS for Netlify.
const publish = process.env.CONCERT_VAULT_PUBLISH === "1"

const nextConfig: NextConfig = {
  // Native/large server-only packages stay outside the bundle (research R1, R3, R11).
  serverExternalPackages: ["sharp", "music-metadata"],
  sassOptions: {
    // Lets modules `@use "styles/typo-mixins" as typo;` (frontend-rules → File Structure).
    loadPaths: [path.join(process.cwd(), "src")],
  },
  poweredByHeader: false,
  ...(publish ? { output: "export" as const, distDir: "publish/out", pageExtensions: ["publish.tsx", "publish.ts"], images: { unoptimized: true } } : {}),
}

export default withNextIntl(nextConfig)

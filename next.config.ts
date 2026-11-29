import type { NextConfig } from "next"
import path from "node:path"
import createNextIntlPlugin from "next-intl/plugin"

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts")

const nextConfig: NextConfig = {
  // Native/large server-only packages stay outside the bundle (research R1, R3, R11).
  serverExternalPackages: ["sharp", "music-metadata"],
  sassOptions: {
    // Lets modules `@use "styles/typo-mixins" as typo;` (frontend-rules → File Structure).
    loadPaths: [path.join(process.cwd(), "src")],
  },
  poweredByHeader: false,
}

export default withNextIntl(nextConfig)

import type { NextConfig } from "next"
import { hostname } from "node:os"
import path from "node:path"
import createNextIntlPlugin from "next-intl/plugin"
import { lanAddresses } from "./src/lib/tv/addresses.ts"
import { UPLOAD_BODY_LIMIT } from "./src/lib/upload-limits.ts"

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts")

// `CONCERT_VAULT_PUBLISH=1` builds the read-only static copy (FR-058, research R19): only
// `*.publish.tsx` files become routes, and the output is plain HTML/JS for Netlify.
const publish = process.env.CONCERT_VAULT_PUBLISH === "1"

// `pnpm dev:lan` (server.ts): the owner's laptops open the dev server by this Mac's address or its
// Bonjour name, so the dev assets and hot reload must answer those hostnames too.
const lanHosts =
  process.env.CONCERT_VAULT_LAN === "1"
    ? [...lanAddresses(0).map((a) => a.replace(/:0$/, "")), hostname().replace(/\.local$/, "") + ".local"]
    : []

const nextConfig: NextConfig = {
  // Native/large server-only packages stay outside the bundle (research R1, R3, R11).
  serverExternalPackages: ["sharp", "music-metadata"],
  sassOptions: {
    // Lets modules `@use "styles/typo-mixins" as typo;` (frontend-rules → File Structure).
    loadPaths: [path.join(process.cwd(), "src")],
  },
  poweredByHeader: false,
  ...(lanHosts.length ? { allowedDevOrigins: lanHosts } : {}),
  // Server action uploads (artwork, backup import): see src/lib/upload-limits.ts.
  experimental: { serverActions: { bodySizeLimit: UPLOAD_BODY_LIMIT } },
  // Stats and Sources moved under Settings; old links keep working (not in the static publish build).
  ...(publish
    ? {}
    : {
        redirects: async () => [
          { source: "/stats", destination: "/settings/stats", permanent: false },
          { source: "/sources", destination: "/settings/sources", permanent: false },
          { source: "/settings/stats/backdrops", destination: "/settings/online#backdrops", permanent: false },
        ],
      }),
  ...(publish ? { output: "export" as const, distDir: "publish/out", typescript: { tsconfigPath: "tsconfig.publish.json" }, pageExtensions: ["publish.tsx", "publish.ts"], images: { unoptimized: true } } : {}),
}

export default withNextIntl(nextConfig)

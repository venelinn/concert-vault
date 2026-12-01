import nextVitals from "eslint-config-next/core-web-vitals"
import nextTs from "eslint-config-next/typescript"

const config = [
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Artwork is pre-resized to WebP and served from the local cache by /art/[id]/[size]
      // (research R11); next/image would optimize it a second time.
      "@next/next/no-img-element": "off",
    },
  },
  {
    ignores: [".next/**", "node_modules/**", "tv/**", "data/**", "fixtures/**", "publish/**", ".specify/**", ".claude/**", "next-env.d.ts"],
  },
]

export default config

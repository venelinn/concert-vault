import type { Metadata } from "next"
import type { ReactNode } from "react"
import { NextIntlClientProvider } from "next-intl"
import { getTranslations } from "next-intl/server"
import { PicksCount } from "@/components/PicksCount"
import { SkipLink } from "@/components/SkipLink"
import { Suspense } from "react"
import { TopBar } from "@/components/TopBar"
import { TopBarSearch } from "@/components/TopBarSearch"
import { BRAND_METADATA, BRAND_VIEWPORT } from "@/lib/brand"
import { urbanist } from "./fonts"
import "@/styles/globals.scss"
import styles from "./layout.module.scss"

// Root layout of the published read-only copy (FR-061): no Sources / Settings, never indexed.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("App")
  return { title: { default: t("name"), template: `%s · ${t("name")}` }, description: t("description"), robots: { index: false, follow: false }, ...BRAND_METADATA }
}

export const viewport = BRAND_VIEWPORT

export default function PublishedLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={urbanist.variable}>
      <body>
        <NextIntlClientProvider>
          <SkipLink />
          <TopBar
            items={["home", "catalog", "guide"]}
            actions={
              <>
                <Suspense>
                  <TopBarSearch />
                </Suspense>
                <PicksCount />
              </>
            }
          />
          <main id="content" tabIndex={-1} className={styles.main}>{children}</main>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}

import type { Metadata } from "next"
import type { ReactNode } from "react"
import { NextIntlClientProvider } from "next-intl"
import { getTranslations } from "next-intl/server"
import { SkipLink } from "@/components/SkipLink"
import { Suspense } from "react"
import { TopBar } from "@/components/TopBar"
import { TopBarSearch } from "@/components/TopBarSearch"
import { reviewCount } from "@/lib/db/chapter-review"
import { getDb } from "@/lib/db/connection"
import { openGroupCount } from "@/lib/duplicates/queries"
import { BRAND_METADATA, BRAND_VIEWPORT } from "@/lib/brand"
import "@/styles/globals.scss"
import styles from "./layout.module.scss"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("App")
  return { title: { default: t("name"), template: `%s · ${t("name")}` }, description: t("description"), ...BRAND_METADATA }
}

export const viewport = BRAND_VIEWPORT

type RootLayoutProps = { children: ReactNode }

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en">
      <body>
        <NextIntlClientProvider>
          <SkipLink />
          <TopBar
            items={["home", "catalog", "myList", "duplicates", "settings"]}
            duplicates={openGroupCount(getDb())}
            reviews={reviewCount(getDb())}
            actions={
              <Suspense>
                <TopBarSearch />
              </Suspense>
            }
          />
          <main id="content" tabIndex={-1} className={styles.main}>{children}</main>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}

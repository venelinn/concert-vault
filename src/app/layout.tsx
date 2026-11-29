import type { Metadata } from "next"
import type { ReactNode } from "react"
import { NextIntlClientProvider } from "next-intl"
import { getTranslations } from "next-intl/server"
import { Suspense } from "react"
import { TopBar } from "@/components/TopBar"
import { TopBarSearch } from "@/components/TopBarSearch"
import "@/styles/globals.scss"
import styles from "./layout.module.scss"

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("App")
  return { title: { default: t("name"), template: `%s · ${t("name")}` }, description: t("description") }
}

type RootLayoutProps = { children: ReactNode }

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en">
      <body>
        <NextIntlClientProvider>
          <TopBar
            actions={
              <Suspense>
                <TopBarSearch />
              </Suspense>
            }
          />
          <main className={styles.main}>{children}</main>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}

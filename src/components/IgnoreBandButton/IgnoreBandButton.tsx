"use client"

import { EyeOff } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useTransition } from "react"
import { ignoreBand } from "@/actions/bands"
import { Button } from "@/components/ui/Button"

type IgnoreBandButtonProps = {
  artistKey: string
  name: string
}

// In the list of concerts missing band info: "this isn't a band to look up" (home videos, a school
// show). The name leaves the list and is never looked up; finding the band in Fix details undoes it.
export function IgnoreBandButton({ artistKey, name }: IgnoreBandButtonProps) {
  const t = useTranslations("Catalog")
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  return (
    <Button
      icon={EyeOff}
      label={t("ignoreBand")}
      ariaLabel={t("ignoreBandNamed", { name })}
      variant="ghost"
      size="sm"
      loading={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await ignoreBand({ artistKey })
          if (result.ok) router.refresh()
        })
      }
    />
  )
}

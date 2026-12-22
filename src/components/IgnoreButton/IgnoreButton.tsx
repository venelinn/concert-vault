"use client"

import { Eye, EyeOff } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useTransition } from "react"
import { ignoreBand } from "@/actions/bands"
import { ignoreMissing } from "@/actions/missing"
import { Button } from "@/components/ui/Button"

type IgnoreButtonProps = {
  /** A band (missing band info: the name isn't a band to look up) or one concert's missing detail. */
  target: { band: string } | { concertId: string; field: string }
  /** Who or what, for the screen-reader label. */
  name: string
  /** In the list of ignored ones: Stop ignoring. */
  undo?: boolean
}

// In a catalog list of concerts missing a detail (linked from Stats): "this one has none, stop counting
// it" (a home video has no venue, a bootleg no poster). It leaves the list and Stats; the list of
// ignored ones offers Stop ignoring.
export function IgnoreButton({ target, name, undo = false }: IgnoreButtonProps) {
  const t = useTranslations("Catalog")
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const band = "band" in target
  return (
    <Button
      icon={undo ? Eye : EyeOff}
      label={t(undo ? "unignore" : "ignore")}
      ariaLabel={undo ? t("unignoreNamed", { name }) : t(band ? "ignoreBandNamed" : "ignoreNamed", { name })}
      variant="ghost"
      size="sm"
      loading={pending}
      onClick={() =>
        startTransition(async () => {
          const result = band ? await ignoreBand({ artistKey: target.band, ignore: !undo }) : await ignoreMissing({ concertId: target.concertId, field: target.field, ignore: !undo })
          if (result.ok) router.refresh()
        })
      }
    />
  )
}

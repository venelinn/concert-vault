import { GalleryVerticalEnd } from "lucide-react"
import { useTranslations } from "next-intl"
import { Button } from "@/components/ui/Button"
import { Tooltip } from "@/components/ui/Tooltip"

type MoreFromArtistButtonProps = {
  artist: string
  /** The artist's page (only their concerts). */
  href: string
}

// "More from <artist>" next to My list on a concert page: opens the artist's page.
export function MoreFromArtistButton({ artist, href }: MoreFromArtistButtonProps) {
  const t = useTranslations("Concert")
  const label = t("moreFrom", { artist })
  return (
    <Tooltip label={label}>
      <Button icon={GalleryVerticalEnd} ariaLabel={label} variant="dark" isRounded href={href} />
    </Tooltip>
  )
}

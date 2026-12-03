import { redirect } from "next/navigation"

// Settings opens on Stats (first in its menu).
export default function SettingsPage() {
  redirect("/settings/stats")
}

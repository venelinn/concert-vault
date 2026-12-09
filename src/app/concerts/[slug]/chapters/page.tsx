import { redirect } from "next/navigation"

type ChaptersPageProps = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }

// The Chapters page for a concert lives in Settings (beside its menu); old links land there.
export default async function ChaptersRedirect({ params, searchParams }: ChaptersPageProps) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(await searchParams)) if (typeof value === "string") query.set(key, value)
  const suffix = query.size ? `?${query}` : ""
  redirect(`/settings/chapters/${encodeURIComponent((await params).slug)}${suffix}`)
}

import { redirect } from "next/navigation";

export default async function SitePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ org?: string }> }) {
  redirect(`/sites/${(await params).id}/details?org=${(await searchParams).org ?? ""}`);
}

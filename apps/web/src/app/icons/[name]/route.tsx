import { ImageResponse } from "next/og";
import { brandIcon } from "@/lib/brand-icon";

// The icons the web app manifest lists. "maskable" is drawn smaller so Android's crop never cuts the letter.
const ICONS: Record<string, { px: number; scale: number }> = {
  "192": { px: 192, scale: 1 },
  "512": { px: 512, scale: 1 },
  "maskable-512": { px: 512, scale: 0.7 }
};

export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(ICONS).map((name) => ({ name }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const icon = ICONS[(await params).name];
  if (!icon) return new Response(null, { status: 404 });
  return new ImageResponse(brandIcon(icon.px, { scale: icon.scale }), { width: icon.px, height: icon.px });
}

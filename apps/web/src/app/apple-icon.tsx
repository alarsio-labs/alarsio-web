import { ImageResponse } from "next/og";
import { brandIcon } from "@/lib/brand-icon";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// The iPhone Home Screen icon (apple-touch-icon). Square and opaque: iOS adds the rounded corners.
export default function AppleIcon() {
  return new ImageResponse(brandIcon(180), size);
}

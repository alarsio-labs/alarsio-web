// The app icon artwork, drawn at any size: the white mark on navy (docs/DESIGN.md). One drawing
// for the tab icon, the iPhone Home Screen icon and the manifest icons, so they cannot drift apart.

import { BrandMark } from "./brand-mark";

type Options = {
  /** Round the corners (the tab icon). The Home Screen icon stays square: iOS rounds it itself. */
  rounded?: boolean;
  /** Shrink the mark to fit the safe zone of a maskable icon, which the OS crops. */
  scale?: number;
};

export function brandIcon(px: number, { rounded = false, scale = 1 }: Options = {}) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#18212A",
        color: "#F5F5F0",
        borderRadius: rounded ? (px / 64) * 14 : 0
      }}
    >
      <BrandMark size={px * 0.72 * scale} />
    </div>
  );
}

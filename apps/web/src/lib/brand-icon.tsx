// The app icon artwork, drawn at any size: a cream "A" on loam with the red rule from the
// wordmark (docs/DESIGN.md). One drawing for the tab icon, the iPhone Home Screen icon and
// the manifest icons, so they cannot drift apart.

const LOAM = "#241A12";
const CREAM = "#E7E2D8";
const RED = "#EF493C";

type Options = {
  /** Round the corners (the tab icon). The Home Screen icon stays square: iOS rounds it itself. */
  rounded?: boolean;
  /** Shrink the letter to fit the safe zone of a maskable icon, which the OS crops. */
  scale?: number;
};

export function brandIcon(px: number, { rounded = false, scale = 1 }: Options = {}) {
  const u = (px / 64) * scale;
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        background: LOAM,
        color: CREAM,
        borderRadius: rounded ? (px / 64) * 14 : 0
      }}
    >
      <div style={{ fontSize: 42 * u, fontWeight: 900, lineHeight: 1 }}>A</div>
      <div style={{ width: 26 * u, height: 5 * u, background: RED, marginTop: 4 * u }} />
    </div>
  );
}

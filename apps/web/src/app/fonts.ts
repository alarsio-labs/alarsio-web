import { Anton, Martian_Mono, Noto_Sans_Devanagari } from "next/font/google";

// Hindi text, set on <html>. A variable font, so no weight list. Not preloaded and listed after
// Inter, so a browser downloads it only when a page shows Devanagari letters.
export const devanagari = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-devanagari", display: "swap", preload: false });

// The v2 display and label fonts (docs/DESIGN.md), self-hosted at build time.
// Shared by the landing page; Inter comes from the root layout.
export const anton = Anton({ weight: "400", subsets: ["latin"], variable: "--font-anton", display: "swap" });
export const mono = Martian_Mono({ weight: "400", subsets: ["latin"], variable: "--font-mono", display: "swap" });

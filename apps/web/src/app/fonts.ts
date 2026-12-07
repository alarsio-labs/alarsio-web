import { Anton, Archivo, Bricolage_Grotesque, Instrument_Sans, Martian_Mono, Noto_Sans_Devanagari } from "next/font/google";

// Hindi in the signed-in app. A variable font, so no weight list. Not preloaded and listed after
// Inter, so a browser downloads it only when a page shows Devanagari letters.
export const devanagari = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-devanagari", display: "swap", preload: false });

// The v2 display and label fonts (docs/DESIGN.md), self-hosted at build time.
// Shared by the landing page; Inter comes from the root layout.
export const anton = Anton({ weight: "400", subsets: ["latin"], variable: "--font-anton", display: "swap" });
export const mono = Martian_Mono({ weight: "400", subsets: ["latin"], variable: "--font-mono", display: "swap" });

// The sign-in pages (docs/DESIGN.md section 2b, v3): Bricolage Grotesque titles, Instrument Sans
// text, and the wordmark in Archivo at its widest (125%).
// All three are variable fonts, loaded whole: a list of weights for a variable font breaks the
// Turbopack production build ("next/font/google queries have exactly one entry").
export const bricolage = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-auth-display", display: "swap" });
export const instrument = Instrument_Sans({ subsets: ["latin"], variable: "--font-auth-body", display: "swap" });
export const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-auth-brand", display: "swap" });

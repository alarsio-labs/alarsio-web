// The public pages that also exist in Hindi, under /hi. Every other public page is English only.
export const TRANSLATED = ["/", "/pricing", "/download", "/contact"];

export const isHindi = (path: string) => path === "/hi" || path.startsWith("/hi/");

export const hiPath = (path: string) => (path === "/" ? "/hi" : `/hi${path}`);

export const enPath = (path: string) => (path === "/hi" ? "/" : path.replace(/^\/hi/, ""));

/** Where the language switch goes: the same page in the other language, else the Hindi home page. */
export function otherLanguage(path: string): { href: string; label: string; lang: "en-IN" | "hi-IN" } {
  if (isHindi(path)) return { href: enPath(path), label: "English", lang: "en-IN" };
  return { href: TRANSLATED.includes(path) ? hiPath(path) : "/hi", label: "हिंदी", lang: "hi-IN" };
}

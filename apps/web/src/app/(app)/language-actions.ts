"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { LANG_COOKIE, parseLang } from "@/lib/i18n";

const ONE_YEAR = 60 * 60 * 24 * 365;

// Saves the language choice in a cookie of this browser. It is a display choice, not a record:
// no table, no column, nothing about the person (docs/DESIGN.md, Language).
export async function setLanguage(value: string): Promise<void> {
  const lang = parseLang(value);
  if (!lang) return;
  (await cookies()).set(LANG_COOKIE, lang, { maxAge: ONE_YEAR, path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production" });
  revalidatePath("/", "layout");
}

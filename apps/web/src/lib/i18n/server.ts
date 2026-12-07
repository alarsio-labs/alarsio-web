import { cookies, headers } from "next/headers";
import { LANG_COOKIE, langFromHeader, parseLang, t, type Key, type Lang, type Vars } from "./index";

/** The language of this request: the saved cookie, else the browser's language, else English. */
export async function getLang(): Promise<Lang> {
  const saved = parseLang((await cookies()).get(LANG_COOKIE)?.value);
  return saved ?? langFromHeader((await headers()).get("accept-language"));
}

/** `t` bound to this request's language, for Server Components. */
export async function getT(): Promise<(key: Key, vars?: Vars) => string> {
  const lang = await getLang();
  return (key, vars) => t(lang, key, vars);
}

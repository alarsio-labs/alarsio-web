import { createElement } from "react";
import { statusLabel, t } from "@/lib/i18n";

// The static renderer here calls components as plain functions, where a hook cannot run. A test that
// draws a component using lang-provider mocks that module with this English version:
//   vi.mock("@/components/app/lang-provider", () => import("@/test-support/lang-mock"));
export const useLang = () => "en" as const;
export const useT = () => (key: Parameters<typeof t>[1], vars?: Parameters<typeof t>[2]) => t("en", key, vars);
export const useStatusLabel = () => (word: string) => statusLabel("en", word);
export const LoadingLabel = () => createElement("span", { className: "sr-only" }, t("en", "loading"));

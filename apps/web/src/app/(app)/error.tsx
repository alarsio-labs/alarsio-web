"use client";

import { Button, ButtonLink } from "@/components/app/button";
import { useT } from "@/components/app/lang-provider";
import { PageHead } from "@/components/app/page-head";

// A signed-in page threw while rendering. The top bar and the tabs stay, so the person can try again
// or move on. The message is never shown: it can hold internal detail, and the server records it.
export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT();
  return (
    <main className="mx-auto grid max-w-3xl gap-6 px-4 py-8 sm:py-10">
      <PageHead eyebrow={t("error.note")} title={t("error.title")} />
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => reset()}>{t("error.retry")}</Button>
        <ButtonLink href="/dashboard" variant="secondary">{t("error.back")}</ButtonLink>
      </div>
    </main>
  );
}

"use client";

import { useActionState } from "react";
import { NAME_MAX } from "@/lib/profile-name";
import type { NameState } from "@/app/(app)/account-actions";
import { useT } from "./lang-provider";

type Action = (prev: NameState, form: FormData) => Promise<NameState>;

const IDLE: NameState = { status: "idle" };

// "Your name" in the account menu. The team sees this name on sites, invites and reviews.
export function NameForm({ name, action }: { name: string | null; action: Action }) {
  const t = useT();
  const [state, formAction, pending] = useActionState(action, IDLE);
  const note = state.status === "error" ? state.message : state.status === "saved" ? t("name.saved") : t("name.note");
  return (
    <form action={formAction} className="cx-name">
      <label className="cx-account-label" htmlFor="cx-name-input">{t("name.label")}</label>
      <div className="cx-name-row">
        <input
          id="cx-name-input"
          name="full_name"
          defaultValue={state.status === "saved" ? state.name : (name ?? "")}
          placeholder={t("name.placeholder")}
          maxLength={NAME_MAX}
          required
          autoComplete="name"
          aria-describedby="cx-name-note"
        />
        <button type="submit" disabled={pending} aria-busy={pending || undefined}>
          {pending ? t("name.saving") : t("name.save")}
        </button>
      </div>
      <p id="cx-name-note" className={state.status === "error" ? "cx-name-error" : "cx-account-label"} role="status">
        {note}
      </p>
    </form>
  );
}

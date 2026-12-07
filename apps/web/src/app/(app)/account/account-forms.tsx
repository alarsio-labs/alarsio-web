"use client";

import { useActionState, type ReactNode } from "react";
import { useT } from "@/components/app/lang-provider";
import { buttonClass, Field, inputClass, Notice } from "@/components/form";
import { NAME_MAX } from "@/lib/profile-name";
import type { AccountState } from "@/lib/profile-account";

type Action = (prev: AccountState, form: FormData) => Promise<AccountState>;
const IDLE: AccountState = { status: "idle" };

function Form({ action, saved, submit, children }: { action: Action; saved: string; submit: string; children: ReactNode }) {
  const t = useT();
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form action={formAction} className="grid max-w-md gap-3">
      {children}
      <div role="status">
        {state.status === "error" && <Notice kind="error">{state.message}</Notice>}
        {state.status === "saved" && <Notice kind="info">{saved}</Notice>}
      </div>
      <button type="submit" disabled={pending} aria-busy={pending || undefined} className={buttonClass}>
        {pending ? t("form.wait") : submit}
      </button>
    </form>
  );
}

export function ProfileForm({ name, phone, action }: { name: string; phone: string; action: Action }) {
  const t = useT();
  return (
    <Form action={action} saved={t("form.saved")} submit={t("name.save")}>
      <Field label={t("name.label")}>
        <input name="full_name" defaultValue={name} required maxLength={NAME_MAX} autoComplete="name" className={inputClass} />
      </Field>
      <Field label={t("form.phone")}>
        <input name="phone" type="tel" defaultValue={phone} maxLength={20} autoComplete="tel" placeholder="98765 43210" className={inputClass} />
      </Field>
    </Form>
  );
}

export function PasswordForm({ action }: { action: Action }) {
  const t = useT();
  return (
    <Form action={action} saved={t("form.passwordChanged")} submit={t("form.changePassword")}>
      <Field label={t("form.currentPassword")}>
        <input name="current_password" type="password" required autoComplete="current-password" className={inputClass} />
      </Field>
      <Field label={t("form.newPassword")}>
        <input name="new_password" type="password" required minLength={12} autoComplete="new-password" className={inputClass} />
      </Field>
      <Field label={t("form.newPasswordAgain")}>
        <input name="confirm_password" type="password" required minLength={12} autoComplete="new-password" className={inputClass} />
      </Field>
    </Form>
  );
}

export function DeleteForm({ action }: { action: Action }) {
  const t = useT();
  return (
    <Form action={action} saved={t("form.deleted")} submit={t("form.deleteSubmit")}>
      <Field label={t("form.yourPassword")}>
        <input name="password" type="password" required autoComplete="current-password" className={inputClass} />
      </Field>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="confirm" required />
        {t("form.deleteConfirm")}
      </label>
    </Form>
  );
}

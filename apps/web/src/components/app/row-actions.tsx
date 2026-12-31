import { PendingButton } from "./pending-button";
import Link from "next/link";
import { Icon } from "./nav-icon";

// Icon row actions (issue #468). The label is read aloud and shown on hover; the icon is decorative.

export type ActionIcon = "payments" | "view" | "edits" | "history" | "undo" | "close";

/** A one-click action inside a form. */
export function ActionButton({ icon, label }: { icon: ActionIcon; label: string }) {
  return (
    <PendingButton className="ax-icon-btn" title={label}>
      <Icon name={icon} />
      <span className="sr-only">{label}</span>
    </PendingButton>
  );
}

export function ActionLink({ icon, label, href }: { icon: ActionIcon; label: string; href: string }) {
  return (
    <Link href={href} className="ax-icon-btn" title={label}>
      <Icon name={icon} />
      <span className="sr-only">{label}</span>
    </Link>
  );
}

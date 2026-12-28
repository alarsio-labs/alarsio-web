"use client";

import { useRef, type ReactNode } from "react";
import { useT } from "./lang-provider";
import { Icon } from "./nav-icon";

/** The phone's Menu button and its sheet. A native modal <dialog>: it traps focus and closes on Escape. */
export function MenuSheet({ children }: { children: ReactNode }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="cx-menu-button" aria-label={t("nav.menu")} aria-haspopup="dialog" onClick={() => ref.current?.showModal()}>
        <Icon name="menu" size={22} />
      </button>
      <dialog
        ref={ref}
        className="cx-sheet"
        aria-label={t("nav.menu")}
        // A tap on a link leaves for its page; a tap on the backdrop lands on the dialog itself.
        onClick={(e) => {
          if (e.target === e.currentTarget || (e.target as Element).closest("a")) e.currentTarget.close();
        }}
      >
        <div className="cx-sheet-body">
          <button type="button" className="cx-sheet-close" aria-label={t("nav.closeMenu")} onClick={() => ref.current?.close()}>
            <Icon name="close" size={22} />
          </button>
          {children}
        </div>
      </dialog>
    </>
  );
}

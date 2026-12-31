"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { searchShortcut } from "@/lib/app/search-shortcut";
import { useT } from "./lang-provider";
import { Icon } from "./nav-icon";

const WIDE = "(min-width: 1024px)";

/** The top bar's Search. On a wide screen it opens into a field that goes to the search page;
 *  on a narrow one, and without JavaScript, it is a link to that page. Ctrl K follows it. */
export function TopSearch({ href, label }: { href: string; label: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const link = useRef<HTMLAnchorElement | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const ref = useCallback((el: HTMLAnchorElement | null) => {
    link.current = el;
    return searchShortcut(el);
  }, []);
  // A GET form drops the address's own query, so it goes back in as hidden fields.
  const [path, query] = href.split("?");
  const close = () => {
    flushSync(() => setOpen(false));
    link.current?.focus();
  };
  return (
    <>
      <Link
        ref={ref}
        href={href}
        className="cx-search"
        hidden={open}
        aria-label={label}
        title={label}
        aria-keyshortcuts="Control+K Meta+K"
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !window.matchMedia(WIDE).matches) return;
          e.preventDefault();
          flushSync(() => setOpen(true));
          input.current?.focus();
        }}
      >
        <Icon name="search" />
        <kbd className="cx-kbd" aria-hidden="true">Ctrl K</kbd>
      </Link>
      {open && (
        <form method="get" action={path} role="search" className="cx-search-form">
          {[...new URLSearchParams(query)].map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <input
            ref={input}
            name="q"
            type="search"
            maxLength={40}
            aria-label={t("sr.label")}
            placeholder={t("sr.label")}
            onBlur={(e) => {
              if (!e.currentTarget.value) setOpen(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
            }}
          />
        </form>
      )}
    </>
  );
}

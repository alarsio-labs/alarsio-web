"use client";

import Link from "next/link";
import { useLayoutEffect, useRef } from "react";

/** The tabs of one person's page: links, so each tab has its own address. The mark under the
 *  open tab slides to the next one (console.css); without JavaScript it is the tab's own border. */
export function Tabs({ label, tabs, current }: { label: string; tabs: readonly { id: string; label: string; href: string }[]; current: string }) {
  const nav = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const bar = nav.current;
    if (!bar) return;
    const place = () => {
      const tab = bar.querySelector<HTMLElement>('[aria-current="page"]');
      if (!tab) return delete bar.dataset.glide;
      bar.style.setProperty("--tab-x", `${tab.offsetLeft}px`);
      bar.style.setProperty("--tab-w", `${tab.offsetWidth}px`);
      bar.dataset.glide = "";
    };
    place();
    // A language change or a late font changes the widths.
    const watch = new ResizeObserver(place);
    for (const el of [bar, ...bar.children]) watch.observe(el);
    return () => watch.disconnect();
  }, [current, tabs]);
  return (
    <nav ref={nav} className="ax-tabs ax-noprint" aria-label={label}>
      {tabs.map((tab) => (
        <Link key={tab.id} href={tab.href} aria-current={tab.id === current ? "page" : undefined}>{tab.label}</Link>
      ))}
    </nav>
  );
}

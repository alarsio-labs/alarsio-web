import type { ReactNode } from "react";
import { PublicHeader, SiteFooter } from "@/components/site/public-frame";
import { anton, devanagari, mono } from "../../fonts";
import "../../landing.css";
import "../../home.css";
import "../../(site)/site.css";
import "./hi.css";

// The Hindi twins of Home, Pricing, Download and Contact (lib/site/locale.ts). The same frame as the
// English public pages; lang="hi" tells screen readers and search which language the text is in.
// Static: no session lookup.
export default function HindiLayout({ children }: { children: ReactNode }) {
  return (
    <div lang="hi" className={`lp lp-site lp-hi ${anton.variable} ${mono.variable} ${devanagari.variable}`}>
      <PublicHeader />

      <main id="main" tabIndex={-1}>{children}</main>

      <SiteFooter hi />
    </div>
  );
}

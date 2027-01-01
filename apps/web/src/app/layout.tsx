import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Inter } from "next/font/google";
import { PageSpeed } from "@/components/speed-insights";
import { SITE_URL } from "@/lib/site/url";
import { devanagari } from "./fonts";
import "./globals.css";

// Self-hosted at build time by next/font: no request to Google when a page loads.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

const TITLE = "Alarsio · Site records for construction contractors in India";
const DESCRIPTION =
  "Alarsio helps Indian contractors keep attendance, daily reports, materials and wages for every site, on Android and the web.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: TITLE, template: "%s | Alarsio" },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { type: "website", siteName: "Alarsio", locale: "en_IN", url: "/", title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  applicationName: "Alarsio",
  category: "business",
  // iPhone Home Screen app: opens full screen, with this name under the icon. "default" keeps the
  // status bar solid, so no page content slides under it.
  appleWebApp: { capable: true, title: "Alarsio", statusBarStyle: "default" },
  // Ownership tags for Google Search Console, Bing Webmaster Tools and Yandex
  // Webmaster. Each is set in the deploy settings; an unset one adds no tag.
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
    yandex: process.env.YANDEX_VERIFICATION || undefined,
    other: process.env.BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION } : undefined
  }
};

export const viewport: Viewport = { themeColor: "#241a12" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={`${inter.variable} ${devanagari.variable}`}>
      <body className="min-h-screen bg-white font-sans text-neutral-900 antialiased">
        <a href="#main" className="skip-link">Skip to content</a>
        {children}
        <PageSpeed />
      </body>
    </html>
  );
}

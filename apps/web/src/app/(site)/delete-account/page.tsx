import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site/seo";
import { Noto_Sans_Devanagari } from "next/font/google";
import { LegalDoc } from "@/components/site/doc";
import { deleteAccountSections } from "@/components/site/delete-account-doc";
import { PageHero } from "@/components/site/page-hero";

export const metadata: Metadata = pageMetadata({
  path: "/delete-account",
  title: "Delete your account",
  description: "How to delete your Alarsio account, what is removed, what stays, and how to ask by email. English and Hindi."
});

// The phone app's Hindi face. Loaded here only, so other pages do not download it.
const devanagari = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-devanagari", display: "swap" });

export default function DeleteAccountPage() {
  return (
    <div className={`hm ${devanagari.variable}`}>
      <PageHero
        crumb="Delete account"
        eyebrow="Account"
        title="Delete your account"
        lede="खाता हटाएँ · Steps in English and Hindi. You can delete your Alarsio account in the app, or ask us by email."
      />
      <section className="hm-band hm-paper" aria-label="Delete your account">
        <div className="hm-wrap">
          <LegalDoc sections={deleteAccountSections} />
        </div>
      </section>
    </div>
  );
}

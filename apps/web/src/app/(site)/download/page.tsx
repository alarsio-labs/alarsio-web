import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site/seo";
import Link from "next/link";
import { ApkCheck } from "@/components/site/apk-check";
import { ClosingCta } from "@/components/site/closing-cta";
import { Eyebrow } from "@/components/site/eyebrow";
import { PageHero } from "@/components/site/page-hero";
import { CONTACT_WHATSAPP, SUPPORT_EMAIL, whatsAppHref } from "@/lib/site/contact";
import { APK_URL, PILOT_APK, PILOT_APK_URL, PILOT_RELEASE_URL, apkFacts } from "@/lib/site/download";

export const metadata: Metadata = pageMetadata({
  path: "/download",
  title: "Download the Android app",
  description: "Get the Alarsio Android app for supervisors and project managers: attendance, daily reports and materials."
});

const SIZE_MB = Math.round(PILOT_APK.bytes / 1_000_000);

const STEPS = [
  { title: "Download", body: `Tap “Download for Android” on your phone. The file is about ${SIZE_MB} MB, so use Wi-Fi if you can.` },
  { title: "Allow your browser", body: "Android asks before it installs from your browser. Tap Settings and turn on “Allow from this source”." },
  { title: "Install", body: "Go back to the file and tap Install." },
  { title: "Open and sign in", body: "Use the email and password from your owner’s invite. Your sites download while you have signal." }
];

const n = (i: number) => String(i + 1).padStart(2, "0");

// The pilot app is an APK, so this page explains the one unusual step (allowing the install).
// When the link is not configured the page points to WhatsApp or Contact instead of a dead button.
// In the About look (docs/DESIGN.md 2b-i): hero with the buttons, the steps, phone or web, closing band.
export default function DownloadPage() {
  const whatsApp = whatsAppHref(CONTACT_WHATSAPP);
  return (
    <div className="hm">
      <PageHero
        crumb="Download"
        eyebrow="Pilot version"
        title="Get the Android app"
        lede={
          APK_URL
            ? "For supervisors and project managers. Check in, mark the register, file the daily report and log materials. Open this page on the Android phone you use on site, then tap the button."
            : "For supervisors and project managers. Check in, mark the register, file the daily report and log materials. The pilot app is shared directly while we finish the Play Store listing. Ask us and we will send the link."
        }
      >
        <div className="hm-actions">
          {APK_URL ? (
            <>
              <a href={APK_URL} data-track="apk" className="lp-pill lp-pill-red">Download for Android</a>
              <a href="/sign-in" className="lp-pill lp-pill-line">Open web app</a>
            </>
          ) : whatsApp ? (
            <a href={whatsApp} className="lp-pill lp-pill-red" target="_blank" rel="noopener noreferrer">Ask on WhatsApp</a>
          ) : (
            <Link href="/contact" className="lp-pill lp-pill-red">Contact us</Link>
          )}
        </div>
        {APK_URL ? (
          <>
            <p className="dl-note">The web app needs no install, but it needs internet. Check-in and the daily report need the Android app.</p>
            <p className="dl-note">Android may warn about an unknown source. This pilot app is not on the Play Store yet.</p>
            <p className="dl-note">App screens are in Hindi and English. Some error messages, such as sign-in, are in English.</p>
          </>
        ) : null}
        {/* Only for the build these facts describe: a link set through NEXT_PUBLIC_APK_URL may be another. */}
        {APK_URL === PILOT_APK_URL ? <p className="hm-note">{apkFacts(PILOT_APK)} · Android only</p> : null}
        {APK_URL === PILOT_APK_URL ? (
          <ApkCheck
            sha256={PILOT_APK.sha256}
            releaseUrl={PILOT_RELEASE_URL}
            labels={{
              summary: "Check the file",
              note: "This SHA-256 checksum should match the one on our",
              release: "GitHub release page",
              after: ".",
              copy: "Copy checksum",
              copied: "Copied"
            }}
          />
        ) : null}
        {/* On a desktop screen: scan to open this page on a phone. A phone visitor is already on one. */}
        <figure className="dl-qr">
          <div className="dl-qr-img" role="img" aria-label="QR code that opens alarsio.com/download" />
          <figcaption>On a computer? Scan with your phone camera to open this page on your phone.</figcaption>
        </figure>
      </PageHero>

      <section className="hm-band hm-paper" aria-labelledby="install">
        <div className="hm-wrap">
          <Eyebrow>Four steps</Eyebrow>
          <h2 id="install" className="lp-display hm-h2">Install it.</h2>
          <ol className="hm-grid hm-grid-4">
            {STEPS.map((s, i) => (
              <li key={s.title} className="hm-card hm-rev">
                <p className="hm-num">Step {n(i)}</p>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </li>
            ))}
          </ol>
          <p className="hm-note">
            Stuck on a step? Write to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
          </p>
        </div>
      </section>

      <section className="hm-band hm-dark" aria-labelledby="who">
        <div className="hm-wrap">
          <Eyebrow>Who needs it</Eyebrow>
          <h2 id="who" className="lp-display hm-h2">Phone or web?</h2>
          <div className="hm-grid hm-grid-3">
            <div className="hm-card hm-card-dark hm-rev">
              <p className="hm-num">Phone app</p>
              <h3>Supervisors and project managers</h3>
              <p>Everything is saved on the phone first and sent when a connection comes back.</p>
            </div>
            <div className="hm-card hm-card-dark hm-rev">
              <p className="hm-num">Web app</p>
              <h3>Owners and accountants</h3>
              <p>Work in the browser: sites, team, approvals, wages and exports.</p>
              <a href="/sign-in" className="pg-link">Sign in →</a>
            </div>
          </div>
        </div>
      </section>

      <ClosingCta />
    </div>
  );
}

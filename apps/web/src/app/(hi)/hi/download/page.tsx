import type { Metadata } from "next";
import Link from "next/link";
import { ApkCheck } from "@/components/site/apk-check";
import { ClosingCta } from "@/components/site/closing-cta";
import { Eyebrow } from "@/components/site/eyebrow";
import { PageHero } from "@/components/site/page-hero";
import { HI_CTA, HI_DOWNLOAD } from "@/lib/landing/content-hi";
import { CONTACT_WHATSAPP, SUPPORT_EMAIL, whatsAppHref } from "@/lib/site/contact";
import { APK_URL, PILOT_APK, PILOT_APK_URL, PILOT_RELEASE_URL } from "@/lib/site/download";
import { pageMetadata } from "@/lib/site/seo";

export const metadata: Metadata = pageMetadata({
  path: "/hi/download",
  title: "एंड्रॉयड ऐप डाउनलोड करें",
  description: "सुपरवाइज़र और प्रोजेक्ट मैनेजर के लिए Alarsio एंड्रॉयड ऐप: हाज़िरी, रोज़ की रिपोर्ट और सामान, नेटवर्क के बिना भी।"
});

const SIZE_MB = Math.round(PILOT_APK.bytes / 1_000_000);
const n = (i: number) => String(i + 1).padStart(2, "0");

// The Hindi twin of /download. The install steps name the file size, so the number stays in step with the build.
export default function HindiDownload() {
  const d = HI_DOWNLOAD;
  const whatsApp = whatsAppHref(CONTACT_WHATSAPP);
  return (
    <div className="hm">
      <PageHero crumb={d.eyebrow} eyebrow={d.eyebrow} title={d.title} home={HI_CTA.home} lede={APK_URL ? d.lede : d.ledeNoLink}>
        <div className="hm-actions">
          {APK_URL ? (
            <>
              <a href={APK_URL} data-track="apk" className="lp-pill lp-pill-red">{d.button}</a>
              <a href="/sign-in" className="lp-pill lp-pill-line">{d.web}</a>
            </>
          ) : whatsApp ? (
            <a href={whatsApp} className="lp-pill lp-pill-red" target="_blank" rel="noopener noreferrer">{d.ask}</a>
          ) : (
            <Link href="/hi/contact" className="lp-pill lp-pill-red">{d.contact}</Link>
          )}
        </div>
        {APK_URL ? d.notes.map((note) => <p key={note} className="dl-note">{note}</p>) : null}
        {APK_URL === PILOT_APK_URL ? <p className="hm-note">संस्करण {PILOT_APK.version} · {PILOT_APK.built} · {SIZE_MB} MB · सिर्फ़ एंड्रॉयड</p> : null}
        {APK_URL === PILOT_APK_URL ? <ApkCheck sha256={PILOT_APK.sha256} releaseUrl={PILOT_RELEASE_URL} labels={d.check} /> : null}
        {/* The code opens the English page, so the caption says so. */}
        <figure className="dl-qr">
          <div className="dl-qr-img" role="img" aria-label="alarsio.com/download खोलने वाला QR कोड" />
          <figcaption>{d.qr}</figcaption>
        </figure>
      </PageHero>

      <section className="hm-band hm-paper" aria-labelledby="install">
        <div className="hm-wrap">
          <Eyebrow>चार चरण</Eyebrow>
          <h2 id="install" className="lp-display hm-h2">{d.title2}</h2>
          <ol className="hm-grid hm-grid-4">
            {d.steps.map((s, i) => (
              <li key={s.title} className="hm-card hm-rev">
                <p className="hm-num">चरण {n(i)}</p>
                <h3>{s.title}</h3>
                <p>{i === 0 ? s.body.replace("{mb}", String(SIZE_MB)) : s.body}</p>
              </li>
            ))}
          </ol>
          <p className="hm-note">
            किसी चरण पर अटक गए? लिखें: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
          </p>
        </div>
      </section>

      <ClosingCta hi />
    </div>
  );
}

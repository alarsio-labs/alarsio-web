import type { Metadata } from "next";
import Link from "next/link";
import { ClosingCta } from "@/components/site/closing-cta";
import { Eyebrow } from "@/components/site/eyebrow";
import { PageHero } from "@/components/site/page-hero";
import { HI_CONTACT, HI_CTA } from "@/lib/landing/content-hi";
import { CONTACT_EMAIL, CONTACT_PHONE, CONTACT_WHATSAPP, SUPPORT_EMAIL, displayPhone, telHref, whatsAppHref } from "@/lib/site/contact";
import { LEGAL } from "@/lib/site/legal";
import { pageMetadata } from "@/lib/site/seo";

export const metadata: Metadata = pageMetadata({
  path: "/hi/contact",
  title: "संपर्क करें",
  description: "अपनी साइटों पर पायलट, खाते की मदद या निजता के अनुरोध के लिए Alarsio से संपर्क करें।"
});

const n = (i: number) => String(i + 1).padStart(2, "0");

// The Hindi twin of /contact. Email, WhatsApp and phone show only when configured, as on the English page.
export default function HindiContact() {
  const whatsApp = whatsAppHref(CONTACT_WHATSAPP);
  const call = telHref(CONTACT_PHONE);
  const c = HI_CONTACT;
  return (
    <div className="hm">
      <PageHero crumb={c.eyebrow} eyebrow={c.eyebrow} title={c.title} lede={c.lede} home={HI_CTA.home} />

      <section className="hm-band hm-paper" aria-labelledby="topics">
        <div className="hm-wrap">
          <Eyebrow>हम कैसे मदद करें?</Eyebrow>
          <h2 id="topics" className="lp-display hm-h2">{c.topicsTitle}</h2>
          <ol className="hm-grid hm-grid-3">
            {c.topics.map((t, i) => (
              <li key={t.title} className="hm-card hm-rev">
                <p className="hm-num">{n(i)}</p>
                <h3>{t.title}</h3>
                <p>{t.body}</p>
                {i === 0 ? <Link className="pg-link" href={HI_CTA.demo.href}>{HI_CTA.demo.label} →</Link> : null}
              </li>
            ))}
          </ol>
        </div>
      </section>

      {CONTACT_EMAIL || whatsApp || call ? (
        <section className="hm-band hm-dark" aria-labelledby="reach">
          <div className="hm-wrap">
            <Eyebrow>किसी व्यक्ति से बात करें</Eyebrow>
            <h2 id="reach" className="lp-display hm-h2">{c.reachTitle}</h2>
            <div className="hm-grid hm-grid-3">
              {CONTACT_EMAIL ? (
                <div className="hm-card hm-card-dark hm-rev">
                  <p className="hm-num">ईमेल</p>
                  <p>{c.email} <strong>{CONTACT_EMAIL}</strong></p>
                  <a className="pg-link" href={`mailto:${CONTACT_EMAIL}`}>{c.emailLink} →</a>
                  <p>{c.support} <a className="pg-link" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></p>
                </div>
              ) : null}
              {whatsApp && CONTACT_WHATSAPP ? (
                <div className="hm-card hm-card-dark hm-rev">
                  <p className="hm-num">WhatsApp</p>
                  <p>{c.whatsApp} <strong>{displayPhone(CONTACT_WHATSAPP)}</strong></p>
                  <a className="pg-link" href={whatsApp} target="_blank" rel="noopener noreferrer">{c.whatsAppLink} →</a>
                </div>
              ) : null}
              {call && CONTACT_PHONE ? (
                <div className="hm-card hm-card-dark hm-rev">
                  <p className="hm-num">फ़ोन</p>
                  <p>{c.phone} <strong>{displayPhone(CONTACT_PHONE)}</strong>, {c.phoneHours}</p>
                  <a className="pg-link" href={call}>{c.phoneLink} →</a>
                </div>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      <section className="hm-band" aria-labelledby="more">
        <div className="hm-wrap">
          <Eyebrow>{c.before}</Eyebrow>
          <h2 id="more" className="lp-display hm-h2">{c.beforeTitle}</h2>
          <p className="hm-section-lede">
            {c.beforeBody} <Link href="/hi#faq">सवाल-जवाब</Link> · <Link href="/privacy">Privacy Policy</Link> · <Link href="/terms">Terms of Service</Link>
          </p>
          <p className="hm-section-lede">
            <strong>{c.addressLabel}</strong> {LEGAL.address}। <strong>{c.officerLabel}</strong> {LEGAL.officerName},{" "}
            <a href={`mailto:${LEGAL.officerEmail}`}>{LEGAL.officerEmail}</a>। {c.grievance}
          </p>
        </div>
      </section>

      <ClosingCta hi />
    </div>
  );
}

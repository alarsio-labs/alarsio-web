# Public website audit, 7 Dec 2026

Scope: public pages only (Home, About, Download, Contact, Demo, Privacy, Terms, Delete account, 404, errors). Scores are from reading code and docs, 1 (weak) to 5 (strong), mobile / desktop. The look was judged from `docs/DESIGN.md` and code, not from pictures.

## Scores

| Area | M | D | Note |
| :-- | :-: | :-: | :-- |
| 1 First impression | 4 | 4 | Clear H1, one main CTA. Second CTA was "Start free pilot", now Download |
| 2 Business content | 2 | 2 | No price page, refund, team, comparison, resources |
| 3 Trust and proof | 2 | 2 | CSS mocks only, no pilot status line. One wrong trust line (fixed in PR 1) |
| 4 Conversion | 3 | 3 | Demo form good. No sticky CTA, no QR; WhatsApp and call show only if env is set |
| 5 Hindi | 1 | 1 | Only `/delete-account` |
| 6 SEO | 3 to 4 | 3 to 4 | Canonicals fine. Per-page Open Graph and tests added in PR 1; JSON-LD on Home only |
| 7 Accessibility | 4 | 4 | Skip link, focus ring, reduced motion present |
| 8 Performance | 4 | 4 | See the table below |
| 9 Resources | 1 | 1 | None |
| 10 Design | 4 | 4 | Distinct and consistent. Kept |
| 11 Analytics and cookies | 3 | 3 | Consent banner and Google Analytics code exist; the CSP blocks Google today |

## Content checklist

| Item | State |
| :-- | :-: |
| How it works (5 steps) | Present |
| Features | Present (CSS mocks, no real screenshots) |
| Pricing, billing FAQ | Missing |
| FAQ (8) | Present |
| Comparison with paper, WhatsApp, Excel | Missing |
| Who it is for (4 roles) | Present |
| Security and data promises | Weak (one false line fixed) |
| Offline first explained | Present |
| Team | Missing |
| Contact: email, phone, address, hours | Weak (phone and WhatsApp need env; no address on Contact) |
| Refund and cancellation | Missing |
| Grievance contact | Weak (Privacy only) |
| Privacy, Terms, DPDP | Present, not lawyer reviewed; Terms dated 6 Nov, Privacy 6 Dec |
| Download: APK link, install steps | Present; size text was stale; no QR; no Android version |

## Problems, worst first

1. No price, billing FAQ or refund text (`content.ts`, `terms/page.tsx`).
2. Trust line "No third-party scripts" was false (Sentry, optional Google Analytics). Fixed in PR 1.
3. No Hindi on public pages, no switch, no hreflang.
4. No team or pilot status on About.
5. No sticky mobile CTA; phone and WhatsApp hidden until env is set.
6. Every public page shared the Home Open Graph card. Fixed in PR 1.
7. Download said "about 110 MB"; the build is 62 MB. Fixed in PR 1.
8. No comparison table, no resources.
9. Terms and Privacy dates differ; no lawyer review; grievance contact not on Contact.
10. Lighthouse flags colour contrast on `/download` and `/contact` (96). The cards start at opacity 0 until they scroll into view (`.hm-rev`, `home.css:229`), so the tool measures a half-faded card. Not a real contrast failure. Not changed.

## Sign-up gate (decided by Manish, 7 Dec 2026)

Owners are approved by hand after a demo call. Every public "Start free pilot" and sign-up link is removed (hero, closing band, menu, footer, demo page). "Sign in" stays for existing users. The sign-up page itself and its invite flow are unchanged. Open sign-ups must be turned off in Supabase Auth by Manish.

## Lighthouse, PR 1

Local production build (`next build` + `next start`, port 3100), `npx lighthouse` 13.7, mobile profile with simulated slow 4G, one run per page. Not the live site, and one run is noisy (TBT moves by about 20 ms between runs).

| Page | Before (perf / a11y / LCP / TBT / JS) | After |
| :-- | :-- | :-- |
| `/` | 100 / 100 / 1.1 s / 62 ms / 254 KB | 100 / 100 / 1.1 s / 70 ms / 254 KB |
| `/about` | 100 / 100 / 1.1 s / 63 ms / 254 KB | 100 / 100 / 1.1 s / 69 ms / 254 KB |
| `/download` | 100 / 96 / 0.9 s / 66 ms / 254 KB | 100 / 96 / 0.9 s / 67 ms / 254 KB |
| `/contact` | 100 / 96 / 0.9 s / 63 ms / 254 KB | 100 / 96 / 0.9 s / 53 ms / 254 KB |
| `/demo` | 100 / 100 / 0.9 s / 64 ms / 254 KB | 100 / 100 / 0.9 s / 65 ms / 254 KB |

CLS 0.000 on every page. SEO 100, best practices 100 on every page. The last live-site run by another session (`performance-2026-12.md`) scored Home 80 with TBT 620 ms; the local machine is much faster, so use these numbers only to compare before and after.

Tried and reverted: loading Sentry after the page is idle. With a dummy DSN set in both builds, TBT was 130 / 83 / 85 ms on the old code and 144 / 123 / 94 ms on the new, and JS grew from 255 to 272 KB. No gain, so it was not shipped. Sentry stays at about 55 KB gzip of the 254 KB.

## Needs Manish

Phone and WhatsApp number (env), business address to show, price confirmation, lawyer review of Privacy and Terms, turn off open sign-ups in Supabase Auth, Search Console, Google Business Profile, `www` to apex redirect (Vercel domain setting), Resend sender, real proof (pilot sites, quotes, photos), Hindi review by a native speaker.

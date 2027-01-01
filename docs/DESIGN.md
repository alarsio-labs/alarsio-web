# Design — the Alarsio look

**Owner:** Manish (frontend and UI). This file decides how Alarsio looks. A PR that adds a
colour, a font size or a component that is not here updates this file in the same PR.

**Direction (v2, 29 Oct 2026): warm print editorial.** A site record is a printed thing:
a register, a slip, a stamped day. The landing page reads like one being printed as you
scroll. It replaces v1 (a Raken-like SaaS page), which is in git history. The print look is for the
landing page and the sign-in pages only; every signed-in page, on the phone and in the web dashboard,
uses the app tokens in section 5 (27 Nov 2026).

Three committed colours plus one dark ground, heavy condensed display type against
wide-tracked mono furniture, 1.5 px ink borders, zero radii, and flat generated plates
(canvas) instead of photography or device mock-ups.

---

## 1 · Tokens

### Colour

| Token | Hex | Use | Contrast |
| :-- | :-- | :-- | :-- |
| `cream` | `#E7E2D8` | Page ground. The home page alone uses the whiter `#F7F5F0` (`.lp.hm` in `home.css`) | — |
| `ink` | `#171717` | All text, borders, buttons | 13.89:1 on cream |
| `muted` | `#56524C` | Secondary text, captions | 6.01:1 on cream, 7.63:1 on paper |
| `red` | `#EF493C` | **Marks only on cream**: meters, the active cue border, rules, the wordmark. **Text only on `loam`**. | 4.62:1 on loam; 2.86:1 on cream, so never text there |
| `red-deep` | `#B92725` | Red **text** on cream or paper: role tags, printed values | 4.81:1 on cream, 6.11:1 on paper |
| `paper` | `#FFFDF8` | Cards, the artifact | — |
| `loam` | `#241A12` | The two dark stages, the footer | cream on it: 13.21:1 |
| `hair` | `rgb(23 23 23 / .16)` | Hairlines; `.08` for faint ones | — |

Red is rationed: never a red ground behind body text, never red body copy, never red text
on cream. Ink on a red button is 4.86:1 and allowed.

The brand is **cream, ink and red** (red-deep for red text on cream). These four values are written once, as
`--brand-*` in `app/globals.css`; the public and sign-in sheets read them from there.

**Colour balance** (about 60 / 30 / 10): cream or paper ground for most of a page, loam bands for about a third,
red for one marquee, the closing band and small marks. In the app, orange is only for the main action and the
current tab.

### Type

All three fonts are self-hosted with `next/font/google`; nothing is fetched when a page loads.

| Role | Font | Spec |
| :-- | :-- | :-- |
| Display | **Anton** | Uppercase, letter-spacing -.02em to -.045em, line height .86. Public headlines: the headline size below |
| Body | **Inter** 400–700 | 16 px, line height 1.55 |
| Labels | **Martian Mono** 400 | 12 px, letter-spacing .18em, uppercase. Every label, caption, role tag, record id and status line |

**Public type scale (31 Dec 2026).** Five sizes and no others: label 12 px, body 16 px, lead 20 px, title 28 px,
headline `clamp(40px, 4.4vw, 64px)` (Hindi: `clamp(32px, 4.4vw, 56px)`). One headline size serves every `h1`, `h2`,
the closing call to action and the menu links. `app/styles.test.ts` checks it.

Poster lines are sized from their own character count, never a bare `vw`:
`font-size: min(<clamp>, calc(92vw / (chars * .44)))` with `white-space: nowrap`.

### Shape and motion

- Radius **0** on the sign-in pages and forms. Public pages (v2.1, section 2) use 20 px cards and pill
  buttons. Borders 1.5 px ink on paper elements, 1 px `hair` elsewhere.
- No decorative gradients, no photography, no icon fonts. The only shadows are under the two screen mocks.
- Easing `cubic-bezier(.22,1,.36,1)`; `cubic-bezier(.65,0,.35,1)` only for stage transitions.

---

## 2 · The home page (v2.1, 6 Nov 2026)

**Status:** proposed by Manish on 6 Nov 2026 under the deadline override, after a design review against
brainwhite.com (navigation and page structure only; none of its content or branding). **Manish (owner of
this file) confirms or changes it.** It replaces the five pinned scroll stages of v2, which
are in git history: they took about 14 desktop screens before any plain content, and the hero had no button.

**What changes from v2, on public pages only** (the sign-in pages and the app console are unchanged):
light and dark bands alternate (cream / loam, one paper band, one red closing band); cards have a 20 px
radius (14–24 px inside the mocks, slip and heatmap) and 1 px hairlines; public buttons are pills
(`.lp-pill*` in `landing.css`; the square `.lp-btn` stays for forms); bracketed mono eyebrows
"( … )" and numbered items "01 ·" signpost each band; mono labels are at least 12 px. Tokens and fonts
are unchanged.

Sections, top to bottom (`app/page.tsx`, words in `lib/landing/content.ts`, styles in `app/home.css`):

1. **Hero** (cream): eyebrow, an Anton H1 that says what the product does, a lede, **Book a free demo** and
   **Download Android app**, "Free during the pilot · No card needed". There is no public sign-up link: owners
   are approved by hand after a demo call (7 Dec 2026); "Sign in" is for existing users. Beside it the two screen mocks.
   The H1 uses the headline size with a line height of 1.02, balanced so it takes four or five lines, not seven.
   The phone mock sits below the dashboard's four stat cards and its table title, so no figure or heading is
   covered, and the dashboard's status column is wide enough for "Needs approval".
   **Hero motion:** the eyebrow, lede, buttons and note fade up once in turn (0 to 0.3 s), then the
   dashboard, the phone and the caption (0.15 to 0.6 s). From 1000 px, while scrolling the first 560 px, the
   phone drifts up 34 px and the dashboard down 12 px (scroll-linked, so it moves only while you scroll).
   **Glass card** (31 Dec 2026): from 1000 px the mocks sit on a translucent card with 24 px corners. With a
   mouse it leans up to 5 degrees towards the pointer (`components/landing/tilt-card.tsx`). It stays flat on
   touch screens and under reduced motion. CSS transforms only, no 3D library.
   The H1 is not animated because it is the largest paint on the page. None of it loops (TESTING.md), and
   all of it is off under reduced motion.
2. **Marquee** (red, ink type): five short facts sliding left; paused on hover, still under reduced motion.
3. **Problem** (loam): three numbered cards, "Problem 01 ·". No figures.
   Below it, a 160 px **night-to-day strip** (31 Dec 2026): loam through red to cream, with a sun. As you
   scroll, the sun rises and the night lifts (CSS `animation-timeline: view()`, no scroll library). Under
   reduced motion, or without support, it is a still daybreak. It holds no text, so contrast never changes.
4. **Features** `#features` (cream): six numbered cards, each with its role and phone or web.
5. **Roles** `#roles` (loam): four cards (Owner, Project manager, Supervisor, Accountant) with where they
   work, what they do, what they see, and one pill each: Book a free demo, Get the app or Sign in.
6. **How it works** `#how` (cream): five numbered steps; beside them a loam card "We never say sent until
   it's sent" with the phone's four status words in order and the approved day-record slip.
7. **Heatmap** (paper): one sample site, 26 weeks, one square per day, four levels of red by share of the
   roster present, three stat tiles, the chosen day read out (`aria-live`). Arrow keys move a day or a
   week. Data is generated in `lib/landing/sample-site.ts`, fixed, and captioned "Sample site, sample data".
8. **Your data** (loam): four guarantees, each true in the schema today.
   Then **Pilot** `#pilot` (cream, also on `/hi`): the four numbers the pilot tracks, numbered cards, and a
   red pill to `/demo`. Result cards come from `lib/landing/pilot-proofs.ts`, empty until an owner permits one in writing.
9. **FAQ** `#faq` (cream): eight `<details>` rows beside a short heading and a Contact link.
10. **Closing CTA** (red): ink pill (Book a free demo) and line pill (Download Android app). Then the site footer.

**Screen mocks** (`components/landing/screen-mocks.tsx`): the phone Today screen and the web Overview drawn
in HTML and CSS with the apps' own labels and status words and sample sites. Each is one `role="img"` with
an `aria-label`. They stand in for device screenshots until real ones are taken; keep their words in step
with the screens they copy.

**Motion:** CSS only. Cards and steps rise as they enter the viewport with a scroll-driven animation
(`animation-timeline: view()`, inside `@supports` and `prefers-reduced-motion: no-preference`); browsers
without it show everything at once. No canvas on the home page, no scroll handler, no preloader, no
smooth-scroll or 3D library. The only scripts are the heatmap's and the hero tilt's.

Every claim is a row in `docs/FEATURES.md`. No customer names, ratings, prices or real-looking customer
numbers until the pilot produces real ones; sample figures are always labelled as samples.

## Logo

The "A" with an orange `#DA5D25` tick, then "Alarsio" in one colour, semibold (1 Jan 2027). The mark is
`apps/web/src/lib/brand-mark.tsx`; the app icons (`apps/mobile/assets/brand/`) put it in white on navy `#18212A`.
This replaces the red "SIO" wordmark wherever older text below mentions it.

## 2b · Sign-in pages, v3 (warm glass)

Sign in, Create account (invite links only), Check email, Link expired, Forgot password, Set a new password and the invite
page (`app/(auth)`). Chosen by Manish on 7 Nov 2026 from five mocks: the glass card and type of option A,
the phone of option D and the layout of option C. It replaces the loam panel with the site-grid canvas.

- **Fonts** (31 Dec 2026): the same as the public pages. Anton for titles (28 px)
  and for the wordmark (28 px, upper case, "SIO" in red-deep). Inter for text (16 px body, inputs and
  labels, 12 px hints), on the public type scale. Labels are sentence case, not mono.
- **Ground.** Warm cream `#F7EFE6` under three soft peach glows. Each page tints the glow a little through
  its tone: warm (sign in), mail (check email), alert (link expired, bad invite),
  key (passwords), invite.
- **Layout** (`components/auth/scene.tsx`). From 960 px: a picture on the left and the card on the right.
  Below that the picture goes and a small header sits above the card, different on each page: a "Works with
  no signal" chip (sign in), an envelope-house (create account), a floating envelope
  (check email), an amber clock (link expired), a key or a lock (passwords), an envelope-house (invite).
- **Pictures** (`components/auth/visuals.tsx`, all sample data, hidden from screen readers): the phone's
  Today screen (sign in), the invitation
  with the roles (create account), an inbox with the email arriving
  (check email), a torn old link beside a new one (link expired), a key or lock (passwords), the invitation
  with the roles (invite).
- **Links under the scene** (`.sx-sitelinks` in `app/(auth)/layout.tsx`): "Download app" and "Contact"
  (`AUTH_FOOTER_LINKS` in `lib/site/nav.ts`), 14 px, muted and underlined, centred, 44 px tap height. These
  pages have no site header or footer, so this is how a visitor finds the app and a way to reach us.
- **Card.** White at 72% with a 20 px blur, 28 px corners (24 px on phones), 40 px padding (28 × 22 on
  phones). Inputs 52 px, 14 px corners, red focus ring. The main button is a red pill, 52 px, with ink text
  (red-deep with white text on hover).
- **Feedback.** `SubmitButton` (`components/auth/submit-button.tsx`) swaps to a spinner and a "…ing" label
  while the form sends, ignores a second tap, dims the fields, and after 6 s adds "Still working. A slow
  connection can take a little longer." Links between these pages (`PendingLink`) show a small spinner while
  the next page loads. Notices (`AuthNotice`) drop in with an icon: error (red, a small shake, `role="alert"`),
  success, warning and info (`role="status"`). New passwords get a four-step strength bar
  (`lib/auth/strength.ts`; a guide only, the rule is `lib/auth/password.ts`).
- **Motion.** The card and its rows rise in over 0.5 s, one after another; the phone and the floating cards
  drift slowly. With reduced motion, all of it stops except the spinner.
- **Link expired** (`/link-expired`). `/auth/confirm` sends a link it cannot use here (`lib/auth/expired.ts`),
  keeping `next`, or with `for=reset` for a password link. The page asks for the email and sends a new link
  of the same kind; "Check your email" can send it again too. Both answer the same whether or not the address
  has an account; only Supabase's own rate limit shows a "wait a minute" message.

## 2b-i · Info pages

The public pages (landing, About, Pricing, Guides, Download, Contact, Book a demo, Privacy, Terms, 404, error) share one
frame, in `components/site/public-frame.tsx`, and every page after the home page uses the About look:

- **Header** (v2.1, `components/site/site-header.tsx` via `PublicHeader`): the wordmark; from 1100 px the
  page links Features, How it works, **Who we serve** (a dropdown), Pricing, Download app, About, Contact (`HEADER_ITEMS` in
  `lib/site/nav.ts`); "Sign in"
  as a line pill from 640 px; "Book a demo" (`CTA.primary`) as a red pill at every width; below
  1100 px a **Menu** button. Tap targets 44 px. The same header on the home page, info pages, 404 and error.
- **Sticky "Book a demo"** (`components/site/sticky-cta.tsx`, `.lp-stick`): on phones only (below 700 px), a cream bar
  pinned to the bottom with "Free during the pilot" and a red pill. CSS only (`position: sticky`); it rests under the
  footer at the end and is hidden on the demo page.
- **Who we serve** (`HeaderGroup` in `components/site/site-header.tsx`): a button with a caret that opens a
  short list of the four roles (Owners, Project managers, Supervisors, Accountants; `WHO_WE_SERVE`), each
  jumping to its card in the home page's "Four roles" section (`#role-owner` and so on, from `roleId()`).
  A plain disclosure, not an ARIA menu: `aria-expanded`, ordinary links, and it closes on Escape (focus
  returns to the button), a click outside, focus moving away, or choosing a link. Only the four roles in
  CLAUDE.md are listed. Below 1100 px the full-screen menu's "Who does what" goes to the same section.
- **Menu.** A native modal `<dialog>`, full screen on loam: numbered Anton links (`MENU_LINKS`), then Book a
  demo, Download Android app, Sign in and WhatsApp (when configured). Focus starts on Close and stays inside; Esc closes it
  and returns focus to the Menu button; the page behind does not scroll.
- **Footer.** `SiteFooter` on every public page: loam, wordmark and one line, then "Connect with us on:"
  with a round 44 px link each to LinkedIn, X and Instagram (`SocialLinks`, addresses in
  `lib/site/social.ts`, no tracking query string, new tab), four columns (Product, Get started, Company,
  Legal; `FOOTER_COLUMNS`), 44 px rows, then copyright and the contact email.
- **Page hero** (`components/site/page-hero.tsx`, `PageHero`): the first band of every page after the home
  page: a small breadcrumb, the red `( eyebrow )`, the Anton headline (`hm-h1`, at most 18ch), a lede (56ch),
  an optional mono "Last updated" line and room for buttons or facts. It clears the fixed 56 px header itself
  (`.pg-hero` in `app/(site)/site.css`). **Closing band** (`components/site/closing-cta.tsx`, `ClosingCta`):
  the home page's red call to action from `CTA`, on About, Download and Contact. The site layout loads
  `app/home.css` once; each page wraps its bands in `.hm`. Cards are `hm-card` (cream bands) or
  `hm-card-dark` (loam bands) with a mono `hm-num` label; links inside them are `.pg-link`.
- **Download** (`app/(site)/download`): hero with the APK button (from `NEXT_PUBLIC_APK_URL`, else the pilot
  build's `PILOT_APK_URL` on its GitHub Release, https only, `lib/site/download.ts`) and "Use the web app instead",
  then a mono line "Version 0.1.4 · 27 Dec 2026 · 65 MB · Android only" (only for that build); three numbered
  install steps; a loam "Phone or web?" band; the closing band. With no valid link the button becomes
  "Ask on WhatsApp" (or Contact), never a dead link.
- **Contact** (`app/(site)/contact`): hero, three numbered topic cards, a loam "Reach us" band showing only
  the configured email, WhatsApp and phone, "Before you write", the closing band.
- **Book a demo** (`app/(site)/demo`): hero, then the enquiry form beside "What happens next" on a paper band
  (`.ef-*`, unchanged).
- **Privacy, Terms** (`app/(site)/privacy`, `terms`): hero (eyebrow "Legal", the intro as the lede, the
  last-updated line), then `LegalDoc` on a paper band: the contents list beside a 760 px reading column.
  No cards: long legal text stays easy to read.
- **Guides** (`app/(site)/resources`, text in `lib/site/guides.ts`): an index and four static guides, each in the legal
  pages' reading column (`.ds-article`) with a Hindi summary and Article data for search. Linked from the footer only,
  not the header, which is full. General practice and no statistics; the wage example is captioned as sample figures.
- **About** (`app/(site)/about`): built from the home page's own pieces (`app/home.css`, the shared
  `Eyebrow` in `components/site/eyebrow.tsx`) so it reads as the same site: a cream hero with the Anton
  headline, the lede and the five at-a-glance facts as pills; a loam mission band; four numbered cards for
  what the app covers; a loam band of three principles; and the home page's red closing call to action
  (`ClosingCta`). Its hero is `PageHero` with the facts row (`.pg-facts`); only the two-column mission is in
  `about/about.css`. It is the reference for every other public page.
- **Skip link.** "Skip to content" is the first thing Tab reaches on every page (`app/layout.tsx`,
  styles in `globals.css`). It jumps to `#main`, which is the `<main>` of the page, or the wrapper around
  the page in the signed-in app.
- **Missing and broken pages.** `app/not-found.tsx` (status 404: `PageHero` with Home, Dashboard and a
  contact line), `app/error.tsx` (`PageHero` with Try again, Home and a contact line; it shows no error text) and
  `app/global-error.tsx` (own `<html>`, inline styles in cream, ink and red).
- **Titles.** Every page has a title through the `"%s | Alarsio"` template; the signed-in pages use a
  short static title.

## 2c · Dashboard

`app/(app)/dashboard`, in the app look (section 5): the top bar alone (no organisation is chosen yet, so
no section tabs), a PageHead "Your organisations", then one white card per organisation: a lettered avatar, its
name, the member's role as a muted pill, and a grid of link tiles (icon, label, one-line note, →), one
column on phones and up to four on desktop. Which links a role sees comes from `lib/dashboard/links.ts`
(`links.test.ts`). With no organisation, the head reads "Create your organisation" and the stepper (2d)
sits in a card. The form pieces (`components/v2-form.tsx`) are shared with the sign-in pages and restyled
inside `.app` by `app/(app)/console.css`.

## 2d · Stepper

`components/v2-stepper.tsx` (styles in `app/v2-form.css`), after the AnimatedStepper pattern but native:
no animation library and no icon set. Square 44 px numbered indicators (the active one with a red
border, done ones ink with a drawn check) joined by a hairline meter with a red fill; the new step
slides 20 px in from the side it comes from; the container eases to each step's height. Continue checks
only the current step's fields; an indicator jumps back to any step already reached. It sits inside
one real `<form>`, every step stays in the DOM so its fields submit, and without JavaScript all steps
show one under another with the submit button. Focus moves to the new step's heading and a polite live
region names it. While the form is being sent (`useFormStatus`), the submit button and Back are disabled
and dimmed, the submit has `aria-busy` and shows `pendingLabel` ("Creating your organisation…"), so it
cannot be sent twice. Used by Create organisation (name, where you work, check and create).

Inside the app console the indicators are 32 px circles and the meter is ink (console.css); the sign-in
pages are unchanged.

## 2e · The other app pages

Every signed-in page sits in `app/(app)/layout.tsx` and draws in the app look (section 5). The pages
keep their markup; `app/(app)/console.css` styles them from one place. Inside `.app` the landing tokens are
redefined to the console's, Tailwind's neutral scale and radii point at cool greys and real corners, and
`h1`, `h2`, table headers and the `lp-*` / `au-*` classes the pages still use draw in Inter. `buttonClass`
in `components/form.tsx` is still full width as a Tailwind class so `sm:w-auto` can narrow it; a button
beside a field uses `buttonBase`.

**Responsive and touch.** No page scrolls sideways at 375 px (checked 6 Nov with the console); wide tables
scroll inside their own card with the first column pinned. Controls are 40 px with a mouse and at least
44 px on a touch screen (`@media (pointer: coarse)`).

**Width.** List and table pages (`max-w-6xl`) use up to 1280 px; forms and detail pages keep 576 to 768 px,
because long input lines are harder to read. In the console every page sits at the left of the content
area, not centred in it.

## 3 · Rules

- **Spacing.** Padding, margin and gap step in 4 px (8, 12, 16, 24, 32, 48, 64 first); 1 to 3 px only as
  hairline nudges. `app/styles.test.ts` checks the web style sheets.
- **Reduced motion and no JavaScript get the same page, still.** Reveals and the marquee run
  only under `prefers-reduced-motion: no-preference`. Without JavaScript every section and the
  heatmap's stat tiles are still there, and the footer carries every link the menu has.
- **Accessibility.** One `h1`. Text stays real text; word spans are inline. Canvases and the
  manifesto duplicate are `aria-hidden`. Focus outline 2 px ink (cream on loam), 2 px offset.
  Tap targets at least 48 px. Every text pair in section 1 passes AA.
- **Performance.** No third-party scripts or trackers. Canvases pause when off screen and
  when the tab is hidden, and draw at most at device pixel ratio 2. Target Lighthouse 90+ on
  mobile.
- **Phone first.** Check 375 px. No horizontal page scroll; check each poster line too.
- **Public pages are English, with no dark mode.** Home, Pricing, Download and Contact also exist in Hindi under `/hi`
  (`app/(hi)/hi/`, words in `lib/landing/content-hi.ts`, still to be checked by a native speaker). The header's language
  switch goes to the same page in the other language (`lib/site/locale.ts`), and each pair names the other with
  `hreflang`. Hindi pages set `lang="hi"` and use Noto Sans Devanagari instead of Anton and Martian Mono: no all caps, no
  letter spacing (`hi.css`). The font loads only when a `/hi` page is open. `/delete-account` shows each part in English
  then Hindi. About, Privacy and Terms stay English only. The signed-in app has English and Hindi and a dark mode (section 5).
- **The app's own screens.** Sign in, sign up and check email use these tokens (section 2b).
  Every signed-in page, the dashboard included, uses the app look in section 5 instead.

---

## 3b · Phone app (v2.1, proposed 6 Nov 2026)

**Superseded on 27 Nov 2026 by section 5** (light body, slate header, orange actions). Kept for history.
Only the start flow and the splash below still apply.

**Status:** proposed by Manish under the deadline override; **Manish confirms or changes it.**
It brings the phone app in line with the public site (section 2). Tokens are in `apps/mobile/src/theme.ts`.

- **Ground and cards.** Every screen sits on `cream`; cards are `paper` with a 1 px `hair` border and a
  16 px radius. Inputs are `paper` with a 10 px radius. Red stays a mark, never body text.
- **Type.** Anton (bundled, `src/ui/fonts.ts`) for screen titles, the header title, the wordmark and
  tutorial titles only; the system font for everything else, 16 px body.
- **Buttons** (`src/ui/Pill.tsx`): pills at least 48 px tall. Red with ink text for the one main action on
  a screen, ink for normal actions, line for a second action, cream on loam.
- **Icons** (`src/ui/Icon.tsx`): one fixed set from MaterialCommunityIcons, always beside a word and hidden
  from screen readers.
- **Start.** Native splash (loam, logo) → brand splash (logo, wordmark, one line; 1.5 s, a tap skips) →
  signed out: the four-slide tutorial on the first open only (`alarsio.onboarding.seen.v1` in
  AsyncStorage), then Sign in; signed in: Today. "How Alarsio works" on Sign in and on Help reopens it.
- **Sign in.** Loam band with logo and wordmark over a rounded cream form.
- **Today.** A sync chip under the date that is always shown (`syncChip` in `sync/status-text.ts`: All sent
  / N waiting to send / N need attention), an icon beside each row label, pill buttons below the cards.

## 4 · App screens: the app console, v4 "warm glass"

**Retired on 27 Nov 2026 by section 5.** The web dashboard now draws in the section 5 look. Everything below
is kept for history only; the file names and class names it mentions (`console.css`, `cx-*`, `ax-*`) still exist,
but the colours, glass, pill navigation and shadows do not.

**Status: Accepted by Ishant, 7 Nov 2026, under the deadline override in CLAUDE.md. Manish to confirm
after 15 Nov.** It replaces v3 (the grey console with a sidebar, #176, 6 Nov), which replaced "Warm print,
calm" (30 Oct); both are in git history. Why: Ishant chose a warmer, more polished dashboard look from a
reference shot. We took its patterns (warm ground, frosted cards, pill navigation, light display numbers,
stat cards with bars, tinted alert rows), not its brand or content. The landing page keeps its own look (sections 1 to 2a)
and the sign-in pages use warm glass too (section 2b); every signed-in page uses this console.

### Tokens (scoped to `.app`, in `app/(app)/console.css`)

| Token | Value | Use | Contrast |
| :-- | :-- | :-- | :-- |
| `--cream` (page) | `#F6F3EF` plus a fixed peach glow (`rgb(239 73 60 / .10)`) bottom right | Page ground | — |
| `--glass` | `rgb(255 255 255 / .72)`, 14 px backdrop blur, 1 px white border | Cards, stat cards, the pill track, the bar | — |
| `--ink` | `#1C1917` | Text, primary buttons, the current segment | 17.2:1 on white |
| `--muted` | `#57534E` | Secondary text, inactive pills | 7.6:1 on white |
| `--faint` | `#78716C` | Labels, footnotes, breadcrumb | 4.8:1 on white, 4.5:1 on the page |
| `--hair` / `--line-strong` | `#E7E1DA` / `#D6CFC7` | Borders on solid surfaces / inputs | — |
| `--accent` | `#EF493C` (Alarsio red-orange) | The logo tile, progress bars, alert squares, the focus ring on inputs | never body text |
| `--red-deep` | `#B42318` | Error text | 6.5:1 on white |

- **Type:** Inter only. Page title **light 300**, 40 px (30 px on a phone), tracking −0.025em. Stat values
  light 300, 38 px, with a 13 px unit. Card titles 15 px medium. No Anton and no uppercase mono in the app.
- **Shape:** cards 16 px radius, menus and alert rows 12 px, inputs 10 px; buttons, pills, tags and the
  segmented control are fully round. Shadow `0 1px 2px` plus a soft `0 8px 24px -12px`.
- **Motion:** none beyond a 150 ms colour change; none under reduced motion.
- Without `backdrop-filter`, glass falls back to near-solid white. Menus are always solid white.

### The frame

`components/app/app-frame.tsx` in the `(app)` layout. The layout reads the memberships once; the frame
takes the organisation from the page's `?org=` (a layout cannot read the query string).

- **Top bar, sticky, 64 px:** the logo tile and "Alarsio" on the left; the modules as **pills** in one
  glass capsule in the centre (`SidebarNav variant="pills"`; the current one is a white pill with a
  shadow); on the right the organisation switcher (avatar, name, role, chevrons → `/dashboard`) and a
  round **account** button (the email's initial) whose menu shows who is signed in and Sign out.
- **Search shortcut:** Ctrl+K (Cmd+K on a Mac) opens Search. Where there is a fine pointer and at least 1024 px,
  the header search button shows a `Ctrl K` hint (`cx-kbd`).
- **Under 1200 px** the nine pills do not fit, so they fold into a **Menu** button (the same links,
  stacked, with icons). Under 768 px the switcher moves into the Menu and the Menu spans the screen.
  Both menus are native `<details>`, so they work without JavaScript.
- **Breadcrumb** under the bar, above the title: a folder icon, the organisation, then the module.
- **No `?org=`** (the dashboard hub): no pills, no breadcrumb; the logo and the account button only.
- No sidebar, no bottom bar, and no sideways page scroll at 375 px.

**Which links a role sees:** the pills, the Menu and the dashboard read one list, `lib/dashboard/links.ts`
(tested by `links.test.ts`). RLS stays the boundary; a hidden link is only a convenience.

| Link | owner | project_manager | accountant | supervisor |
| :-- | :-: | :-: | :-: | :-: |
| Overview | ✓ | ✓ | | |
| Attendance | ✓ | ✓ | | |
| Daily reports | ✓ | ✓ | | ✓ |
| Sites | ✓ | ✓ | | |
| Materials | ✓ | ✓ | | |
| Workers | ✓ | ✓ | ✓ | |
| Wages | ✓ | | ✓ | |
| Team | ✓ | | | |
| Export | ✓ | | | |

### Home after sign-in

| Memberships | Where the user lands |
| :-- | :-- |
| None | the dashboard's Create organisation stepper (2c, 2d) |
| One | the home for their role: owner and project_manager `/overview`, accountant `/wages`, supervisor `/reports` |
| Several | the dashboard hub (2c), one card per organisation |

`homeFor()` in `lib/dashboard/memberships.ts` decides it, and the dashboard redirects.

### Components

In `components/app/`: `AppFrame`, `AppTopBar` (with `Brand`, `OrgSwitch`, `AccountMenu`, `Crumbs`),
`SidebarNav`, `Icon`, `PageHead`, `StatCard`, `Card`, `DataTable`, `StatusTag`, `Button` / `ButtonLink`
and `Notice`. A submit `Button` renders `PendingButton` (`pending-button.tsx`): while its form sends it is dimmed
(`aria-busy`) and a second tap does nothing. Fields stay in `v2-form.tsx`. A screen uses these pieces and does not restyle them.

- **Account menu** (`AccountMenu`, `NameForm`): the round button shows the initial of the person's name (else
  their email); the panel shows "Signed in as", the name and the email, a **Your name** field with Save
  (`updateMyName` in `app/(app)/account-actions.ts`, 1 to 120 characters, the person's own row only), then Sign out.
  "New user" (a profile made without a name) is never shown as a name.
- **Page head.** Light title, the note under it, and on the right an optional `aside` (a segmented control)
  and one action.
- **Segmented control** (`.ax-seg`): a glass capsule; the current item is ink with white text. The Overview
  uses it for Yesterday · Today (links to `?date=`).
- **Button.** Fully round, 40 px (44 px on touch). Primary: ink with white text. Secondary: white glass.
  There is no red button; a destructive action keeps its existing confirm step.
- **Field.** A 13 px label above a 40 px input on near-white, 10 px radius; focus is an ink border and a
  soft accent ring.
- **Notice.** A tinted glass strip with a small square: error is red (`role="alert"`), information blue
  (`role="status"`).
- **Status tag.** A round soft pill with a small square, three tones (`lib/app/status.ts`): **amber** asks
  someone to act, **green** is settled, **grey** is nothing yet.
- **Stat card.** The label and a round ↗ link to the page behind the number (`href`); a light number with
  its unit; a footnote line (`foot`, `footEnd`); and a bar (`progress`) with an accent fill, a hatched
  remainder and an ink marker. With nothing to measure (max 0) there is no bar. "To approve" and "Low
  stock" turn amber with a square when above 0.
- **Footnotes and bars show only counts the page loaded.** Never a trend, a target or a comparison we do not
  store. The Overview's come from `overviewStatDetails()` in `lib/overview/screen.ts` (tested): active of
  all sites, reports filed of active sites, days approved of active sites, and the number of sites with
  low stock.
- **Alert rows** (Overview "Alerts & tasks"): one tinted row per `needsYou()` item, the thing on top and
  the site under it, its action on the right. Peach with a red square for an item that needs a decision,
  amber for a flag, stock or visit, and one green "All clear" row when there is nothing.
- **Card.** Glass, 16 px radius, a title row without a divider. A table that is the card's only child runs
  nearly edge to edge.
- **Table.** A quiet header row in 12 px grey, faint row lines, row hover, numbers right-aligned. Under
  900 px it scrolls inside its card with the first column pinned on its own ground.
- **Empty state.** One sentence saying what is missing and the one action that fills it.

### Rules

- **Accessibility.** Section 3 applies: AA on every text pair, a visible focus ring, 44 px targets on
  touch. Every table header is a `<th scope>`, and the first cell of a row is its `<th scope="row">`.
  Icons are `aria-hidden`; the label beside each one carries the meaning.
- **Data.** A screen shows only data that already exists, read as the signed-in user under RLS (ADR-041:
  published views only). The Overview's "Headcount reported" sums `daily_report_status.headcount`.
- **Phone.** Check every page at 375 px.
- **Photos.** A report photo sits in a 4:3 box and loads lazily, so the page does not jump as images arrive.
- **No new colour.** Any colour or size not in this section updates this file in the same PR.
- **Out of scope:** the phone app (see section 5), dark mode, motion.

---

## 5 · App look: phone app and web dashboard

**Status:** agreed by Manish, 27 Nov 2026. This is the single source for the signed-in look of the phone app
(`apps/mobile/src/theme.ts`) and of the web dashboard (`apps/web`, moved on 27 Nov 2026). It replaces sections 3b
and 4. The landing page and the sign-in pages
keep the print brand (sections 1 to 2b). The phone keeps the wordmark and Anton on the splash, the tutorial and
Sign in only.

Light body, white cards, a dark slate header. Orange marks the one main action and the active tab. Status is
always a chip with an icon and a word, never colour alone.

### Colour

| Token | Value | Use | Contrast |
| :-- | :-- | :-- | :-- |
| `ground` | `#F6F7F9` | Screen background | — |
| `card` | `#FFFFFF` | Cards, inputs, rows | — |
| `text` | `#1F2937` | Body text | 14.7 : 1 on card |
| `muted` | `#4B5563` | Secondary text | 7.5 : 1 on card |
| `border` | `#E5E7EB` | Card and row hairline | — |
| `field` | `#6B7280` | Input and unselected-button border | 4.8 : 1 on card |
| `header` | `#1E293B` | Header bar and tab-bar text colour on dark | white text 14 : 1 |
| `headerMuted` | `#CBD5E1` | Secondary text on the header | 9 : 1 on header |
| `action` | `#F97316` | Main action fill (text on it is `text`) | 5.2 : 1 |
| `actionText` | `#C2410C` | Orange text or icon on light ground, active tab | 5.8 : 1 on card |
| `disabled` | `#6B7280` | Disabled button fill | 4.8 : 1 with `onDisabled` |
| `raised` | `#FFFFFF` | Menus and sheets | — |
| `focus` | `#1F2937` | Focus ring | 14.7 : 1 on card |
| `onHeader` | `#FFFFFF` | Text and icons on the header | 14 : 1 |
| `onAction` | `#1F2937` | Label on the orange action | 5.2 : 1 |
| `onDisabled` | `#FFFFFF` | Label on a disabled button | 4.8 : 1 |
| `strong` / `onStrong` | `#1E293B` / `#FFFFFF` | Selected segment, progress fill, done step | 14 : 1 |

Status chips (tint behind, text on it; each pair is checked in `theme.test.ts`). `text` is also the solid fill
of a selected register button, with `onSolid` on it:

| Tone | Tint | Text and solid | `onSolid` | Use |
| :-- | :-- | :-- | :-- | :-- |
| `ok` | `#DCFCE7` | `#166534` | `#FFFFFF` | Present, sent, checked in |
| `wait` | `#FEF3C7` | `#92400E` | `#FFFFFF` | Half day, waiting to send |
| `attention` | `#FEE2E2` | `#B91C1C` | `#FFFFFF` | Absent, needs attention, errors |
| `neutral` | `#E5E7EB` | `#374151` | `#FFFFFF` | Left, no status |

### Dark mode (proposed 4 Dec 2026, approved by Manish)

Same names as the light table, same orange, slate surfaces. It follows the system setting. A switch (System,
Light, Dark) lives in More → About on the phone and in the account menu on the web, and the choice stays on
the device or in the browser, never in the database. Every pair below is checked in `theme.test.ts` (the
phone's `palettes.dark`); the web values are the same hex in `app/globals.css` (`.app[data-theme="dark"]`).

| Token | Dark | Note |
| :-- | :-- | :-- |
| `ground` | `#0F172A` | Screen background |
| `card`, `header` | `#1E293B` | The header is the same slate as a card; the orange tab and its place keep it apart |
| `raised` | `#243044` | Menus, sheets, row hover |
| `text`, `muted` | `#F1F5F9`, `#CBD5E1` | |
| `border`, `field`, `focus` | `#334155`, `#94A3B8`, `#E2E8F0` | `border` is decorative; `field` and `focus` pass 3 : 1 as non-text |
| `onHeader`, `headerMuted` | `#F8FAFC`, `#CBD5E1` | |
| `action`, `actionText`, `onAction` | `#F97316`, `#F97316`, `#1F2937` | Orange text on dark is the same orange |
| `disabled`, `onDisabled` | `#334155`, `#CBD5E1` | |
| `strong`, `onStrong` | `#E2E8F0`, `#0F172A` | Reuses the focus colour: a light selected segment on a dark ground |

| Tone | Tint | Text and solid | `onSolid` |
| :-- | :-- | :-- | :-- |
| `ok` | `#143524` | `#86EFAC` | `#0F172A` |
| `wait` | `#422E13` | `#FCD34D` | `#0F172A` |
| `attention` | `#491F29` | `#FCA5A5` | `#0F172A` |
| `neutral` | `#334155` | `#CBD5E1` | `#0F172A` |

The web also has `hover` (`#F3F4F6` light, `#243044` dark) and flips Tailwind's neutral scale inside `.app[data-theme="dark"]`
so a page that still uses `text-neutral-600` reads.

### Motion

Short and meaningful: 150 to 250 ms, for a screen change, a press, a list insert, a menu or sheet opening, or content
arriving where its skeleton was. Nothing loops
except a loading indicator. Everything is off when the person turns on reduce motion (`prefers-reduced-motion` on the
web, the system setting on the phone). Saving and syncing show their state at once; no animation delays them.

- **Phone.** `useReducedMotion` and `FadeIn` (`ui/motion.tsx`) are the only motion tools: React Native `Animated`, native
  driver, no new library. The signed-in stack fades; tabs switch at once. A dialog or an opening form fades in. A list
  row fades in only if it arrives after the list first showed (`useNewRows`); rows already there never animate. Under
  reduce motion the stack and dialog use no animation and `FadeIn` shows at once. What takes a skeleton’s place goes in
  `Loaded` (same file), which fades it in.
- **Web.** CSS only, no library. An entrance sits inside `prefers-reduced-motion: no-preference`; the `reduce` block in
  `console.css` stops the loading bar, the button spinner and every transition in `.app`. A page fades in where its
  skeleton was (`.cx-still` opts a page out). A menu grows from the button that opened it. A button shows a spinner while
  it saves. The mark under a page’s tabs slides to the chosen tab; `tabs.tsx` measures where. On a wide screen the top
  bar search opens into a field; on a narrow one it stays a link.
- **Not animated:** the day register list, saving, syncing, and any status change.
- **States.** A text field has a 2 px `focus` border when focused, an `attention` border on error, and a flat `ground`
  box with a `border` outline and `muted` text when it cannot be edited. The header back button lights up while pressed.
  The active tab has the orange pill; orange stays on the main action and the active tab only.
- **Press.** Every button moves down 1 px while pressed. A disabled button does not. No animation, so it also shows under reduce motion.

### Type

- **Latin:** the system font (Roboto on Android, San Francisco on iOS). **Hindi:** Noto Sans Devanagari,
  bundled (regular and bold). Only two weights: regular and bold.
- **Scale:** title 22, heading 18, body 16, small 14, counter 28. Line height is 1.45 × the size, so Hindi
  marks are not clipped. Never a fixed height on text or a row; use `minHeight`.
- **Font scaling stays on**, capped at 1.4 ×, so a large setting does not break a row.
- **Digits and headings:** digits are equal width (`tabular-nums`) on the phone and in the web console, so amounts
  line up. A wrapped title balances its lines: `textBreakStrategy` on phone titles, `text-wrap: balance` on web `h1`–`h3`.

### Shape and spacing

- Space 4 / 8 / 12 / 16 / 24. Radius: input and chip 10, card 14, button 12. A card has a 1 px `border`, no shadow.
- Touch targets are at least 48 dp (iOS HIG asks for 44 pt). Safe-area insets apply to every screen, top and bottom.

### Components (`apps/mobile/src/ui/`)

- **ScreenHeader.** `header` bar, white 18 bold title, optional back and one right slot. Handles the top inset.
- **Button.** `primary` (`action` fill, `text` label), `secondary` (white, `field` border), `ghost` (text only).
  Busy shows a spinner and blocks taps.
- **Card, ListRow.** White card on `ground`. A row is at least 56 dp, with a title, one hint line, a trailing
  slot and a chevron when it opens something.
- **TextField.** Label above, white box, `field` border, `attention` border and message on error.
- **StatusBadge.** The status chips above, with an icon and a word.
- **EmptyState.** One sentence for what is missing, and the one action that fills it.
- **Register row.** Worker name, then three one-tap buttons P, ½, A (48 dp each). Selected: solid `ok`, `wait`
  or `attention` with white text. Unselected: white with a `field` border. Counters on top: Present, Absent, Left.
- **Bottom tabs.** Today, Sites, Reports, More. The active tab is `actionText` with a bold label; the others are `muted`.

### Language

English and Hindi (`apps/mobile/src/i18n/`). The device language is the default; a switch in More saves the
choice. A new string goes into both files in the same PR. Hindi text is checked by a native speaker before release.

**Voice (ADR-084).** Lead with what the owner gets: every site today without a call, and one trusted record
(attendance becomes wages, material becomes stock). Offline is one feature, said once as "Keeps working on a weak
signal". It is never a headline, a chip or the first step. Phone banners such as "No internet. Your work is saved on
this phone." are help text and stay.

The web dashboard has the same two languages (`apps/web/src/lib/i18n/`: `en.ts`, `hi.ts`, no library). The choice is a
cookie, `alarsio-lang`, set from the account menu or the account page; with no cookie the browser's language decides
(Hindi if it is first, else English). It is not stored in the database, so it is not shared with the phone's choice.
A new word goes into `en.ts` and `hi.ts` together; `i18n.test.ts` fails if a key or a `{placeholder}` is missing.
Hindi uses Noto Sans Devanagari after Inter, with taller lines (`.app[lang="hi"]` in `console.css`).

### Web dashboard (`apps/web`)

The same tokens, scoped to `.app` in `app/(app)/console.css` so the public pages are untouched. The `@theme`
block in `app/globals.css` carries the same names (`--color-ground`, `--color-card`, `--color-action`, and so on).

- **Menus (ADR-092 N10).** `lib/dashboard/links.ts` holds the lists and the roles; `frameNav` in `lib/app/nav.ts`
  picks the menu from the URL. A page joins a menu only once it exists, and a role sees only its own links.
  - *Company:* Dashboard, Sites, Payment requests, Team and access, Daily reports, Edit review, Export, Settings,
    Account. Under it, *All sites:* Attendance, Workers, Materials, Wages, Advances.
  - *Site,* when the page has `?site=` or is `/sites/<id>`: Dashboard (owner and project manager), Workers,
    Attendance, Materials, Wages, Advances, Daily reports. A site that is not approved has its Dashboard only.
- **Header.** Slate `header`, white text: the wordmark, then the picked site's name after "Back to Company", then the
  organisation switch and the account menu.
- **Sidebar (768 px and up).** White, fixed on the left, 248 px (216 px under 1024 px). The site switcher is on top; it
  keeps the page you are on when the other site has it. The current link is `actionText`, bold, on `hover`.
- **Phone width (under 768 px).** The four tabs, Today, Sites, Reports and More, sit in a fixed bottom bar. A Menu
  button in the header opens the sidebar's menus in a sheet. A strip under the header lists the site's pages, or
  those of the current section. The organisation switch moves into the account menu.
- **Buttons.** Main action: `action` fill with `text` label. Orange text on light ground is `actionText`.
- **Chips** (`StatusTag`, `lib/app/status.ts`). Green: done or fine. Amber: waiting for someone (needs approval,
  sent back). Red: needs attention (serious blocker, safety incident, low stock). Grey: nothing yet. Each has an
  icon and a word.
- **Attendance day.** Each entry shows P (green), ½ (amber), A (red) or L for leave (grey), as read-only chips.
  Counters on top: Present (present and half day) and Absent (absent and leave). The phone's "Left" counter
  (workers not yet marked) is not on the web, because the page does not load the roster.
- **Cards and tables.** White card, 1 px `border`, no shadow, radius 14. Table text is 14 px.

// The home page's words, in one place (docs/DESIGN.md v2.1, section 2). Every claim here is
// a feature in docs/FEATURES.md. No customer names, ratings, price figures or real-looking
// customer numbers until the pilot produces real ones. "Free during the pilot" is allowed.
// Figures inside the screen mocks and the heatmap are sample data and are labelled so.

export const HERO = {
  eyebrow: "For contractors running 2 to 20 sites",
  title: "See every site today, from one record you can trust.",
  lede:
    "Your supervisors record the day on an Android phone. You see every site's attendance, materials and daily report without calling anyone, and wages are built only from approved days.",
  note: "Free during the pilot · No card needed",
  // Also shown on the sign-in pages' dark panel.
  meta: ["Every site, every day", "2 to 20 sites", "Android and web", "For Indian contractors"]
};

// The product video under the hero. Silent, so everything it says is on screen.
export const VIDEO = {
  eyebrow: "See it in 30 seconds",
  title: "One site day, from check-in to wages.",
  src: "/video/alarsio-ad.mp4",
  poster: "/video/alarsio-ad-poster.webp",
  label: "A 30-second silent video: a supervisor's check-in, the owner's overview, daily reports and wage summaries in Alarsio.",
  caption: "Silent · 30 seconds · Screens from the live app"
} as const;

export const MARQUEE = [
  "Every site, every day",
  "Wages from approved days only",
  "Built for 2 to 20 sites",
  "Android phone and web",
  "Download all your data any time"
];

export const PROBLEMS = {
  eyebrow: "The problem",
  title: "By month end, the site's day is lost.",
  items: [
    { title: "Attendance lives in notebooks and WhatsApp", body: "Each site keeps it its own way. Someone in the office types it up again, from photos of pages." },
    { title: "Pay day turns into a fight over days", body: "Nobody can show which days a worker was present, who checked, or why the total is what it is." },
    { title: "Materials arrive with no record", body: "Cement and steel come in, get used, and the stock on paper never matches the stock on site." }
  ]
};

export const FEATURES = {
  eyebrow: "One phone, six records",
  title: "Everything the site records, in one app.",
  items: [
    { title: "Overview", body: "Every site for one day: who is present, who is absent, which reports are in, cement left and what needs you.", role: "Owner · web" },
    { title: "Check in", body: "The supervisor checks in at the site. The phone notes whether they were inside the site boundary.", role: "Supervisor · phone" },
    { title: "Day register", body: "Mark everyone present in one tap, then change only the exceptions.", role: "Supervisor · phone" },
    { title: "Daily report", body: "Work done, blockers, safety and photos. Headcount comes from the register.", role: "Supervisor · phone" },
    { title: "Materials", body: "Receipts, usage and stock for each site, with a warning when stock runs low.", role: "Supervisor · phone" },
    { title: "Wage summary", body: "Rate, payable days, overtime and adjustments, built from approved attendance only.", role: "Accountant · web" }
  ]
};

export type RoleCard = { role: string; where: string; does: string; sees: string; cta: { label: string; href: string } };

/** The anchor id of a role's card on the home page ("Project manager" becomes "role-project-manager"). */
export function roleId(role: string): string {
  return `role-${role.trim().toLowerCase().replace(/\s+/g, "-")}`;
}

export const ROLES = {
  eyebrow: "Four roles",
  title: "Each person sees only their part.",
  cards: [
    { role: "Owner", where: "Web", does: "Creates the company, its sites and its team.", sees: "Every site, every day, and wages. Downloads all the company's data.", cta: { label: "Book a free demo", href: "/demo" } },
    { role: "Project manager", where: "Phone and web", does: "Approves or sends back each attendance day and report.", sees: "Reports and attendance of the sites the owner assigns to them.", cta: { label: "Get the app", href: "/download" } },
    { role: "Supervisor", where: "Phone", does: "Checks in, marks the register, files the report, logs materials.", sees: "Only the sites assigned to them.", cta: { label: "Get the app", href: "/download" } },
    { role: "Accountant", where: "Web", does: "Runs wage periods, locks them and exports CSV or Excel.", sees: "Approved attendance and wages.", cta: { label: "Sign in", href: "/sign-in" } }
  ] satisfies RoleCard[]
};

export const STEPS = {
  eyebrow: "How it works",
  title: "From the first site to the first wage sheet.",
  items: [
    { title: "Book a free demo", body: "We check your company, then create your account and add the first site with you." },
    { title: "Invite your team", body: "Send each person an invite link. Their role decides what they see." },
    { title: "Add your workers", body: "Type them in, or import your list from a CSV file saved from Excel." },
    { title: "Record the day on site", body: "Check in, register, report and materials, from the supervisor's phone. The owner sees it the same day." },
    { title: "Approve, lock and pay", body: "Approved days become wages. The accountant locks the period; only the owner can reopen it, with a reason." }
  ]
};

// The day record slip: one value per phase. The home page shows the last phase; the status
// words are the phone's own, in the order the phone shows them.
export const DAY_RECORD = {
  eyebrow: "Keeps working on a weak signal",
  title: "We never say sent until it's sent.",
  body:
    "Every record is saved on the phone the moment it is typed, and sent when a connection comes back. The phone says \"On the server\" only once the server has accepted it.",
  header: "Day record · Baner Residency, Tower A",
  name: "Wed 28 Oct",
  rows: [
    { label: "Record", values: ["7f3a-91c2", "7f3a-91c2", "7f3a-91c2", "7f3a-91c2"] },
    { label: "Server", values: ["pending", "on the server", "on the server", "on the server"] },
    { label: "Approved", values: ["—", "—", "—", "28 Oct"] }
  ],
  cues: ["Checked in, inside the site boundary", "Everyone present, two exceptions", "Report filed", "Day approved"],
  status: ["Saved on this phone, waiting to send", "Sending…", "On the server", "Approved, ready for wages"]
};

export const HEATMAP = {
  eyebrow: "Every site, every day",
  title: "See a site's whole season at a glance.",
  body: "Each square is one day at one site: darker means more of the roster was present. Tap a day to see it.",
  caption: "Sample site, sample data"
};

export const TRUST = {
  eyebrow: "Your data",
  title: "Records you can stand behind.",
  items: [
    { title: "Only your company sees it", body: "Every rule is enforced in the database, not just hidden in the app." },
    { title: "Corrections never overwrite", body: "Stock and wage records only grow: a correction is a new entry beside the old one." },
    { title: "Take it with you", body: "The owner can download all of the company's data as CSV files at any time." },
    { title: "No ads, no selling", body: "We use no advertising cookies. Crash reports carry no names, phone numbers or locations. Your site records are not for sale." }
  ]
};

export const FAQ: { q: string; a: string }[] = [
  { q: "Does it really work without internet?", a: "Yes. Check-in, attendance, the daily report and materials are saved on the phone first and sent when it finds a connection. The phone says \"On the server\" only once the server has the record." },
  { q: "Which phones does it run on?", a: "Android phones, for the pilot. The office uses the web app in any modern browser." },
  { q: "Who sees what?", a: "There are four roles: owner, project manager, supervisor and accountant. Everyone but the owner sees only the sites assigned to them, and every rule is enforced in the database, not just hidden in the app." },
  { q: "Can a supervisor mark attendance from home?", a: "Check-in records whether the phone was inside the site boundary, and every attendance day needs a project manager's approval before it counts for wages. Nobody approves a day they recorded." },
  { q: "Can I bring my worker list from Excel?", a: "Yes. Save the sheet as a CSV file and import it on the Workers page. A template file shows the columns." },
  { q: "What does it cost?", a: "It is free during the pilot, and no card is needed to start. You can download all of your company's data at any time." },
  { q: "How do I get an account?", a: "Book a free demo. Accounts are created during assisted pilot onboarding after the demo: we check your company, create your account and set up your first site with you. Sign in is for people we have already set up." },
  { q: "Is it in Hindi?", a: "Mostly. This website has Hindi pages for Home, Pricing, Download and Contact. The Android app's screens are in Hindi and English; some error messages, such as sign-in, are in English. Tell us which language your supervisors need." },
  { q: "Can I take my data out?", a: "Yes. The owner can download all of the company's data as CSV files at any time, and wage summaries export to CSV and Excel." }
];

// The pricing page. The pilot is free, and any later fee is agreed in writing (Terms, "Fees"). The
// only figure is the illustrative one in the FAQ. The comparison rows state only what the product does today.
export const PRICING = {
  eyebrow: "Pricing",
  title: "Free during the pilot. Any fee is agreed in writing first.",
  lede: "No card is needed to start. We talk about price on the demo call, and nothing is charged until you have agreed it in writing.",
  includes: [
    { title: "The whole app", body: "Check-in, day register, daily report, materials, overview and wage summaries, on Android and the web." },
    { title: "No card to start", body: "We create your account after the demo call. You pay nothing during the pilot." },
    { title: "Your data is yours", body: "The owner can download all of the company's data as CSV files at any time." }
  ],
  compare: {
    title: "Alarsio, paper, and WhatsApp with Excel.",
    columns: ["What you need", "Paper notebook", "WhatsApp and Excel", "Alarsio"],
    rows: [
      { label: "All sites at once", cells: ["Visit each notebook", "Scroll through chats", "One overview of every site for each day"] },
      { label: "Wages", cells: ["Counted again by hand", "Counted again by hand", "Built from approved attendance only"] },
      { label: "Changing an old entry", cells: ["A page can be rewritten", "Any cell can be edited", "Stock and wage corrections are new entries beside the old one"] },
      { label: "Weak signal on site", cells: ["Works", "Chats wait for signal; sheets are typed up later", "Works. Saved on the phone, sent later"] }
    ],
    note: "Paper and Excel cost nothing, and everyone knows them. Alarsio is free during the pilot."
  },
  faq: [
    { q: "What does the free pilot include?", a: "The whole app: attendance and its approval, daily reports, materials, wage summaries and data export. No card needed." },
    { q: "When does billing start?", a: "Only after the pilot ends and we both agree in writing. It never starts automatically." },
    { q: "What will it cost after the pilot?", a: "Illustrative: ₹999 per active site per month, so 5 active sites would be ₹4,995 a month. This is an example, not a quote. The exact fee is agreed in writing, based on your number of active sites." },
    { q: "Is GST included?", a: "No. The illustrative figure above excludes GST. 18% GST is extra, as applicable." },
    { q: "What about cancelling and refunds?", a: "There is no lock-in during the pilot, and nothing is charged, so there is nothing to refund. If you move to a paid plan, its cancellation and refund terms go in the same written agreement." },
    {
      q: "Can I export or delete my data?",
      a: "Yes. The owner can download attendance, wage and other company records as CSV files at any time, and open them in Excel. You can ask us to delete your account. Company records stay after one person's account is deleted; to close the whole company, write to us.",
      link: { href: "/delete-account", label: "Delete your account" }
    }
  ]
};

export const CTA = {
  title: "Run 2 to 20 sites? Book a free demo.",
  body: "Tell us about your sites. We'll call or WhatsApp you, show you Alarsio and set up your first site with you.",
  note: "Free during the pilot. No card needed.",
  primary: { label: "Book a free demo", href: "/demo" },
  secondary: { label: "Sign in", href: "/sign-in" },
  download: { label: "Download Android app", href: "/download" }
};

// No results yet: this says what the pilot will measure. Real results go in pilot-proofs.ts.
export const PILOT = {
  eyebrow: "Early pilot",
  title: "Pilot Program: What we measure with you",
  body: "Alarsio is in early pilot. We don’t publish fake reviews or inflated customer counts—every screen above uses sample data. Instead, we run a focused pilot on 1–2 active sites and track four numbers together.",
  metrics: [
    { title: "Attendance-to-wage time", body: "Time spent at the end of a cycle turning site attendance into a clean wage sheet." },
    { title: "Wage disputes", body: "Number of corrections or arguments over missing or wrong days." },
    { title: "Daily report rate", body: "Percentage of working days that end with a report and photos sent in." },
    { title: "Supervisor onboarding", body: "Time it takes a supervisor to log their first real site day on their own." }
  ],
  invite: "Are you an early contractor? Join the pilot and become a reference partner.",
  cta: { label: "Become a reference partner", href: "/demo" }
};

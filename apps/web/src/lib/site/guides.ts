// The four guides under /resources. General practice for small contractors, in plain words.
// NEEDS Manish's review (and a native speaker for each Hindi summary) before they are promoted.
// No statistics, no customer stories and no legal rates: where a rule differs by state it says so.

export type GuideSection = { id: string; title: string; paragraphs?: string[]; bullets?: string[]; steps?: string[] };

export type Guide = {
  slug: string;
  title: string;
  description: string;
  /** The date the text last changed, as YYYY-MM-DD. */
  updated: string;
  intro: string;
  sections: GuideSection[];
  /** How Alarsio does this, in one short paragraph. Only what the app does today. */
  alarsio: string;
  hindi: { title: string; points: string[] };
};

const UPDATED = "2026-12-07";

export const GUIDES: Guide[] = [
  {
    slug: "site-attendance-without-paper",
    title: "Site attendance without paper",
    description: "How a contractor can record who was on site each day without a paper register, and what to check before trusting the numbers.",
    updated: UPDATED,
    intro: "A paper register works until the month ends. Then someone has to read it, add it up and argue about it. This guide shows a simple way to record attendance on a phone, even where the signal is weak.",
    sections: [
      {
        id: "why-paper-breaks",
        title: "Why paper registers break down",
        bullets: [
          "Names are written at different times, sometimes the next morning from memory.",
          "Every site keeps its own format, so the office retypes each page.",
          "Nothing shows who wrote an entry or when, so a wage dispute has no answer."
        ]
      },
      {
        id: "what-to-record",
        title: "What one day's record should hold",
        bullets: [
          "The site and the date.",
          "Each worker: present, half day or absent.",
          "Who marked it, and when.",
          "Whether a second person has approved it."
        ]
      },
      {
        id: "steps",
        title: "Five steps to start",
        steps: [
          "List each worker once, with their trade and daily rate.",
          "Mark the register on the day, at the site, not later in the office.",
          "Let someone other than the supervisor approve the day.",
          "Never overwrite an old entry. Add a correction beside it.",
          "At month end, compare the wage sheet with the approved days only."
        ]
      },
      {
        id: "no-signal",
        title: "When the signal is weak",
        paragraphs: [
          "Save the record on the phone first and send it when a connection returns. Keep two times: when it was recorded and when it was sent. The recorded time is the one that matters."
        ]
      }
    ],
    alarsio: "In Alarsio the supervisor checks in at the site, marks the day register in one tap and changes only the exceptions. The phone saves everything first and sends it when the network returns. Wages are built from approved attendance only.",
    hindi: {
      title: "हिंदी में सार: बिना कागज़ के साइट की हाज़िरी",
      points: [
        "कागज़ का रजिस्टर महीने के अंत में झगड़े की वजह बनता है।",
        "रोज़ का रिकॉर्ड उसी दिन, साइट पर भरें: कौन हाज़िर, आधा दिन या गैर-हाज़िर।",
        "किसने लिखा और कब, यह दर्ज रहना चाहिए। दिन को कोई दूसरा व्यक्ति मंज़ूर करे।",
        "पुरानी एंट्री न मिटाएँ। सुधार नई एंट्री के रूप में जोड़ें।",
        "सिग्नल कमज़ोर हो तो फ़ोन में सेव करें और बाद में भेजें।"
      ]
    }
  },
  {
    slug: "how-to-calculate-daily-wages",
    title: "How to calculate daily wages",
    description: "A plain way to work out what each daily-wage worker is owed: days, half days, overtime and advances, with a worked example.",
    updated: UPDATED,
    intro: "Most site wages are days worked times a daily rate, minus what was already paid. The sum is easy. The hard part is agreeing on the days. This is a general guide, not legal advice.",
    sections: [
      {
        id: "basic-sum",
        title: "The basic sum",
        paragraphs: ["Wage = days worked × daily rate. Count a full day as 1 and a half day as 0.5. Then subtract advances."],
        bullets: [
          "Sample figures, not a recommended rate: a mason at ₹800 a day works 24 full days and 2 half days.",
          "Days = 24 + (2 × 0.5) = 25. Wage = 25 × ₹800 = ₹20,000.",
          "He took an advance of ₹3,000. Amount to pay = ₹20,000 − ₹3,000 = ₹17,000."
        ]
      },
      {
        id: "overtime",
        title: "Overtime",
        paragraphs: [
          "Agree the overtime rate with the worker before the work, and write it down. The rules differ by state and by contract, so check your state's notified minimum wages and the terms of your contract."
        ]
      },
      {
        id: "advances",
        title: "Advances and deductions",
        bullets: [
          "Keep each advance as its own line with a date, never as a changed day count.",
          "Show deductions separately from the earned amount, so the worker can see both.",
          "Do not deduct anything the worker has not agreed to."
        ]
      },
      {
        id: "check-first",
        title: "Check the days before you pay",
        steps: [
          "Use only days that someone other than the supervisor has approved.",
          "Settle any disputed day before the sheet is final.",
          "Lock the period once it is paid, so the days cannot change quietly.",
          "If a mistake is found later, record a correction as a new line."
        ]
      }
    ],
    alarsio: "Alarsio builds the wage summary from approved attendance only: rate, days due, overtime and adjustments. An accountant locks the period, and only the owner can reopen it, with a reason.",
    hindi: {
      title: "हिंदी में सार: दिहाड़ी की गिनती",
      points: [
        "मज़दूरी = काम के दिन × दैनिक दर। पूरा दिन 1, आधा दिन 0.5 गिनें।",
        "एडवांस को अलग लाइन में तारीख के साथ लिखें और कुल रकम से घटाएँ।",
        "ओवरटाइम की दर काम से पहले तय करें और लिखें। नियम राज्य और अनुबंध पर निर्भर हैं।",
        "सिर्फ़ मंज़ूर किए गए दिन गिनें, और भुगतान के बाद अवधि लॉक करें।",
        "यह सामान्य जानकारी है, कानूनी सलाह नहीं।"
      ]
    }
  },
  {
    slug: "material-stock-control-basics",
    title: "Material stock control basics",
    description: "Three numbers and four habits that keep the cement, steel and sand on your books close to what is really on site.",
    updated: UPDATED,
    intro: "Cement and steel are money. When the book says 200 bags and the site has 150, the gap is either a missing record or a missing bag. You cannot tell which unless you record both sides.",
    sections: [
      {
        id: "three-numbers",
        title: "Three numbers per material, per site",
        bullets: ["Received: what came in, checked against the delivery slip.", "Used: what was issued to work.", "Left: received minus used. This is what the book should show."]
      },
      {
        id: "habits",
        title: "Four habits",
        steps: [
          "Record a delivery the moment it arrives, and check the quantity against the slip.",
          "Record usage the same day it is issued, not at the end of the week.",
          "Count the real stock on a fixed day each week and compare it with the book.",
          "Fix a difference with a correction entry. Never rewrite an old one."
        ]
      },
      {
        id: "reorder",
        title: "Know when to reorder",
        paragraphs: [
          "For each material, pick a low level that still leaves enough for the delivery time. When the stock falls to it, order again. A warning at that level saves a day of idle workers."
        ]
      }
    ],
    alarsio: "Alarsio records what is received, used and left for each site, and warns you when stock falls low. Corrections are new entries beside the old one, so the history stays intact.",
    hindi: {
      title: "हिंदी में सार: सामान के स्टॉक की मूल बातें",
      points: [
        "हर सामान के तीन आँकड़े रखें: आया, लगा और बचा।",
        "डिलीवरी आते ही रिकॉर्ड करें और पर्ची से मात्रा मिलाएँ।",
        "इस्तेमाल उसी दिन लिखें, हफ़्ते के अंत में नहीं।",
        "हर हफ़्ते तय दिन असली स्टॉक गिनकर किताब से मिलाएँ। फ़र्क को नई एंट्री से सुधारें।",
        "कम होने की एक सीमा तय करें, ताकि मज़दूर बिना सामान के न बैठें।"
      ]
    }
  },
  {
    slug: "daily-site-report-checklist",
    title: "Daily site report checklist",
    description: "What a short daily site report should hold, so an owner can read it in a minute and still know what happened.",
    updated: UPDATED,
    intro: "A good daily report is short and the same every day, on every site. The owner should be able to read it in a minute and know whether to call.",
    sections: [
      {
        id: "checklist",
        title: "The checklist",
        bullets: [
          "Date, site and weather.",
          "Headcount: how many workers were on site. Take it from the register, not from memory.",
          "Work done today, by area.",
          "Work that is stuck, and what it is waiting for.",
          "Materials received and used.",
          "Safety: any incident or near miss, and any talk given to the team.",
          "Photos of the main work.",
          "Plan for tomorrow.",
          "Who filed the report, and when."
        ]
      },
      {
        id: "habits",
        title: "Habits that make reports useful",
        steps: [
          "File it at the same time every day, before the supervisor leaves site.",
          "Keep it to what happened. Leave out long explanations.",
          "Use the same format on every site, so reports can be compared.",
          "Say what is blocked first. It is what the owner can act on."
        ]
      }
    ],
    alarsio: "The daily report in Alarsio holds the work done, blockers, safety notes and photos. The headcount comes from the day register, so the two cannot disagree. The owner sees every site's report in one overview.",
    hindi: {
      title: "हिंदी में सार: रोज़ की साइट रिपोर्ट",
      points: [
        "रिपोर्ट छोटी और हर दिन, हर साइट पर एक जैसी हो।",
        "तारीख, साइट, मौसम, कितने मज़दूर, हुआ काम और रुका हुआ काम लिखें।",
        "सामान का आना-जाना, सुरक्षा की कोई घटना और मुख्य काम की फ़ोटो जोड़ें।",
        "कल की योजना लिखें, और यह भी कि रिपोर्ट किसने और कब भरी।",
        "रोज़ एक तय समय पर भरें, साइट छोड़ने से पहले।"
      ]
    }
  }
];

export const guideBySlug = (slug: string) => GUIDES.find((g) => g.slug === slug);

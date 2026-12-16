# SiteSetu vs Alarsio: gap analysis and roadmap (16 Dec 2026)

Source: SiteSetu (Apna Infotech) demo to Manish and Nikhil, 15 Dec 2026, 12:57-13:13. Call transcript plus 45 screenshots from the screen recording.

## Context
On 15 Dec 2026, Manish had a call with SiteSetu (Apna Infotech), a competitor. The transcript shows **they demoed SiteSetu to Manish**, as if to a buyer. It was not an Alarsio demo.
- Call transcript: `C:\Users\manis\Downloads\Call recording Apna Infotech 261215 125955.m4a.txt`
- The screen recording transcript is empty: the video has no speech.

Goal: a deep product and engineering gap analysis, plus a roadmap for Manish, Anuradha and Nikhil.

## What SiteSetu showed (from the transcript)
- **Permissions:** set per user and per site. Each module is on or off, rates and payments can be hidden, and a per-user back-date edit window (same day, 5 days, and so on) is set separately for attendance, entries and payments. The admin controls everything, and supervisor and admin see the same app, limited by permissions.
- **Attendance:**
  - per worker, or per labour contractor;
  - daily or monthly;
  - overtime hours (8/10/12/15);
  - paid leave;
  - an Excel register per site per month.
- **Employee:**
  - a ledger (working days, paid, balance);
  - a profile with Aadhaar, PAN and bank documents;
  - a yearly performance record with increments;
  - an all-sites employee list.
- **Money:**
  - a site cash ledger: sent to the site, spent, and the balance held by the site in-charge, with a photo per entry;
  - **payment requests** from the site to the office, which replace WhatsApp;
  - a "site entry" or "office entry" choice for each payment;
  - other daily expenses (ration, water) with a bill photo;
  - a bank Excel import.
- **Party (vendor) ledger:** purchases, payments and balance. Material: bought, used, stock, and vouchers.
- **DPR with targets:** total work, % done, and the daily rate needed to finish on time.
- **Also:**
  - work orders and subcontractor ledgers;
  - rented vehicles, diesel and mileage, transport quotes;
  - a store with tools issued and returned;
  - a task desk with comments;
  - a GST invoice to the client;
  - entry history (edits and deletes).
- **Platforms:** Android and web.
- **Pricing:** by number of sites, plus manager logins, plus the modules bought. Modular.

## What the video shows (screen recording, 12:57 to 1:13 PM)
- **Who:** Nikhil was on the call too. SiteSetu is a web app at sitesetu.in/managesite/*.php (PHP). The demo company is "AP Construction Private Limited"; there is an English switch and a date at the top.
- **Admin left menu:** Dashboard, Site List, Payment Request, Materials Request, Users & Access, Daily Progress Report, Profile Edits, Entry History, Performance Review, Performance Settings, Emp. without Rate, All Site Emp. Search.
- **Dashboard:**
  - a yellow banner: "DPR not filled today on 1 site with running work", with a link;
  - tiles for total sites, payment requests, material requests, employees, vehicles, parties and subcontractors;
  - Present today (workers and vehicles), Used today (₹);
  - a site-wise balance bar (credit, debit, net) and an "expenses by head" donut.
- **User Sites:**
  - each user has an Entry Limit and an Attendance Limit in days, per site;
  - a Permissions button opens a long checklist per module: Employee (Only LC), LC view/rate/bank-Aadhaar-PAN-GST/payment own entries, Labour Contractor view/add/edit, Work Order view/edit, Employee Payment all users or own entries, Bulk Payment Upload (Excel), Vehicle, Fuel.
- **Work Progress (DPR):**
  - from/to, site and work filters;
  - a "DPR Not Filled" list for today and yesterday ("3 work items running, last DPR 27-11");
  - Site Performance: "33%, 67 pts behind", Critical / No DPR work.
- **Site List:** site code, user count, Open and Edit.
- **All Site Search:** tabs for Party, Sub Contractor, Employee, Labour Contractor, Fuel Party, Transporter and Vehicle Owner; each person row has Payment and View buttons.
- **Site panel left menu:** Dashboard, Employee, Party, Materials, Other Expenses, Vehicle, Fuel, Transportation, Sub Contractor, DPR, Store, Team Task, Company Invoice, Entry History.
- **Site Cash:**
  - Credit ₹10.6L in, Debit ₹6.2L out, Balance ₹4.4L, by module, with a dated statement;
  - each entry has date, module, name, description, entered by, the tag "Cash / Office entry", and bills and photos.
  - "Office entry" means paid by the office, so it shows on both sides and does not change the site balance.
- **Payment Requests:** Requested 6 / Pending 0 / Paid 6; "press Mark Paid and enter the amount"; Excel, PDF and Print exports.
- **Sheet 3 (1:04 to 1:07):**
  - **Mark Attendance:** a date stepper, "Mark all Present", the filters All, Not marked, Present and Paid Leave, and search by name, emp ID or father's name. Each row has Present plus an Hours button and shows S/O, Direct or LC.
  - **Attendance Register:** a month grid with P, L and A, and Excel export.
  - **Employee profile:** a document upload with Aadhaar photos. "Cannot delete: has transactions, mark Quit".
  - **Performance:** a yearly rating, attendance %, overtime, service, salary, and "Increment & Bonus (admin only)".
  - **Labour Contractor page:**
    - buttons for Entry, Bulk Payment, Request and Pending;
    - tabs for Payment, Employees, Attendance, Details, Documents and Work Order;
    - working days 16, earned ₹9,000, credit, debit ₹4,300, balance ₹4,700.
- **Sheet 4 (1:07 to 1:10):**
  - **Parties:** a list with credit, debit and balance. Each party (for example JD Enterprise) has credit ₹1.43L, debit ₹25k, balance ₹1.18L, a statement, material history, documents, work orders, and Entry / Request / Pending buttons.
  - **Materials:** in stock and minimum quantity, "below minimum qty", royalty items, sub-items, and a Voucher (Debit).
  - **Employee List:**
    - counts: working 13, direct 5, contractor 8, present today 2;
    - New Employee, Mark Attendance, Bulk Salary Upload, Paid Leave, Performance, Summary, Transfer Employee;
    - each row has Payment, View and More.
  - **Other Expenses:** each entry is quantity × rate (sugar, milk), with entered by and Office entries.
  - **Vehicle:** attendance, owner, machine list, fuel transactions, fuel party.
  - **Sub Contractors:** work entry, work types, payments and balance.
  - **Store:** items with stock, minimum quantity, machinery and sub-items.
  - **Team Task:** due date, Overdue "8 days late", Mark Done and Chats.
- **Sheet 5 (1:10 to 1:13):**
  - **Entry History:**
    - edited and deleted entries, with old and new values;
    - each has a Pending or Checked state, so the admin reviews every edit;
    - filters for user, module and dates.
  - **Site Permissions:**
    - 82 permissions in groups: Attendance Direct/LC, Monthly attendance, Paid Leave, Performance, Vehicle, Fuel, Sub Contractor, Transportation, Party, Site Transfer, Verification (PAN/Aadhaar/Bank/GST);
    - a special "Office Entry button";
    - **day limits per user per site:** Entry/Edit Day Limit 5 and Attendance Day Limit 5 ("0 = today only, admins never limited").
  - **Pricing (sitesetu.in/price), per year plus GST:**
    - Base ₹7,999 (1 site, 2 manager logins, core modules);
    - Starter ₹14,999 (2 sites, 3 logins);
    - Growth ₹39,999 (5 sites, 8 logins, "most popular");
    - Pro ₹79,999 (15 sites, 20 logins, all 11 modules);
    - Enterprise custom.
  - **Price calculator:**
    - +₹3,000 per extra site and +₹1,800 per extra login;
    - add-ons for Labour Contractor ₹6k, Payroll ₹9k, Employee Performance, Materials ₹5k, Store ₹5k, Vehicle ₹4k, Fuel ₹3k, Transportation ₹3k, Sub Contractor ₹7k, Company Invoice;
    - "Workers and entries unlimited";
    - CTAs "Get quotation on WhatsApp" and "Book a free demo".
- **UI read:** dense and table-heavy, built for desktop office staff. Many modules, many fields. Strong on money control and accountability (who entered, office or site, photo proof).

## Alarsio today (main, 16 Dec)
- **Have:**
  - sites;
  - attendance with check-in, geofence, register, mark all present;
  - workforce, with paste to add workers;
  - wages from approved attendance, with a lock;
  - materials (used, received, balance, 3 taps);
  - cash book and advances (2 to 3 taps);
  - daily report with photos;
  - an audit trail;
  - owner Today (two days, absent names, cement left, cash this week);
  - a WhatsApp day summary;
  - Hindi.
- **Fixed** 4 roles, not configurable permissions. Material requests sit behind a flag.
- **None of:** vendor ledger, payment requests, DPR targets or %, overtime, leave, worker documents, subcontractors, vehicles and fuel, store, GST invoice, tasks.

## Analysis (the core finding)
1. **SiteSetu sells money control to the office. Alarsio sells field capture to the site.** Every SiteSetu screen answers "where did each rupee go, who entered it, can I trust it":
   - site cash balance with the in-charge;
   - office or site entry;
   - party, contractor and subcontractor balances;
   - payment requests;
   - an edit review queue;
   - back-date limits;
   - a photo on every entry.

   The owner (our buyer) pays for exactly this. Alarsio's money side is thin: a cash book, advances, and wages.
2. **Your 3 real asks are SiteSetu's 3 strongest areas:** payment requests + vendor ledger, permissions, and DPR targets. So the market signal is real, not copying.
3. **Price problem.** Alarsio is ₹999 per site per month, which is ₹11,988 a year per site. SiteSetu Base is ₹7,999 a year for 1 site, and Growth is ₹8,000 a site a year at 5 sites, with unlimited workers and entries. We are about 1.5x the price with fewer money features. Either cut the price or win clearly on something.
4. **Where Alarsio is better, and we must keep it:**
   - phone speed (2–3 taps);
   - Hindi;
   - owner Today;
   - WhatsApp day summary;
   - no data loss on a weak signal;
   - RLS security;
   - wages built from approved attendance with a lock;
   - a cleaner UI.

   SiteSetu is dense PHP desktop tables: hard for a supervisor on a phone.
5. **Architecture conflicts.**
   - Vendor ledger and payment requests sit in post-MVP Procurement and Approvals (rule 4).
   - Per-user permissions clash with "four roles only".
   - DPR targets touch BOQ.

   The 9-module rule was set for the MVP deadline. Now that Alarsio is a startup, it needs a deliberate scope ADR, not a silent creep.

## Push-back (grilling)
- **Do not copy breadth.** SiteSetu has 82 permissions and 11 paid add-ons. Copying them brings back Sir's "too many taps" problem. Build the 3 asked items in the Alarsio way: fast on the phone, owner sees it on Today.
- **Permissions:** keep the 4 roles. Add only what was asked: (a) hide rates and amounts per user, (b) a back-date edit limit per user per site (0 = today only), (c) a review queue for edits. Do not build an 82-box matrix.
- **The foundation is broken.** The phone sync bug is open, and the live database is behind. A pilot with no data proves nothing. Fix these before any new feature.
- **Say no for now:** vehicles, fuel, store, GST invoice, performance or increments, team tasks, transport. Revisit only when a paying owner asks.
- **Worker Aadhaar/PAN documents:** these are sensitive under the DPDP law. Only with an ADR and a security review.

## Roadmap by phase

There are no dates. A phase starts only when the previous phase's exit check is met. Work inside a phase runs in parallel, one owner per item.

### Phase 0 · Foundation: real data reaches the owner
- **Manish + Nikhil:** find and fix the root cause of the phone sync bug (#377, `fix/mobile-session-lost`), and merge it.
- **Manish:** apply the missing migrations to production (`supabase db push --dry-run` first), then build and ship the next pilot APK.
- **Anuradha:** write the owner checks for live data: what the owner must see on Today after a supervisor's day.

**Exit check:** one real supervisor uses the app for several working days, and the owner sees that data on Today without calling anyone.

### Phase 1 · Decide the scope
- **All three:** agree ADR-085 "Money control scope" (prompt: `docs/prompts/money-control-adr.md`). It decides:
  - whether the party ledger and payment requests become a narrow module or an extension of the cash book, and who owns it;
  - the permissions model without new roles;
  - DPR targets and their link to BOQ;
  - what we say no to.

**Exit check:** ADR-085 is Accepted, and FEATURES.md and ARCHITECTURE.md show the new scope.

### Phase 2 · Money control, permissions and progress
Each item is its own small PR. The three tracks run in parallel because they touch different modules.
- **Nikhil (Materials, Cash), prompt `nikhil-party-ledger.md`:**
  - a party ledger, where material received from a party is a credit and a payment is a debit;
  - payment requests from the site (amount, party, photo) that the owner marks paid, synced to the phone;
  - an Office or Site entry tag on the cash book;
  - site cash balance and pending requests on owner Today.
- **Manish (Identity, Workforce, Attendance, Wages), prompt `manish-permissions-contractor.md`:**
  - per-user "hide rates and amounts", enforced on the server;
  - a back-date edit limit per user per site;
  - labour contractor grouping and a contractor ledger;
  - overtime hours;
  - a month register Excel export.
- **Anuradha (Daily Reporting, Audit), prompt `anuradha-dpr-targets.md`:**
  - DPR work items with a target, % done and the daily rate needed;
  - "DPR not filled today" on owner Today;
  - an edit review queue (pending or checked) on top of the audit trail.

**Exit check:** for each item, the owner can answer its question on Today or in at most 3 taps. Every field entry still takes 3 taps or fewer and saves on a weak signal. A pilot owner has used it.

### Phase 3 · Prove value and price it
- **Everyone:**
  - review the pilot with a real owner: what they used, what they ignored;
  - cut anything not used.
- **Manish:** rethink pricing (a per-year plan, compared with SiteSetu's Base and Growth plans).
- **Nikhil + Anuradha:** Excel and PDF exports that owners actually ask for.

**Exit check:** an owner agrees to pay at the new price.

### Parked until a paying owner asks
Vehicles, fuel, store, GST invoice, performance and increments, team tasks, transport. Worker Aadhaar/PAN documents need their own ADR and a security review first (DPDP law).

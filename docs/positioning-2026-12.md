# Positioning, Dec 2026: text to copy

Follows ADR-084. Offline is one feature, never the pitch. Every claim below is a feature that runs today. No price figures in this text (the pilot is free; any fee is agreed in writing). The one public figure is the illustrative one in the pricing FAQ.

## Pitches

**One line**
- EN: Alarsio lets a contractor see every site today, from one trusted record.
- HI: Alarsio से हर साइट आज ही देखें, एक भरोसेमंद रिकॉर्ड से।

**Two lines**
- EN: The owner sees attendance, materials and the daily report from every site without calling anyone. Attendance becomes wages and material becomes stock, in place of WhatsApp groups and paper registers.
- HI: मालिक बिना किसी को फ़ोन किए हर साइट की हाज़िरी, सामान और रोज़ की रिपोर्ट देखता है। हाज़िरी से मज़दूरी बनती है और सामान से स्टॉक, WhatsApp ग्रुप और कागज़ के रजिस्टर की जगह।

**30 seconds**
- EN: If you run 2 to 20 sites, the day is usually in notebooks, photos and WhatsApp chats. At month end someone types it all up, and pay day turns into a fight over days. With Alarsio your supervisor checks in on the phone, marks the register in one tap, files the daily report and logs materials. You see every site for the day: who is present, who is absent, which reports are in, how much cement is left. Approved attendance becomes the wage summary, and material records become stock. It keeps working on a weak signal, and it is free during the pilot. Book a demo at alarsio.com.
- HI: अगर आप 2 से 20 साइट चलाते हैं, तो दिन का हिसाब अक्सर नोटबुक, फ़ोटो और WhatsApp चैट में बिखरा रहता है। महीने के अंत में कोई उसे दोबारा टाइप करता है, और तनख्वाह के दिन दिनों पर झगड़ा होता है। Alarsio में सुपरवाइज़र फ़ोन पर चेक-इन करता है, एक टैप में रजिस्टर भरता है, रोज़ की रिपोर्ट देता है और सामान लिखता है। आप हर साइट का दिन देखते हैं: कौन हाज़िर है, कौन गैर-हाज़िर, कौन सी रिपोर्ट आई, कितना सीमेंट बचा। मंज़ूर हाज़िरी से मज़दूरी सारांश बनता है और सामान के रिकॉर्ड से स्टॉक। कमज़ोर सिग्नल में भी चलता है, और पायलट में मुफ़्त है। alarsio.com पर डेमो बुक करें।

## LinkedIn

**Headline (under 220 characters)**
Building Alarsio: see every construction site today, from one trusted record. Attendance becomes wages, material becomes stock.

**About**
I build Alarsio, a site operations app for small Indian contractors who run 2 to 20 sites.

Most sites keep the day in notebooks, photos and WhatsApp groups. At month end someone types it up, and wage disputes follow. Alarsio replaces that with one record. The supervisor checks in, marks attendance, files the daily report and logs materials on an Android phone. The owner sees every site for the day without calling anyone: who is present, which reports are in, what stock is left.

Approved attendance becomes the wage summary. Material records become stock. Corrections are new entries, never overwrites, and the owner can download all company data at any time. It keeps working on a weak signal and is available in English and Hindi.

We are running a free pilot. If you run sites and want to see it: alarsio.com

## GitHub repo description

See every construction site today from one trusted record. Attendance becomes wages, material becomes stock. For small Indian contractors. Next.js, Expo, Supabase.

## Play Store (not listed yet; the pilot APK is shared directly)

**Short description (80 characters max)**
Site check-in, attendance, daily reports and materials for contractors.

**Full description**
Alarsio is the site app for small Indian contractors who run 2 to 20 sites. What you record on the phone becomes one record the owner can trust.

For supervisors and project managers:
- Check in at the site. The phone notes whether you were inside the site boundary.
- Mark everyone present in one tap, then change only the exceptions.
- File the daily report with work done, blockers, safety notes and photos.
- Log materials that arrive and are used, and see when stock runs low.

For the owner (on the phone and the web):
- See every site for the day: who is present, who is absent, which reports are in, what needs you.
- Wage summaries are built only from approved attendance.
- Download all of your company's data as CSV at any time.

Keeps working on a weak signal: records save on the phone first and send when the signal returns. The phone says "On the server" only once the server has the record.

English and Hindi. Free during the pilot. Accounts are created for your team after a demo; book one at alarsio.com.

## Refresh Google (Search Console)

1. Open https://search.google.com/search-console and pick the property for https://www.alarsio.com.
2. Paste `https://www.alarsio.com/` in the top bar (URL inspection). Press Enter.
3. Click **Request indexing**. Wait for "Indexing requested".
4. Repeat for `/hi`, `/about`, `/download` and `/pricing`.
5. Do this after PR #396 is merged and deployed. Check the live page first (view source, look for "See every site today").
6. Google can take days to weeks to change the text in results. Requesting again does not make it faster. Check Sitemaps once: `/sitemap.xml` should show as read.

## Reply to the Codex feedback

(Written from the positioning change. The feedback text was not in the repo; edit this to match what it actually said.)

Thanks, this is fair. Mobile data is cheap, so "works offline" is not why a contractor buys. We changed the pitch. Alarsio now leads with two things: the owner sees every site today without calling anyone, and one trusted record turns attendance into wages and material into stock. Offline stays as one feature, "keeps working on a weak signal", because field capture must not lose data. We did not remove any sync behaviour. The decision is written down in ADR-084, and the website and the phone tour are updated.

import type { ReactNode } from "react";
import type { DocSection } from "@/components/site/doc";
import { SUPPORT_EMAIL } from "@/lib/site/contact";

// What the phone flow does: docs/specs/account-deletion.md (ADR-066). Keep the wording in step with it.

const REQUEST_SUBJECT = "Delete my Alarsio account";
const REQUEST_BODY = "Please delete my Alarsio account.\n\nName:\nEmail on the account (send from this email):\n";

export const REQUEST_MAILTO = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(REQUEST_SUBJECT)}&body=${encodeURIComponent(REQUEST_BODY)}`;

/** The English text, then the same in Hindi. */
function Both({ en, hi }: { en: ReactNode; hi: ReactNode }) {
  return (
    <>
      {en}
      <div lang="hi" className="da-hi">{hi}</div>
    </>
  );
}

export const deleteAccountSections: DocSection[] = [
  {
    id: "in-the-app",
    title: "Delete it in the app",
    body: (
      <Both
        en={
          <>
            <ol>
              <li>Open the Alarsio app and sign in. You need internet.</li>
              <li>Tap <strong>Profile</strong>.</li>
              <li>Tap <strong>Delete account</strong>.</li>
              <li>Read the screen, then type your password.</li>
              <li>Tap <strong>Delete account</strong> again to confirm. You are signed out at once.</li>
            </ol>
            <p>Send any records still waiting on your phone first. Records not sent are refused after your account is deleted.</p>
          </>
        }
        hi={
          <>
            <ol>
              <li>Alarsio ऐप खोलें और साइन इन करें। इंटरनेट चाहिए।</li>
              <li><strong>प्रोफ़ाइल</strong> पर टैप करें।</li>
              <li><strong>खाता हटाएँ</strong> पर टैप करें।</li>
              <li>स्क्रीन पढ़ें, फिर अपना पासवर्ड लिखें।</li>
              <li>पक्का करने के लिए फिर <strong>खाता हटाएँ</strong> पर टैप करें। आप तुरंत साइन आउट हो जाएँगे।</li>
            </ol>
            <p>पहले फ़ोन में रुके हुए रिकॉर्ड भेज दें। खाता हटने के बाद न भेजे गए रिकॉर्ड स्वीकार नहीं होंगे।</p>
          </>
        }
      />
    )
  },
  {
    id: "removed",
    title: "What is removed",
    body: (
      <Both
        en={
          <ul>
            <li>Your access to every company, at once.</li>
            <li>Your open site assignments. They are closed, not erased.</li>
            <li>Your name and phone number. Your name becomes &quot;Deleted user&quot;.</li>
            <li>Your sign-in. The account is closed and the email is changed.</li>
            <li>Open invites sent to your email.</li>
            <li>Your profile photo, if you added one.</li>
          </ul>
        }
        hi={
          <ul>
            <li>हर कंपनी में आपकी पहुँच, तुरंत।</li>
            <li>आपकी खुली साइट ज़िम्मेदारियाँ। वे बंद होंगी, मिटेंगी नहीं।</li>
            <li>आपका नाम और फ़ोन। नाम &quot;Deleted user&quot; हो जाएगा।</li>
            <li>आपका साइन-इन। खाता बंद होगा और ईमेल बदल दिया जाएगा।</li>
            <li>आपके ईमेल पर भेजे गए खुले इनवाइट।</li>
            <li>आपकी प्रोफ़ाइल फ़ोटो, अगर लगाई थी।</li>
          </ul>
        }
      />
    )
  },
  {
    id: "stays",
    title: "What stays",
    body: (
      <Both
        en={
          <>
            <ul>
              <li>The reports, attendance, cash and material entries you made. They no longer show your name.</li>
              <li>Audit records for at least 3 years, with your opaque user ID and no name or phone number in the snapshots.</li>
              <li>Site assignments that were already closed.</li>
            </ul>
            <p>Your company needs these records. Deleting your account cannot be undone.</p>
          </>
        }
        hi={
          <>
            <ul>
              <li>आपकी बनाई रिपोर्ट, हाज़िरी, कैश और माल की एंट्री। इन पर अब नाम नहीं दिखेगा।</li>
              <li>कम से कम 3 साल तक ऑडिट रिकॉर्ड, आपके यूज़र आईडी के साथ। इनमें आपका नाम या फ़ोन नंबर नहीं रहेगा।</li>
              <li>बंद हो चुकी साइट ज़िम्मेदारियाँ।</li>
            </ul>
            <p>आपकी कंपनी को ये रिकॉर्ड चाहिए। खाता हटाना वापस नहीं हो सकता।</p>
          </>
        }
      />
    )
  },
  {
    id: "sole-owner",
    title: "If you are the only owner",
    body: (
      <Both
        en={<p>The last owner of a company cannot delete their account. First make another person an owner on the web (Team page). Then delete your account.</p>}
        hi={<p>कंपनी का आख़िरी ओनर अपना खाता नहीं हटा सकता। पहले वेब पर किसी और को ओनर बनाएँ (टीम पेज)। फिर अपना खाता हटाएँ।</p>}
      />
    )
  },
  {
    id: "by-email",
    title: "Cannot open the app?",
    body: (
      <Both
        en={
          <>
            <p>
              Email us at <a href={REQUEST_MAILTO}>{SUPPORT_EMAIL}</a>. Write from the email address on your account and
              give your name.
            </p>
            <p>We reply to that address to check it is you. We do not change anything before that. The same rules apply, including the one for the only owner.</p>
          </>
        }
        hi={
          <>
            <p>
              हमें <a href={REQUEST_MAILTO}>{SUPPORT_EMAIL}</a> पर ईमेल करें। अपने खाते वाले ईमेल से लिखें और अपना नाम बताएँ।
            </p>
            <p>हम उसी पते पर जवाब देकर पक्का करते हैं कि यह आप हैं। उससे पहले कुछ नहीं बदलते। नियम वही रहेंगे, अकेले ओनर वाला नियम भी।</p>
          </>
        }
      />
    )
  }
];

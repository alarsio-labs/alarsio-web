// Builds the invite email. Pure, so it is unit tested without a mail server.
import { emailLayout } from "./layout";

/** The name a profile gets before its owner sets one (lib/profile.ts). */
const NO_NAME = "New user";

const ROLE_LABEL = {
  owner: "an owner",
  project_manager: "a project manager",
  supervisor: "a supervisor",
  accountant: "an accountant"
} as const;

export type InviteRole = keyof typeof ROLE_LABEL;

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function inviteLink(siteUrl: string, token: string): string {
  if (!/^[0-9a-f]{64}$/.test(token)) throw new Error("invalid invite token");
  return `${siteUrl.replace(/\/+$/, "")}/invite/${token}`;
}

type InviteParty = { orgName: string; inviterName: string; role: InviteRole };

function partyNames({ orgName, inviterName }: InviteParty) {
  // Names are typed by users, so strip line breaks from the subject.
  const clean = (value: string) => value.replace(/[\r\n]+/g, " ").trim();
  const rawInviter = clean(inviterName);
  // A profile with no name yet reads "New user"; saying that in an invite looks broken.
  return { org: clean(orgName), inviter: rawInviter && rawInviter !== NO_NAME ? rawInviter : null };
}

function leadLine(party: InviteParty): string {
  const { org, inviter } = partyNames(party);
  const role = ROLE_LABEL[party.role];
  return inviter ? `${inviter} invited you to join ${org} on Alarsio as ${role}.` : `You're invited to join ${org} on Alarsio as ${role}.`;
}

/** The message the owner sends on WhatsApp: a Hindi line first, then who invited whom, the link, and which address to use. */
export function buildInviteShare(input: InviteParty & { email: string; link: string; validHours: number }): string {
  return [
    "Alarsio पर जुड़ने के लिए यह लिंक खोलें।",
    leadLine(input),
    input.link,
    `Sign in or sign up with ${input.email}. The link works once and expires in ${input.validHours} hours.`
  ].join("\n\n");
}

/** Opens WhatsApp (the app on a phone, WhatsApp Web on a computer) with the text ready; the owner picks the chat. */
export const whatsappShareUrl = (text: string): string => `https://wa.me/?text=${encodeURIComponent(text)}`;

export function buildInviteEmail(input: InviteParty & { link: string; validHours: number }) {
  const { org, inviter } = partyNames(input);
  const role = ROLE_LABEL[input.role];
  const subject = inviter ? `${inviter} invited you to ${org} on Alarsio` : `You're invited to join ${org} on Alarsio`;
  const lead = leadLine(input);
  const expiry = `The link works once and expires in ${input.validHours} hours. It only works when you are signed in with the email address this was sent to, so forwarding it will not let anyone else in.`;
  const text = [lead, "", `Open this link to join: ${input.link}`, "", expiry].join("\n");

  const who = inviter ? `<strong>${escapeHtml(inviter)}</strong> invited you` : "You're invited";
  const html = emailLayout({
    preheader: `Join ${escapeHtml(org)} on Alarsio as ${role}.`,
    heading: `Join ${escapeHtml(org)}`,
    bodyHtml: `${who} to join <strong>${escapeHtml(org)}</strong> on Alarsio as ${role}.<br><br>Alarsio keeps site attendance, daily reports and materials in one place.`,
    button: { label: `Join ${escapeHtml(org)}`, href: escapeHtml(input.link) },
    footnote: expiry
  });
  return { subject, text, html };
}

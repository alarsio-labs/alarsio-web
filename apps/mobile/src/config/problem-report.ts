// "Report a problem" (ADR-076): the mail the phone prepares for support. Fixed fields only, so a
// name, a phone number or a place can never be added by accident. The user reads it before sending.

import { SUPPORT_EMAIL } from './support';

export interface ProblemInfo {
  appVersion: string;
  build?: string;
  /** Android release, e.g. "14". */
  androidRelease?: string;
  /** Phone make and model, e.g. "samsung SM-A135F". */
  model?: string;
  language: string;
  /** Unsent counts from this user's outbox; null when they could not be read. */
  unsent: { waiting: number; needFix: number } | null;
}

// Short and printable, so a stray value cannot smuggle in a long text.
const clean = (value: string | undefined, fallback = 'unknown') =>
  value?.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40) || fallback;

export function problemReportBody(info: ProblemInfo): string {
  const unsent = info.unsent
    ? [`Records waiting to send: ${info.unsent.waiting}`, `Records needing a fix: ${info.unsent.needFix}`]
    : ['Records waiting to send: could not read'];
  return [
    'What went wrong? Write here:',
    '',
    '',
    '--- Please keep the lines below. They hold no names, phone numbers or places. ---',
    `App version: ${clean(info.appVersion)} (build ${clean(info.build)})`,
    `Android: ${clean(info.androidRelease)}`,
    `Phone: ${clean(info.model)}`,
    `Language: ${clean(info.language)}`,
    ...unsent,
  ].join('\n');
}

export function problemReportUrl(info: ProblemInfo): string {
  const subject = 'Alarsio app problem';
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(problemReportBody(info))}`;
}

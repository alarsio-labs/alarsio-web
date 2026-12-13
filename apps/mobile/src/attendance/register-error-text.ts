import i18n from '../i18n';
import { RegisterError, type RegisterErrorCode } from './register';

// A fixed sentence per failure, never the error's own text.
const ERRORS = {
  status: 'register.error.status',
  overtime: 'register.error.overtime',
  overtime_needs_work: 'register.error.overtimeNeedsWork',
  note: 'register.error.note',
  reason_required: 'register.error.reasonRequired',
  reason_too_long: 'register.error.reasonTooLong',
  no_org: 'attendance.error.noOrg',
  locked: 'register.error.locked',
  not_locked: 'register.error.notLocked',
  no_change: 'register.error.noChange',
  no_entry: 'register.error.cannotChange',
  not_on_roster: 'register.error.cannotChange',
  bad_date: 'register.error.cannotChange',
} as const satisfies Record<RegisterErrorCode, string>;

export function errorText(error: unknown): string {
  return i18n.t(error instanceof RegisterError ? ERRORS[error.code] : 'attendance.error.saveFailed');
}

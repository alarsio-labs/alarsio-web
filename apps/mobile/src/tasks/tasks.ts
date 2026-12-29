// Team tasks on the phone (ADR-092, #481): what a task's lists and records look like. Days late are
// counted here, on India's date, so they stay right with no signal.

export type TaskBucket = 'overdue' | 'due_today' | 'upcoming' | 'done';
export const TASK_BUCKETS: readonly TaskBucket[] = ['overdue', 'due_today', 'upcoming', 'done'];

export class TaskError extends Error {
  constructor(readonly code: 'not_found' | 'comment') {
    super(code);
  }
}

const dayNumber = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000);

/** Days past the due date. `today` is India's date. A done task is not late. */
export function daysLate(dueOn: string, done: boolean, today: string): number {
  return done ? 0 : Math.max(dayNumber(today) - dayNumber(dueOn), 0);
}

export function taskBucket(dueOn: string, done: boolean, today: string): TaskBucket {
  if (done) return 'done';
  if (daysLate(dueOn, false, today) > 0) return 'overdue';
  return dueOn === today ? 'due_today' : 'upcoming';
}

/** A comment as typed, trimmed; refused when empty or over the server's 1000 characters. */
export function commentBody(text: string): string {
  const body = text.trim();
  if (body.length < 1 || body.length > 1000) throw new TaskError('comment');
  return body;
}

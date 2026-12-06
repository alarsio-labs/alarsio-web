import type { ErrorEvent } from '@sentry/react-native';

import { scrubEvent, scrubMessage } from '../scrub';

// An event that carries everything the scrubber must drop.
const hostile = {
  type: undefined,
  event_id: 'abc',
  timestamp: 1,
  platform: 'javascript',
  level: 'error',
  release: '0.1.1',
  environment: 'production',
  user: { id: 'u1', email: 'owner@firm.in', ip_address: '1.2.3.4' },
  breadcrumbs: [{ message: 'tapped Ramesh' }],
  contexts: { device: { model: 'Redmi', device_id: 'd1', name: 'Manish phone' }, app: { app_name: 'Alarsio' } },
  tags: { worker: 'Ramesh' },
  extra: { phone: '9876543210' },
  exception: {
    values: [
      {
        type: 'TypeError',
        value: 'Cannot read name of 9876543210 or owner@firm.in',
        mechanism: { type: 'onerror', handled: false, data: { path: '/workers/ramesh' } },
        stacktrace: {
          frames: [
            {
              filename: 'app:///index.android.bundle?token=secret',
              abs_path: 'app:///index.android.bundle',
              function: 'render',
              lineno: 3,
              colno: 4,
              in_app: true,
              vars: { workerName: 'Ramesh' },
              context_line: "const name = 'Ramesh'",
            },
          ],
        },
      },
    ],
  },
} as unknown as ErrorEvent;

describe('scrubEvent', () => {
  const out = scrubEvent(hostile)!;
  const json = JSON.stringify(out);

  it('keeps the type, stack position and app version', () => {
    expect(out.release).toBe('0.1.1');
    expect(out.exception?.values?.[0]).toMatchObject({ type: 'TypeError', mechanism: { type: 'onerror', handled: false } });
    expect(out.exception?.values?.[0]?.stacktrace?.frames?.[0]).toMatchObject({ function: 'render', lineno: 3, colno: 4, in_app: true });
  });

  it('drops user, breadcrumbs, contexts, tags and extra', () => {
    for (const key of ['user', 'breadcrumbs', 'contexts', 'tags', 'extra']) {
      expect(out).not.toHaveProperty(key);
    }
  });

  it('leaves no query string, phone, email, name, device id or source line anywhere', () => {
    for (const secret of ['token', '9876543210', 'owner@firm.in', 'Ramesh', 'abs_path', 'vars', 'context_line', 'ip_address', 'device_id', 'Manish']) {
      expect(json).not.toContain(secret);
    }
  });

  it('drops an event with no exception, such as a free-text message', () => {
    expect(scrubEvent({ type: undefined, message: 'Ramesh 9876543210' } as ErrorEvent)).toBeNull();
  });
});

describe('scrubMessage', () => {
  it('masks emails and phone-like numbers', () => {
    expect(scrubMessage('Call +91 98765 43210 or a@b.in')).toBe('Call [number] or [email]');
  });

  it('cuts a database row detail to nothing', () => {
    expect(scrubMessage('duplicate key: Key (phone)=(9876543210) already exists')).toBeUndefined();
  });

  it('caps the length', () => {
    expect(scrubMessage('x'.repeat(500))).toHaveLength(200);
  });
});

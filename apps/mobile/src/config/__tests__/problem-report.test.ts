import { problemReportBody, problemReportUrl, type ProblemInfo } from '../problem-report';

const info: ProblemInfo = {
  appVersion: '0.1.1',
  build: '2',
  androidRelease: '14',
  model: 'samsung SM-A135F',
  language: 'hi',
  unsent: { waiting: 3, needFix: 1 },
};

describe('problemReportBody', () => {
  it('holds the app, phone and sync facts', () => {
    const body = problemReportBody(info);
    expect(body).toContain('App version: 0.1.1 (build 2)');
    expect(body).toContain('Android: 14');
    expect(body).toContain('Phone: samsung SM-A135F');
    expect(body).toContain('Language: hi');
    expect(body).toContain('Records waiting to send: 3');
    expect(body).toContain('Records needing a fix: 1');
  });

  it('says so when the counts could not be read', () => {
    expect(problemReportBody({ ...info, unsent: null })).toContain('could not read');
  });

  it('uses "unknown" for what the phone does not tell', () => {
    const body = problemReportBody({ appVersion: '0.1.1', language: 'en', unsent: null });
    expect(body).toContain('(build unknown)');
    expect(body).toContain('Phone: unknown');
  });

  it('carries no field outside the list, even if the caller passes one', () => {
    const withExtras = { ...info, fullName: 'Ramesh Kumar', phone: '9876543210', lat: 19.07 };
    const body = problemReportBody(withExtras);
    expect(body).not.toMatch(/Ramesh|9876543210|19\.07/);
  });

  it('cuts a long or multi-line value to one short line', () => {
    const body = problemReportBody({ ...info, model: `${'x'.repeat(80)}\nsecret line` });
    expect(body).not.toContain('secret line');
    expect(body.split('\n').find((l) => l.startsWith('Phone: '))?.length).toBeLessThanOrEqual('Phone: '.length + 40);
  });
});

describe('problemReportUrl', () => {
  it('is a mailto to support with an encoded subject and body', () => {
    const url = problemReportUrl(info);
    expect(url.startsWith('mailto:alarsio.team@gmail.com?subject=Alarsio%20app%20problem&body=')).toBe(true);
    expect(decodeURIComponent(url.split('&body=')[1])).toBe(problemReportBody(info));
  });
});

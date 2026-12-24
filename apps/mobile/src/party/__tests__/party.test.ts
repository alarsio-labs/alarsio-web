import {
  PARTY_NAME_MAX,
  PartyError,
  buildBill,
  buildBillPayload,
  buildRequest,
  buildRequestPayload,
  cleanPartyName,
  parseBillPayload,
  parseRequestPayload,
  partyBalance,
  sameName,
  type BillLine,
} from '../party';

// ADR-085: the party account rules, with no database and no clock.

const PARTY = '11111111-0000-4000-8000-0000000000a1';
const OTHER = '11111111-0000-4000-8000-0000000000a2';
const SITE = '51000000-0000-4000-8000-000000000001';
const TODAY = '2026-12-17';

const input = (over: Record<string, string> = {}) => ({ partyId: PARTY, amount: '1500.50', note: '', entryDate: TODAY, ...over });
const codeOf = (work: () => unknown) => {
  try {
    work();
  } catch (error) {
    return error instanceof PartyError ? error.code : 'not_a_party_error';
  }
  return null;
};

describe('party names', () => {
  it('trims, and refuses a blank name or one over 100 characters', () => {
    expect(cleanPartyName('  Sharma Traders ')).toBe('Sharma Traders');
    expect(codeOf(() => cleanPartyName('   '))).toBe('name_required');
    expect(codeOf(() => cleanPartyName('x'.repeat(PARTY_NAME_MAX + 1)))).toBe('name_too_long');
    expect(cleanPartyName('x'.repeat(PARTY_NAME_MAX))).toHaveLength(PARTY_NAME_MAX);
  });

  it('counts characters as the database does, not UTF-16 units', () => {
    expect(cleanPartyName('😀'.repeat(PARTY_NAME_MAX))).toHaveLength(PARTY_NAME_MAX * 2);
    expect(codeOf(() => cleanPartyName('😀'.repeat(PARTY_NAME_MAX + 1)))).toBe('name_too_long');
  });

  it('treats names that differ only in letter case as the same', () => {
    expect(sameName('Sharma Traders', 'SHARMA traders')).toBe(true);
    expect(sameName('Sharma Traders', 'Sharma Trading')).toBe(false);
  });
});

describe('buildBill', () => {
  it('reads the rupees into exact paise and keeps the day', () => {
    expect(buildBill(input(), TODAY)).toEqual({ partyId: PARTY, entryDate: TODAY, amountPaise: 150050, note: null });
  });

  it('keeps a trimmed note, and stores a blank one as none', () => {
    expect(buildBill(input({ note: ' Cement ' }), TODAY).note).toBe('Cement');
    expect(buildBill(input({ note: '   ' }), TODAY).note).toBeNull();
  });

  it.each([
    ['no party', { partyId: '' }, 'party_required'],
    ['no amount', { amount: '' }, 'amount_required'],
    ['an amount that is not a number', { amount: 'ten' }, 'amount_invalid'],
    ['a zero amount', { amount: '0' }, 'amount_zero'],
    ['more than ₹10,00,000', { amount: '1000000.01' }, 'amount_too_large'],
    ['a date that is not a date', { entryDate: '2026-13-45' }, 'date_invalid'],
    ['a date in the future', { entryDate: '2026-12-18' }, 'date_future'],
    ['a note over 500 characters', { note: 'n'.repeat(501) }, 'note_too_long'],
  ])('refuses %s', (_name, over, code) => {
    expect(codeOf(() => buildBill(input(over), TODAY))).toBe(code);
  });
});

describe('the bill payload', () => {
  const stored = { partyId: PARTY, entryDate: TODAY, amountPaise: 150050, note: 'Cement', siteId: SITE, reversesId: null };

  it('is exactly what sync_party_entries reads, and reads back whole', () => {
    expect(buildBillPayload(stored)).toEqual({
      site_id: SITE,
      party_id: PARTY,
      entry_date: TODAY,
      amount_paise: 150050,
      note: 'Cement',
      reverses_id: null,
    });
    expect(parseBillPayload(buildBillPayload(stored))).toEqual(stored);
  });

  it.each([
    ['no party', { party_id: undefined }],
    ['an amount of text', { amount_paise: '150050' }],
    ['a fraction of a paisa', { amount_paise: 1.5 }],
    ['a zero amount', { amount_paise: 0 }],
    ['an impossible day', { entry_date: '2026-02-30' }],
    ['a note that is a number', { note: 5 }],
  ])('is not read back from a payload with %s', (_name, over) => {
    expect(parseBillPayload({ ...buildBillPayload(stored), ...over })).toBeNull();
  });
});

describe('buildRequest', () => {
  const ask = (over: Record<string, string> = {}) => ({ partyId: PARTY, amount: '500', note: '', ...over });

  it('reads the rupees into exact paise, and stores a blank note as none', () => {
    expect(buildRequest(ask({ amount: '500.5', note: '  ' }), 100000)).toEqual({ partyId: PARTY, amountPaise: 50050, note: null });
    expect(buildRequest(ask({ note: ' Cement ' }), 100000).note).toBe('Cement');
  });

  it('allows exactly what is owed, and refuses a paisa more', () => {
    expect(buildRequest(ask({ amount: '500' }), 50000).amountPaise).toBe(50000);
    expect(codeOf(() => buildRequest(ask({ amount: '500.01' }), 50000))).toBe('more_than_owed');
  });

  it('refuses anything when nothing is owed', () => {
    expect(codeOf(() => buildRequest(ask(), 0))).toBe('more_than_owed');
    expect(codeOf(() => buildRequest(ask(), -100))).toBe('more_than_owed');
  });

  it.each([
    [{ partyId: '' }, 'party_required'],
    [{ amount: '' }, 'amount_required'],
    [{ amount: '0' }, 'amount_zero'],
    [{ amount: '12.345' }, 'amount_invalid'],
    [{ note: 'a'.repeat(501) }, 'note_too_long'],
  ])('refuses %j with %s', (over, code) => {
    expect(codeOf(() => buildRequest(ask(over), 100000))).toBe(code);
  });
});

describe('the request payload', () => {
  const request = { partyId: PARTY, amountPaise: 50050, note: 'Cement' };

  it('is exactly what sync_payment_requests reads, and reads back whole', () => {
    expect(buildRequestPayload(SITE, request)).toEqual({ site_id: SITE, party_id: PARTY, amount_paise: 50050, note: 'Cement' });
    expect(parseRequestPayload(buildRequestPayload(SITE, request))).toEqual(request);
  });

  it.each([
    ['no party', { party_id: undefined }],
    ['an amount of text', { amount_paise: '50050' }],
    ['a fraction of a paisa', { amount_paise: 1.5 }],
    ['a zero amount', { amount_paise: 0 }],
    ['a note that is a number', { note: 5 }],
  ])('is not read back from a payload with %s', (_name, over) => {
    expect(parseRequestPayload({ ...buildRequestPayload(SITE, request), ...over })).toBeNull();
  });
});

describe('partyBalance', () => {
  let n = 0;
  const line = (over: Partial<BillLine> = {}): BillLine => ({
    recordId: `r${(n += 1)}`,
    partyId: PARTY,
    kind: 'bill',
    entryDate: TODAY,
    amountPaise: 10000,
    note: null,
    reversesId: null,
    status: 'synced',
    reason: null,
    cancelled: false,
    canCancel: false,
    canAddPhoto: false,
    ...over,
  });

  it('is the bills less the payments, per party', () => {
    const lines = [line(), line({ amountPaise: 5000 }), line({ kind: 'payment', amountPaise: 4000 }), line({ partyId: OTHER })];
    expect(partyBalance(lines, PARTY)).toEqual({ billedPaise: 15000, paidPaise: 4000, owedPaise: 11000 });
  });

  it('takes a cancelled bill back out, and goes below zero when paid ahead', () => {
    const lines = [line({ amountPaise: 3000 }), line({ reversesId: 'r1', amountPaise: 3000 }), line({ kind: 'payment', amountPaise: 500 })];
    expect(partyBalance(lines, PARTY).owedPaise).toBe(-500);
  });

  it('counts a bill still waiting to send, but not one the server refused', () => {
    const lines = [line({ status: 'pending' }), line({ status: 'rejected' }), line({ status: 'conflict' })];
    expect(partyBalance(lines, PARTY).owedPaise).toBe(10000);
  });
});

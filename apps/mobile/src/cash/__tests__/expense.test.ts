import { CashError, buildEntry, buildPayload, expenseAmount, parsePayload } from '../cash';

const input = { category: 'other', amount: '', note: '', entryDate: '2026-12-28', head: 'water', quantity: '2.5', rate: '40' };

describe('other expense', () => {
  it('makes the amount from quantity × rate', () => {
    const entry = buildEntry(input, '2026-12-28');
    expect(entry).toMatchObject({ head: 'water', quantity: 2.5, ratePaise: 4000, amountPaise: 10000 });
    const payload = buildPayload({ ...entry, siteId: 's', reversesId: null });
    expect(payload).toMatchObject({ head: 'water', quantity: 2.5, rate_paise: 4000 });
    expect(parsePayload(payload)).toMatchObject({ head: 'water', quantity: 2.5, ratePaise: 4000 });
  });

  it('takes a typed amount without a quantity', () => {
    const entry = buildEntry({ ...input, amount: '75', quantity: '', rate: '' }, '2026-12-28');
    expect(entry.amountPaise).toBe(7500);
    expect(entry.quantity).toBeUndefined();
  });

  it('drops the head on any other type', () => {
    const entry = buildEntry({ ...input, category: 'food', amount: '10' }, '2026-12-28');
    expect(entry.head).toBeUndefined();
    expect(entry.amountPaise).toBe(1000);
  });

  it('refuses a quantity without a rate, and a zero quantity', () => {
    expect(() => buildEntry({ ...input, rate: '' }, '2026-12-28')).toThrow(new CashError('rate_required'));
    expect(() => expenseAmount('0', '40')).toThrow(new CashError('quantity_invalid'));
  });
});

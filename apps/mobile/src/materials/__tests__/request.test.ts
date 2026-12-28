import { MovementError } from '../movement';
import { buildRequest, buildRequestPayload, parseRequestPayload } from '../request';

const CEMENT = 'a1000000-0000-4000-8000-000000000001';
const input = (over: Partial<Parameters<typeof buildRequest>[0]> = {}) => ({
  materialId: CEMENT,
  quantity: '40',
  note: '',
  ...over,
});

describe('buildRequest', () => {
  it('reads the quantity into exact thousandths and trims the note', () => {
    expect(buildRequest(input({ quantity: '12.5', note: '  for the slab ' }))).toEqual({
      materialId: CEMENT,
      quantityMilli: 12500,
      note: 'for the slab',
      neededBy: null,
    });
  });

  it('treats a blank note as no note', () => {
    expect(buildRequest(input({ note: '   ' })).note).toBeNull();
  });

  it('refuses what the server would refuse, with the quantity\'s own code', () => {
    const bad: [Partial<Parameters<typeof buildRequest>[0]>, string][] = [
      [{ quantity: '' }, 'quantity_required'],
      [{ quantity: '0' }, 'quantity_zero'],
      [{ quantity: '-3' }, 'quantity_negative'],
      [{ quantity: '1,5' }, 'quantity_invalid'],
      [{ quantity: '1234567890' }, 'quantity_too_large'],
      [{ note: 'x'.repeat(501) }, 'note_too_long'],
    ];
    for (const [over, code] of bad) {
      expect(() => buildRequest(input(over))).toThrow(expect.objectContaining({ code }));
      expect(() => buildRequest(input(over))).toThrow(MovementError);
    }
  });

  it('counts the note in characters, as the database does', () => {
    expect(buildRequest(input({ note: '😀'.repeat(500) })).note).toHaveLength(1000);
    expect(() => buildRequest(input({ note: '😀'.repeat(501) }))).toThrow(expect.objectContaining({ code: 'note_too_long' }));
  });
});

describe('the payload sync_material_requests reads', () => {
  it('is the material, the quantity as a number, and the note only when there is one', () => {
    expect(buildRequestPayload({ materialId: CEMENT, quantityMilli: 12500, note: null, neededBy: null })).toEqual({
      material_id: CEMENT,
      quantity: 12.5,
    });
    expect(buildRequestPayload({ materialId: CEMENT, quantityMilli: 40000, note: 'Urgent', neededBy: '2026-10-25' })).toEqual({
      material_id: CEMENT,
      quantity: 40,
      note: 'Urgent',
      needed_by: '2026-10-25',
    });
  });

  it('reads back what it wrote, and refuses anything that is not a request', () => {
    const request = { materialId: CEMENT, quantityMilli: 12500, note: 'Urgent', neededBy: '2026-10-25' };
    expect(parseRequestPayload(buildRequestPayload(request))).toEqual(request);
    expect(parseRequestPayload({ material_id: '', quantity: 1 })).toBeNull();
    expect(parseRequestPayload({ material_id: CEMENT, quantity: '1' })).toBeNull();
    expect(parseRequestPayload({ material_id: CEMENT, quantity: 0 })).toBeNull();
    expect(parseRequestPayload({ material_id: CEMENT, quantity: -2 })).toBeNull();
    expect(parseRequestPayload({ material_id: CEMENT, quantity: 1, note: 5 })).toBeNull();
    expect(parseRequestPayload({ kind: 'usage', material_id: CEMENT, quantity: 1, occurred_on: '2026-10-20' })).toEqual({
      materialId: CEMENT,
      quantityMilli: 1000,
      note: null,
      neededBy: null,
    });
  });
});

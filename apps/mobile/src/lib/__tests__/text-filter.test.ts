import { filterByText } from '../text-filter';

const workers = [
  { name: 'Ramesh Kumar', code: 'W-001', trade: 'Mason' },
  { name: 'Suresh Yadav', code: 'W-002', trade: 'Carpenter' },
  { name: 'रमेश', code: 'W-003', trade: null },
];
const fields = (w: (typeof workers)[number]) => [w.name, w.code, w.trade];

describe('filterByText', () => {
  it('returns everything for an empty or blank query', () => {
    expect(filterByText(workers, '', fields)).toHaveLength(3);
    expect(filterByText(workers, '   ', fields)).toHaveLength(3);
  });

  it('matches any field, ignoring case', () => {
    expect(filterByText(workers, 'RAMESH', fields).map((w) => w.code)).toEqual(['W-001']);
    expect(filterByText(workers, 'w-002', fields).map((w) => w.name)).toEqual(['Suresh Yadav']);
    expect(filterByText(workers, 'carp', fields)).toHaveLength(1);
  });

  it('needs every word to match', () => {
    expect(filterByText(workers, 'kumar mason', fields)).toHaveLength(1);
    expect(filterByText(workers, 'kumar carpenter', fields)).toHaveLength(0);
  });

  it('finds Hindi names and skips empty fields', () => {
    expect(filterByText(workers, 'रमेश', fields).map((w) => w.code)).toEqual(['W-003']);
    expect(filterByText(workers, 'null', fields)).toHaveLength(0);
  });

  it('does not change the list it is given', () => {
    const copy = [...workers];
    filterByText(workers, 'ramesh', fields);
    expect(workers).toEqual(copy);
  });
});

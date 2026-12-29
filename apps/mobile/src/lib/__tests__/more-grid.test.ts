import { moreGrid } from '../more-grid';

const keys = (...args: Parameters<typeof moreGrid>) => moreGrid(...args).flatMap((g) => g.keys);

describe('moreGrid (#474)', () => {
  it('groups a supervisor’s site screens', () => {
    expect(moreGrid('capture', [])).toEqual([
      { group: 'money', keys: ['cash', 'advances'] },
      { group: 'stock', keys: ['materials'] },
      { group: 'team', keys: ['checkIn', 'workerMonths'] },
    ]);
  });

  it('shows material requests only when that add-on is on', () => {
    expect(keys('capture', [])).not.toContain('materialRequests');
    expect(keys('capture', ['material_requests'])).toContain('materialRequests');
    expect(keys('capture', ['store'])).toContain('store');
    expect(keys('capture', ['material_requests'])).not.toContain('store');
    expect(keys('capture', ['subcontractors'])).toContain('subcontract');
    expect(keys('capture', [])).not.toContain('subcontract');
    expect(keys('capture', ['vehicles'])).toContain('vehicles');
    expect(keys('capture', [])).not.toContain('vehicles');
    expect(keys('capture', ['team_tasks'])).toContain('tasks');
    expect(keys('capture', [])).not.toContain('tasks');
  });

  it.each(['web', 'none'] as const)('gives the %s role nothing', (access) => {
    expect(moreGrid(access, ['material_requests'])).toEqual([]);
  });
});

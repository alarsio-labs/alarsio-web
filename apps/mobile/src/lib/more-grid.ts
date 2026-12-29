// What a site's More tab offers: only screens that exist, for a role that may use them, with their add-on on.

import type { CaptureAccess } from '../auth/role';
import type { AddOnModule } from '../sync/pull';

export type GridGroup = 'money' | 'stock' | 'team';
export type GridKey = 'cash' | 'advances' | 'materials' | 'materialRequests' | 'store' | 'subcontract' | 'vehicles' | 'tasks' | 'workerMonths' | 'checkIn';

const ITEMS: { key: GridKey; group: GridGroup; module?: AddOnModule }[] = [
  { key: 'cash', group: 'money' },
  { key: 'advances', group: 'money' },
  { key: 'materials', group: 'stock' },
  { key: 'materialRequests', group: 'stock', module: 'material_requests' },
  { key: 'store', group: 'stock', module: 'store' },
  { key: 'vehicles', group: 'stock', module: 'vehicles' },
  { key: 'checkIn', group: 'team' },
  { key: 'tasks', group: 'team', module: 'team_tasks' },
  { key: 'subcontract', group: 'team', module: 'subcontractors' },
  { key: 'workerMonths', group: 'team' },
];

export function moreGrid(access: CaptureAccess, modulesOn: readonly AddOnModule[]): { group: GridGroup; keys: GridKey[] }[] {
  // Only supervisors have site screens on the phone (ADR-050).
  if (access !== 'capture') return [];
  return (['money', 'stock', 'team'] as const).map((group) => ({
    group,
    keys: ITEMS.filter((i) => i.group === group && (!i.module || modulesOn.includes(i.module))).map((i) => i.key),
  }));
}

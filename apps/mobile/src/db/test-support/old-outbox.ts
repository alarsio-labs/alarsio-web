import type { DeviceDb } from '../device-db';

/**
 * Writes an outbox row the way an older app version did, with no `site_id`. `enqueue`
 * cannot be used on a database that is behind the current migrations.
 */
export function insertOldOutboxRow(
  db: DeviceDb,
  entity: string,
  recordId: string,
  authorId: string,
  payload: Record<string, unknown>,
) {
  return db.run(
    `insert into outbox (entity, record_id, author_id, payload, created_at, updated_at)
     values (?, ?, ?, ?, 'x', 'x')`,
    [entity, recordId, authorId, JSON.stringify(payload)],
  );
}

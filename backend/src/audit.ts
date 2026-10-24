import type { Db, Tx } from './db.js';

export interface AuditEntry {
  actorId: string | null;
  action: string;
  objectType: string;
  objectId?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Writes an audit event inside the caller's transaction so the log and the change commit together
 * ("감사 로그 누락 없음"). Under the request role, RLS forces actor_id to equal the session user.
 */
export async function audit(tx: Tx, e: AuditEntry): Promise<void> {
  await tx.query(
    'INSERT INTO audit_events (actor_id, action, object_type, object_id, metadata) VALUES ($1, $2, $3, $4, $5)',
    [e.actorId, e.action, e.objectType, e.objectId ?? null, JSON.stringify(e.metadata ?? {})],
  );
}

/** For failures whose own transaction rolls back (e.g. rejected uploads): log on a separate service tx. */
export async function auditDetached(db: Db, e: AuditEntry): Promise<void> {
  await db.asService((tx) => audit(tx, e));
}

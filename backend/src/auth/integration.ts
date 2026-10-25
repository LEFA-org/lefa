import { createHash, randomBytes } from 'node:crypto';
import type { Actor, Db, Role } from '../db.js';

/** Litor connection tokens (S7 ECO-01): shown once, stored as a hash, revocable, time-limited. */
export const INTEGRATION_TTL_DAYS = 180;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export function newIntegrationToken() {
  const token = `litor_${randomBytes(32).toString('base64url')}`;
  return { token, hash: hashToken(token), hint: token.slice(-4) };
}

export async function resolveIntegration(db: Db, token: string): Promise<{ actor: Actor; connectionId: string } | null> {
  return db.asService(async (tx) => {
    const { rows } = await tx.query<{ id: string; user_id: string; roles: Role[] | null }>(
      `UPDATE integration_connections c SET last_used_at = now()
        FROM users u
       WHERE c.token_hash = $1 AND c.revoked_at IS NULL AND c.expires_at > now() AND u.id = c.user_id AND u.deleted_at IS NULL
       RETURNING c.id, c.user_id, (SELECT array_agg(role) FROM user_roles r WHERE r.user_id = c.user_id) AS roles`,
      [hashToken(token)]);
    const row = rows[0];
    return row ? { actor: { userId: row.user_id, roles: row.roles ?? [] }, connectionId: row.id } : null;
  });
}

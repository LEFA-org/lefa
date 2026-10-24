import { createHash, randomBytes } from 'node:crypto';
import type { Actor, Db, Role } from '../db.js';

export const SESSION_COOKIE = 'lefa_session';
export const SESSION_TTL_DAYS = 30;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export async function createSession(db: Db, userId: string, meta: { ip?: string; userAgent?: string }) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86400_000);
  await db.asService((tx) =>
    tx.query(
      'INSERT INTO sessions (user_id, token_hash, expires_at, ip, user_agent) VALUES ($1, $2, $3, $4, $5)',
      [userId, hashToken(token), expiresAt, meta.ip ?? null, meta.userAgent?.slice(0, 300) ?? null],
    ),
  );
  return { token, expiresAt };
}

export async function revokeSession(db: Db, token: string) {
  await db.asService((tx) =>
    tx.query('UPDATE sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL', [hashToken(token)]),
  );
}

/** Resolves a session token to an actor (service path: sessions are invisible to lefa_app). */
export async function resolveSession(db: Db, token: string | undefined): Promise<Actor | null> {
  if (!token) return null;
  return db.asService(async (tx) => {
    const { rows } = await tx.query<{ user_id: string; roles: Role[] | null }>(
      `SELECT s.user_id, array_agg(r.role) FILTER (WHERE r.role IS NOT NULL) AS roles
         FROM sessions s
         JOIN users u ON u.id = s.user_id AND u.deleted_at IS NULL
         LEFT JOIN user_roles r ON r.user_id = s.user_id
        WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now()
        GROUP BY s.user_id`,
      [hashToken(token)],
    );
    const row = rows[0];
    if (!row) return null;
    return { userId: row.user_id, roles: row.roles ?? [] };
  });
}

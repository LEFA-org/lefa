import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { apiTokens } from '@lefa/db';
import { db } from './db';

const hash = (t: string) => createHash('sha256').update(t).digest('hex');

/** 새 토큰 — 원문은 이때만 돌려준다 */
export async function createToken(userId: string, name: string): Promise<string> {
  const raw = `lefa_${randomBytes(24).toString('base64url')}`;
  await db.insert(apiTokens).values({ id: hash(raw), userId, name: name.slice(0, 60) || 'Litor', prefix: raw.slice(0, 9) });
  return raw;
}

/** Authorization: Bearer lefa_... → 사용자 id */
export async function tokenUser(req: Request): Promise<string | null> {
  const m = req.headers.get('authorization')?.match(/^Bearer (lefa_[A-Za-z0-9_-]{20,})$/);
  if (!m) return null;
  const [t] = await db.update(apiTokens).set({ lastUsedAt: new Date() }).where(eq(apiTokens.id, hash(m[1]!))).returning({ userId: apiTokens.userId });
  return t?.userId ?? null;
}

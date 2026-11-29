import { eq, sql } from 'drizzle-orm';
import { profiles } from '@lefa/db';
import { db } from '@api/lib/db';
import { mediaUrl } from '@api/lib/storage';
import { exchangeConnectCode, requestToken, revokeRequestToken } from '@api/lib/tokens';
import { json, problem } from './auth';

const UNAUTHORIZED = 'Missing or invalid token. Connect Litor again, or create a token in Lefa → Settings → Connections.';

// GET /api/litor/v1/me — 이 토큰이 누구인지 (Litor의 계정 표시)
export async function GET(req: Request) {
  const t = await requestToken(req);
  if (!t) return problem(401, UNAUTHORIZED);
  const [u] = await db.select({ id: profiles.userId, handle: profiles.handle, displayName: profiles.displayName, avatarKey: sql<string | null>`(select storage_key from media where id = ${profiles.avatarMediaId})` })
    .from(profiles).where(eq(profiles.userId, t.userId));
  if (!u) return problem(401, UNAUTHORIZED);
  const { avatarKey, ...user } = u;
  return json({
    user: { ...user, avatarUrl: avatarKey ? mediaUrl(avatarKey) : null },
    token: { name: t.name, prefix: t.prefix, createdAt: t.createdAt.toISOString(), lastUsedAt: t.lastUsedAt?.toISOString() ?? null },
  });
}

// DELETE /api/litor/v1/token — 요청한 토큰을 지운다 (Litor의 "Disconnect account")
export async function DELETE(req: Request) {
  if (!(await revokeRequestToken(req))) return problem(401, UNAUTHORIZED);
  return new Response(null, { status: 204 });
}

// POST /api/litor/v1/connect/exchange { code } — 브라우저 로그인의 일회용 코드 → 토큰. Bearer 없이
export async function EXCHANGE(req: Request) {
  const b = await req.json().catch(() => null) as { code?: unknown; code_verifier?: unknown } | null;
  const token = await exchangeConnectCode(b?.code, b?.code_verifier);
  if (!token) return problem(400, 'This sign-in code is wrong, used or expired. Connect again from Litor.');
  return json({ token });
}

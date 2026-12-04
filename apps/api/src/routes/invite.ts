import { createHash } from 'node:crypto';
import { getViewer } from '@api/lib/auth';
import { dayKey } from '@api/lib/analytics-normalize';
import { INVITES } from '@api/lib/founding-config';
import { INVITE_COOKIE, openInvite } from '@api/lib/invites';
import { LIMITS, rateLimited, requestIp } from '@api/lib/limits';

// GET /i/:code — 초대 링크 (S3 · FND-06 · AN07). 세고 나서 302로 내 프로필 · 작품에 보낸다 (lib/invites의 openInvite).
// 어떤 코드든 답은 302 — 멈춘 · 끝난 · 지운 · 없는 코드도 보통 방문으로 넘긴다. 검색엔진은 따라가지 않는다
const ROBOTS = { 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'no-store' };

export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  // 같은 곳에서 너무 자주 열면 보내기만 하고 세지 않는다 (키는 IP 원문이 아니라 그날의 소금으로 만든 해시)
  const [limit, win] = LIMITS.eventsPerIp;
  const who = createHash('sha256').update(`${dayKey()}:${await requestIp()}`).digest('hex').slice(0, 16);
  const viewer = await getViewer();
  const count = !(await rateLimited(`invite:${who}`, limit, win));
  const r = await openInvite(code, viewer?.id ?? null, { referrer: req.headers.get('referer'), headers: req.headers, count }).catch(() => ({ location: '/', cookie: null }));
  const h = new Headers({ ...ROBOTS, location: r.location });
  // 초대 쿠키: 코드만, 가입할 때 한 번 읽고 지운다 (자바스크립트 · 다른 사이트는 읽지 못한다)
  if (r.cookie) h.append('set-cookie', `${INVITE_COOKIE}=${r.cookie}; Path=/; Max-Age=${INVITES.cookieDays * 86_400}; HttpOnly; SameSite=Lax${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
  return new Response(null, { status: 302, headers: h });
}

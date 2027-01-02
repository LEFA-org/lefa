// 단계 게이트 (계약 §1.1 ~ §1.3). app.ts의 runInRequest 바로 다음 한 곳 — 본문 크기 확인 · idempotent보다 앞이라, 저장해 둔 응답이 권한 없이 재생되지 않는다.
// 허용 목록(P · S · O)에 없으면 참여자 전용(M)이다. 판단에는 loader 이름 · rpc 이름 · 실제 라우트만 쓴다 (__path는 이동 목적지로만)
import type { Context, Next } from 'hono';
import { eq } from 'drizzle-orm';
import { users } from '@lefa/db';
import { problem } from '../routes/litor/auth';
import { encode, type Envelope } from '../wire';
import { getViewer } from './auth';
import { accessOf, isParticipant, type Access } from './cbt-access';
import { db } from './db';
import { safeNext } from './redirect';
import { gated, siteOf, syncPhase, type Phase } from './service-phase';
import { screenMove } from './site-move';
import { requestToken } from './tokens';

/** P 누구나 · S 로그인만 · O 운영자만(아니면 404) · M 참여자만 */
export type RouteClass = 'P' | 'S' | 'O' | 'M';

// project · profile · short-link는 P지만 참여자가 아니면 loader가 승인 스냅샷만 쓴다
const PUBLIC_LOADERS = new Set(['root', 'home', 'login', 'reset', 'reset-token', 'verify-email', 'waitlist', 'waitlist-cancel', 'waitlist-confirm', 'cbt-apply', 'cbt-apply-status', 'project', 'profile', 'short-link']);
const ACCOUNT_LOADERS = new Set(['access', 'settings']);
const PUBLIC_MODULES = new Set(['auth', 'waitlist', 'cbt-apply']);
const OPS_MODULES = new Set(['cbt', 'publication-review', 'ops-waitlist', 'ops-cbt-apply']);
// publication.cancel · narrow · withdraw: 참여 권한이 회수돼도 내가 공개를 맡긴 것은 거둘 수 있어야 한다 (남의 것은 액션이 없는 것과 같게 답한다)
const ACCOUNT_ACTIONS = new Set([...['deleteMyAccount', 'requestDataExport', 'changePassword', 'logoutOthers', 'revokeToken', 'resendVerification'].map((f) => `settings.${f}`), 'publication.cancel', 'publication.narrow', 'publication.withdraw']);
// 그 밖의 라우트. HEAD는 GET으로 본다. /og/** · /api/public/files/**는 핸들러가 승인 여부를 본다
const ROUTES: [method: string, path: RegExp, cls: RouteClass][] = [
  ['GET', /^\/api\/auth\/google(\/callback)?$/, 'P'],
  ['POST', /^\/api\/litor\/v1\/connect\/exchange$/, 'P'],
  ['POST', /^\/api\/events$/, 'P'],
  ['GET', /^\/api\/public\/files\/.+$/, 'P'],
  ['GET', /^\/(robots\.txt|sitemap\.xml)$/, 'P'],
  ['GET', /^\/og\/.+$/, 'P'],
  ['GET', /^\/i\/[^/]+$/, 'P'], // CBT · 닫힘에서는 /로 보내기만 한다
  ['GET', /^\/api\/account\/exports\/[^/]+$/, 'S'],
  ['GET', /^\/api\/litor\/v1\/me$/, 'S'],
  ['DELETE', /^\/api\/litor\/v1\/token$/, 'S'],
  ['*', /^\/api\/ops\//, 'O'],
];

export function classify(method: string, path: string): RouteClass {
  const [, loader] = /^\/api\/load\/([^/]+)$/.exec(path) ?? [];
  if (loader) return PUBLIC_LOADERS.has(loader) ? 'P' : ACCOUNT_LOADERS.has(loader) ? 'S' : /^ops(-|$)/.test(loader) ? 'O' : 'M';
  const [, mod, fn] = /^\/api\/rpc\/([^/]+)\/([^/]+)$/.exec(path) ?? [];
  if (mod) return PUBLIC_MODULES.has(mod) ? 'P' : OPS_MODULES.has(mod) ? 'O' : ACCOUNT_ACTIONS.has(`${mod}.${fn}`) ? 'S' : 'M';
  const verb = method === 'HEAD' ? 'GET' : method;
  return ROUTES.find(([m, re]) => (m === '*' || m === verb) && re.test(path))?.[2] ?? 'M';
}

const NO_STORE = { 'cache-control': 'no-store' };
const wire = (body: Envelope, status = 200) => new Response(encode(body), { status, headers: { 'content-type': 'application/json', ...NO_STORE } });
const notFound = () => new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'x-robots-tag': 'noindex, nofollow', ...NO_STORE } });
const DENIED = { 401: ['unauthorized', 'Log in first.'], 403: ['forbidden', 'This is open to closed beta testers only.'] } as const;

/** rpc · 파일 · API의 거절 (리다이렉트하지 않는다) */
function deny(path: string, status: 401 | 403 | 404): Response {
  if (path.startsWith('/api/rpc/')) return wire(status === 404 ? { notFound: true } : { error: DENIED[status][1] }, status);
  if (status === 404) return notFound();
  const [code, message] = DENIED[status];
  if (!path.startsWith('/api/litor/')) return Response.json({ error: message, code }, { status, headers: NO_STORE });
  const res = problem(status, message, code);
  res.headers.set('cache-control', 'no-store');
  return res;
}

/** Litor API의 신원은 Bearer 토큰의 주인 */
async function tokenOwner(req: Request): Promise<{ id: string; role: string } | null> {
  const t = await requestToken(req);
  if (!t) return null;
  const [u] = await db.select({ id: users.id, role: users.role }).from(users).where(eq(users.id, t.userId));
  return u ?? null;
}

/** 화면 데이터(/api/load): 사이트 이동을 먼저, 그다음 권한. 둘 다 임시 이동으로 알린다. root는 모든 화면이 읽으니 지나간다 */
async function screenGate(c: Context, next: Next, phase: Phase, name: string) {
  if (name === 'root') return next();
  const q = new URL(c.req.url).searchParams;
  const to = new URL(safeNext(q.get('__path'), '/'), 'http://lefa.local').pathname;
  q.delete('__p'); q.delete('__path');
  const search = q.size ? `?${q}` : '';
  const site = siteOf(c.req.raw.headers);
  const cls = classify('GET', c.req.path);
  const access: Access = gated(phase) && (cls !== 'P' || site === 'beta') ? await accessOf(await getViewer()) : 'anon';
  const move = screenMove({ phase, site, access, path: to, search, appUrl: process.env.APP_URL ?? '', betaUrl: process.env.BETA_URL ?? '' });
  if (move) return wire({ redirect: move });
  if (!gated(phase) || cls === 'P') return next();
  if (access === 'anon') return wire({ redirect: `/login?next=${encodeURIComponent(to + search)}` });
  if (cls !== 'S' && (access === 'none' || access === 'verify_email')) return wire({ redirect: '/access' });
  return next(); // 참여자의 /ops는 loader가 404를 낸다
}

export async function gate(c: Context, next: Next) {
  const phase = await syncPhase();
  const path = c.req.path;
  if (path.startsWith('/api/load/')) return screenGate(c, next, phase, path.slice('/api/load/'.length));
  if (!gated(phase)) return next();
  const cls = classify(c.req.method, path);
  if (path.startsWith('/i/') && cls === 'P') return new Response(null, { status: 302, headers: { location: '/', 'x-robots-tag': 'noindex, nofollow', ...NO_STORE } });
  if (cls === 'P') return next();
  const who = path.startsWith('/api/litor/') ? await tokenOwner(c.req.raw) : await getViewer();
  if (cls === 'O') return who?.role === 'staff' ? next() : deny(path, 404);
  // 작품의 외부 링크는 참여자가 아니면 있는지도 알리지 않는다
  if (path.startsWith('/out/')) return who && await isParticipant(who) ? next() : notFound();
  if (!who) return deny(path, 401);
  if (cls === 'S' || await isParticipant(who)) return next();
  return deny(path, 403);
}

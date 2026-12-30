// Google 로그인: /api/auth/google → Google 동의 화면 → /api/auth/google/callback → 세션 → 원래 자리
import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { Context, Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { startSession } from '../lib/auth';
import { suspensionOf } from '../lib/moderation';
import { googleAuthUrl, googleConfigured, googleProfile, googleUser, SignupRefused } from '../lib/google';
import { siteOf } from '../lib/service-phase';
import { eq } from 'drizzle-orm';
import { profiles } from '@lefa/db';
import { db } from '../lib/db';
import { safeNext } from '../lib/redirect';
import { redact } from '@api/lib/env';

const STATE = 'lefa_oauth';
const COOKIE_PATH = '/api/auth/google';

/** 돌아올 주소 — 들어온 사이트의 것 (state 쿠키가 host-only라 같은 호스트로 돌아와야 한다): beta면 BETA_URL, 아니면 APP_URL, 없으면 브라우저가 본 주소 (Vite · server.mjs 프록시가 x-forwarded-host로 알려 준다) */
const origin = (c: Context) => ((siteOf(c.req.raw.headers) === 'beta' && process.env.BETA_URL) || process.env.APP_URL)?.replace(/\/$/, '')
  ?? `${c.req.header('x-forwarded-proto') ?? 'http'}://${c.req.header('x-forwarded-host') ?? c.req.header('host')}`;
const back = (next: string, error: string) => `/login?error=${error}${next !== '/explore' ? `&next=${encodeURIComponent(next)}` : ''}`;

export function googleRoutes(app: Hono) {
  app.get('/api/auth/google', (c) => {
    const next = safeNext(c.req.query('next'));
    if (!googleConfigured()) return c.redirect(back(next, 'google_unavailable'));
    const state = randomBytes(16).toString('base64url');
    setCookie(c, STATE, `${state}|${next}`, { httpOnly: true, sameSite: 'Lax', secure: process.env.NODE_ENV === 'production', path: COOKIE_PATH, maxAge: 600 });
    return c.redirect(googleAuthUrl(`${origin(c)}${COOKIE_PATH}/callback`, state));
  });

  app.get('/api/auth/google/callback', async (c) => {
    const [state = '', next = '/explore'] = (getCookie(c, STATE) ?? '').split('|');
    deleteCookie(c, STATE, { path: COOKIE_PATH });
    const given = c.req.query('state') ?? '', code = c.req.query('code');
    const same = state.length > 0 && given.length === state.length && timingSafeEqual(Buffer.from(given), Buffer.from(state));
    if (!same || !code) return c.redirect(back(safeNext(next), 'google_failed'));
    try {
      const userId = await googleUser(await googleProfile(code, `${origin(c)}${COOKIE_PATH}/callback`));
      // 정지된 계정은 로그인 화면에서 사유를 본다 (13-04)
      if (await suspensionOf(userId)) return c.redirect(back(safeNext(next), 'suspended'));
      await startSession(userId);
      // 처음 들어온 Google 계정은 관심 분류부터 묻는다 (넘겨도 다시 묻지 않는다)
      const [pf] = await db.select({ asked: profiles.interestsAskedAt }).from(profiles).where(eq(profiles.userId, userId));
      return c.redirect(pf && !pf.asked ? `/welcome?next=${encodeURIComponent(safeNext(next))}` : safeNext(next));
    } catch (e) {
      if (e instanceof SignupRefused) return c.redirect(back(safeNext(next), e.reason === 'closed' ? 'signup_closed' : 'invite_only'));
      console.error(redact(`[google] ${e instanceof Error ? e.stack ?? e.message : String(e)}`));
      return c.redirect(back(safeNext(next), 'google_failed'));
    }
  });
}

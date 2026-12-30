// R01: 표현 목적에 '홍보' — 다른 목적과 같이 여러 개 고르고 저장한다. 탐색 · 검색의 주제 거르기(R11의 주제 목록)에는 넣지 않는다
import { createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { EXPLORE_TOPICS, WORK_TOPICS } from '../src/lib/creator-space-config';
import { workFilters } from '../src/lib/explore-home';
import { parseFacets } from '../src/lib/queries/work-facets';

describe('the purpose list', () => {
  it('offers Promotion, in both languages', () => {
    expect(WORK_TOPICS.find(([k]) => k === 'promo')?.[1]).toBe('Promotion');
    for (const lang of ['ko', 'ja'] as const) for (const key of ['Promotion', 'Made to promote something. It isn’t a topic filter in Explore']) expect(CATALOGS[lang][key], `${lang}: ${key}`).toBeTruthy();
  });
  it('is not a way to browse: Explore and search keep their topics', () => {
    expect(EXPLORE_TOPICS.map(([k]) => k)).toEqual(['story', 'technique', 'world', 'photo', 'wip', 'view3d']);
    expect(workFilters({ topic: 'promo' }).topic).toBeUndefined();
    expect(parseFacets({ topic: 'story,promo' }).topics).toEqual(['story']);
  });
});

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('saving Promotion as a purpose', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  const stamp = Date.now(); const flag = process.env.CREATOR_SPACE_ENABLED;
  let user = ''; let cookie = ''; let project = '';
  const save = async (topics: string) => {
    const body = new FormData(); body.set('__args', wire.encode([project, null, { __form: 0 }])); body.set('__0:title', `Promo ${stamp}`); body.set('__0:topics', topics);
    return wire.decode<{ data?: unknown }>(await (await app.request('http://lefa.local/api/rpc/studio/updateProject', { method: 'POST', body, headers: { 'x-lefa-rpc': '1', cookie: `lefa_session=${cookie}` } })).text()).data;
  };

  beforeAll(async () => {
    process.env.CREATOR_SPACE_ENABLED = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    const [u] = await db.insert(t.users).values({ email: `promo-${stamp}@t.local`, passwordHash: 'x' }).returning();
    user = u!.id; cookie = randomBytes(24).toString('base64url');
    await db.insert(t.profiles).values({ userId: user, displayName: 'Promo', handle: `promo-${stamp}` });
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: user, expiresAt: new Date(Date.now() + 3600_000) });
    const [p] = await db.insert(t.projects).values({ ownerId: user, title: `Promo ${stamp}`, slug: `promo-${stamp}`, permissions: t.DEFAULT_PERMISSIONS }).returning();
    project = p!.id;
  });
  afterAll(async () => {
    if (flag === undefined) delete process.env.CREATOR_SPACE_ENABLED; else process.env.CREATOR_SPACE_ENABLED = flag;
    await db.delete(t.users).where(o.eq(t.users.id, user));
  });

  it('keeps it together with other purposes', async () => {
    expect(await save('promo,story')).toMatchObject({ ok: true });
    expect((await db.select({ topics: t.projects.topics }).from(t.projects).where(o.eq(t.projects.id, project)))[0]!.topics).toEqual(['story', 'promo']);
  });
});

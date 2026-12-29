// 작품의 제작 방식 · 주제 · 설계와 다른 점 (0077, lefa_test DB, 실제 웹 경로 updateProject):
// 플래그가 꺼져 있으면 보내도 저장하지 않고 편집기에도 없다. 켜면 저장 · 비우기, 목록 밖 값 거절, 메모 한도, 남의 작품 거절
import { createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('work meta: build method, topics, design note', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const who: Record<'owner' | 'other', Who> = {} as never;
  const stamp = Date.now(); const flag = process.env.CREATOR_SPACE_ENABLED;
  let project = '';
  const web = (path: string, as: Who, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const save = async (fields: Record<string, string>, as: Who = who.owner) => {
    const body = new FormData(); body.set('__args', wire.encode([project, null, { __form: 0 }]));
    for (const [k, v] of Object.entries({ title: `Meta ${stamp}`, ...fields })) body.set(`__0:${k}`, v);
    return wire.decode<{ data?: any }>(await (await web('/api/rpc/studio/updateProject', as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const editor = async () => wire.decode<{ data?: any }>(await (await web(`/api/load/studio-project?${new URLSearchParams({ __p: JSON.stringify({ id: project }), __path: `/studio/projects/${project}` })}`, who.owner)).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const row = async () => (await db.select({ productionMethod: t.projects.productionMethod, topics: t.projects.topics, designDiffNote: t.projects.designDiffNote }).from(t.projects).where(o.eq(t.projects.id, project)))[0]!;
  const empty = { productionMethod: null, topics: [], designDiffNote: '' };

  beforeAll(async () => {
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    for (const name of ['owner', 'other'] as const) {
      const [u] = await db.insert(t.users).values({ email: `wm-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `WM ${name}`, handle: `wm-${name}-${stamp}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [pr] = await db.insert(t.projects).values({ ownerId: who.owner.id, title: `Meta ${stamp}`, slug: `wm-${stamp}`, permissions: t.DEFAULT_PERMISSIONS }).returning();
    project = pr!.id;
  });
  afterAll(() => { if (flag === undefined) delete process.env.CREATOR_SPACE_ENABLED; else process.env.CREATOR_SPACE_ENABLED = flag; });

  it('ignores the fields and leaves them out of the editor while the flag is off', async () => {
    delete process.env.CREATOR_SPACE_ENABLED;
    expect(await save({ productionMethod: 'physical', topics: 'story', designDiffNote: 'x' })).toMatchObject({ ok: true });
    expect(await row()).toEqual(empty);
    expect((await editor()).workMeta).toBeUndefined();
  });

  it('saves them, keeps the topic list order, and keeps them when a form has no such fields', async () => {
    process.env.CREATOR_SPACE_ENABLED = '1';
    expect(await save({ productionMethod: 'hybrid', topics: 'view3d,story,story', designDiffNote: ' Chain trunk ' })).toMatchObject({ ok: true });
    const saved = { productionMethod: 'hybrid', topics: ['story', 'view3d'], designDiffNote: 'Chain trunk' };
    expect(await row()).toEqual(saved);
    expect((await editor()).workMeta).toEqual({ ...saved, designReference: false });
    expect(await save({})).toMatchObject({ ok: true });
    expect(await row()).toEqual(saved);
    expect(await save({ productionMethod: '', topics: '', designDiffNote: '' })).toMatchObject({ ok: true });
    expect(await row()).toEqual(empty);
  });

  it('rejects values outside the lists, cuts a long note, and refuses other people', async () => {
    process.env.CREATOR_SPACE_ENABLED = '1';
    expect(await save({ productionMethod: 'printed' })).toEqual({ error: 'Choose Physical, Digital or Mixed.' });
    expect(await save({ topics: 'story,sale' })).toEqual({ error: 'Choose topics from the list.' });
    expect(await row()).toEqual(empty);
    expect(await save({ designDiffNote: 'a'.repeat(600) })).toMatchObject({ ok: true });
    expect((await row()).designDiffNote).toHaveLength(500);
    expect(await save({ productionMethod: 'digital' }, who.other)).toEqual({ error: 'Project not found.' });
    expect((await row()).productionMethod).toBeNull();
  });
});

// Studio IA v2 · S3 통합 테스트 (lefa_test DB, 실제 액션 경로): 새 작품은 저장하면 늘 사진·3D 탭(?created=1&tab=showcase)으로 간다.
// 3D 파일부터 시작한 예전 폼(then=model)도 같은 곳으로. 만든 작품은 만든 사람의 비공개 초안이다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('studio entry: a new work lands on Showcase', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  const stamp = Date.now(); let owner = { id: '', cookie: '' };
  /** useActionState 꼴의 폼 액션: (이전 상태 null, FormData) — 폼 칸은 __0:이름 */
  const form = async (fn: string, fields: [string, string][], cookie: string | null) => {
    const body = new FormData(); body.set('__args', wire.encode([null, { __form: 0 }]));
    for (const [k, v] of fields) body.append(`__0:${k}`, v);
    const headers = new Headers({ 'x-lefa-rpc': '1' }); if (cookie) headers.set('cookie', `lefa_session=${cookie}`);
    return wire.decode<{ data?: any; redirect?: string }>(await (await app.request(`http://lefa.local/api/rpc/studio/${fn}`, { method: 'POST', body, headers })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const made = async (title: string) => db.select().from(t.projects).where(o.and(o.eq(t.projects.ownerId, owner.id), o.eq(t.projects.title, title)));

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-entry-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    const [u] = await db.insert(t.users).values({ email: `entry-${stamp}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: 'Entry owner', handle: `entry_${stamp}`.slice(0, 30) });
    const cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    owner = { id: u!.id, cookie };
  });

  it('saves a private draft and goes to /studio/projects/:id?created=1&tab=showcase', async () => {
    const r = await form('createProject', [['title', `Entry tower ${stamp}`], ['category', 'Castle']], owner.cookie);
    const [p] = await made(`Entry tower ${stamp}`);
    expect(p).toMatchObject({ status: 'draft', category: 'Castle' });
    expect(r.redirect).toBe(`/studio/projects/${p!.id}?created=1&tab=showcase`);
  });

  it('the old “start with the 3D file” form (then=model) lands on the same tab', async () => {
    const r = await form('createProject', [['title', `Entry model ${stamp}`], ['then', 'model']], owner.cookie);
    const [p] = await made(`Entry model ${stamp}`);
    expect(r.redirect).toBe(`/studio/projects/${p!.id}?created=1&tab=showcase`);
  });

  it('a missing title still stays on the form with an error and makes nothing', async () => {
    const r = await form('createProject', [['title', '  ']], owner.cookie);
    expect(r.data).toEqual({ error: 'Give your project a title.' });
    expect(r.redirect).toBeUndefined();
  });
});

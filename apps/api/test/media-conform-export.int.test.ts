// 엔딩 문구(Closing line)가 한도(80자)를 넘으면 서버가 내보내기를 시작하지 않는다 (lefa_test DB, 실제 경로 /api/rpc).
// 거절: bad_input · 작업 줄(media_jobs) 없음 · 이번 달 사용량 그대로. 한도 안(80자 · 79자 + 이모지)은 시작. 화면의 확인 목록(closing_line)과 같은 규칙이다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { ENDING_CONFIG } from '../src/lib/media-direction-config';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

describe.skipIf(!url)('media lab v2 · closing line limit blocks the export on the server', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let save: typeof import('../src/lib/media-project-save'); let quick: typeof import('../src/lib/media-quick');
  let limits: typeof import('../src/lib/media-limits'); let jobs: typeof import('../src/lib/media-jobs');
  type Who = { id: string; cookie: string };
  const stamp = Date.now(); let me: Who;
  const web = (path: string, as: Who, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 23) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const rpc = async (mod: string, fn: string, args: unknown[]) => {
    const res = await web(`/api/rpc/${mod}/${fn}`, me, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } });
    return wire.decode<{ data?: any }>(await res.text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const start = (mediaProjectId: string) => rpc('media-export', 'startExport', [{ mediaProjectId, kind: 'image', format: 'png', aspect: '1:1', quality: '1080p', fps: 30 }]);
  /** 시작한 작업을 끝낸다 (한 번에 하나만 만들 수 있다) */
  const finish = async (r: { token: string }) => expect(await jobs.finishJob(me.id, r.token, { format: 'png', width: 1080, height: 1080, bytes: 10 })).toEqual({ ok: true });
  const jobCount = async () => (await db.select().from(t.mediaJobs).where(o.eq(t.mediaJobs.userId, me.id))).length;
  const used = async () => (await limits.mediaUsage(me.id, 'image')).used;
  /** 사진 한 장짜리 프로젝트에 엔딩 문구를 저장한다 (편집기 저장과 같은 길) */
  const projectWith = async (title: string, closing: string) => {
    const [m] = await db.insert(t.media).values({ ownerId: me.id, kind: 'image', storageKey: `media/${me.id}/cl-${title}-${stamp}.png`, mime: 'image/png', bytes: 70, width: 1, height: 1 }).returning();
    const [p] = await db.insert(t.mediaProjects).values({ ownerId: me.id, title, aspect: '1:1', durationS: 6, template: 'cinematic_reveal', sourceKind: 'photos' }).returning();
    await db.insert(t.mediaProjectAssets).values({ projectId: p!.id, kind: 'image', name: 'photo.png', mediaId: m!.id, bytes: 70, status: 'ready', meta: { uploaded: true } });
    const cur = (await save.loadProjectSnapshot(me.id, p!.id))!;
    const r = quick.setEndingLine(cur.snapshot, closing);
    if (!r.ok) throw new Error(r.reason);
    const saved = await rpc('media-project-save', 'saveMediaProjectSnapshot', [p!.id, r.snapshot, cur.revision]);
    expect(saved).toMatchObject({ ok: true });
    expect(quick.endingLineOf((await save.loadProjectSnapshot(me.id, p!.id))!.snapshot)).toBe(closing); // 쓴 글이 한도를 넘어도 저장된다 (지우지 않는다)
    return p!.id;
  };

  beforeAll(async () => {
    process.env.MEDIA_LAB_V2 = '1';
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-cl-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); save = await import('../src/lib/media-project-save'); quick = await import('../src/lib/media-quick'); limits = await import('../src/lib/media-limits'); jobs = await import('../src/lib/media-jobs');
    const [u] = await db.insert(t.users).values({ email: `cl-${stamp}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: 'Closing line', handle: `cl_${stamp}`.slice(0, 30) });
    const cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    me = { id: u!.id, cookie };
  });

  it('a 103-character closing line is refused: bad_input, no job row, usage unchanged', async () => {
    const id = await projectWith('Over', 'x'.repeat(103));
    const jobs0 = await jobCount(); const used0 = await used();
    const r = await start(id);
    expect(r).toMatchObject({ code: 'bad_input' });
    expect(String(r.error)).toMatch(/closing line is too long/i);
    expect(await jobCount()).toBe(jobs0);
    expect(await used()).toBe(used0);
  });

  it('81 characters is refused, 80 and below start (and use one image)', async () => {
    const max = ENDING_CONFIG.lineMaxChars;
    const over = await projectWith('Limit+1', 'y'.repeat(max + 1));
    expect(await start(over)).toMatchObject({ code: 'bad_input' });
    const ok = await projectWith('Limit', 'z'.repeat(max));
    const used0 = await used();
    const r = await start(ok);
    expect(r).toMatchObject({ ok: true });
    expect(await used()).toBe(used0 + 1);
    await finish(r);
  });

  it('counts code points: 79 characters + an emoji is exactly 80 and starts; one more character does not', async () => {
    const fits = await projectWith('Emoji', `${'a'.repeat(ENDING_CONFIG.lineMaxChars - 1)}👍`);
    expect(Array.from(quick.endingLineOf((await save.loadProjectSnapshot(me.id, fits))!.snapshot)).length).toBe(ENDING_CONFIG.lineMaxChars);
    const r = await start(fits);
    expect(r).toMatchObject({ ok: true }); await finish(r);
    const tooLong = await projectWith('Emoji+1', `${'a'.repeat(ENDING_CONFIG.lineMaxChars - 1)}👍b`);
    expect(await start(tooLong)).toMatchObject({ code: 'bad_input' });
  });

  it('a project without a closing line starts as before', async () => {
    const id = await projectWith('None', '');
    const r = await start(id);
    expect(r).toMatchObject({ ok: true }); await finish(r);
  });
});

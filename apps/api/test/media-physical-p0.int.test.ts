// 실물 창작자 P0 통합 테스트 (lefa_test DB, 실제 웹 경로 /api/rpc/media-projects): 아이폰 기본 형식(HEIC · MOV)은 이유와 해결 방법을 알리고 받지 않는다,
// 올라간 HEVC 영상은 받되 알린다 (새 프로젝트 · 만든 뒤 더하기 둘 다) — 주인만 · 파일 확인은 그대로
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const PNG = readFileSync(new URL('./fixtures/media/still-4x5.png', import.meta.url));
const MP4 = readFileSync(new URL('./fixtures/media/turn-9x16.mp4', import.meta.url));
const WEBM = readFileSync(new URL('./fixtures/media/turn-9x16.webm', import.meta.url));

describe.skipIf(!url)('media physical P0 · HEIC / MOV refusal and HEVC notice', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 7) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const decode = async (res: Response) => wire.decode<{ data?: any; notFound?: boolean }>(await res.text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who) =>
    (await decode(await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } }))).data;
  /** 폼과 함께 (웹의 lib/media/upload와 같은 모양) */
  const form = async (fn: string, args: unknown[], fields: [string, File | string][], as: Who) => {
    const body = new FormData(); const at = args.findIndex((a) => a === 'FORM');
    body.set('__args', wire.encode(args.map((a) => (a === 'FORM' ? { __form: at } : a))));
    for (const [k, v] of fields) body.append(`__${at}:${k}`, v);
    return (await decode(await web(`/api/rpc/media-projects/${fn}`, as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } }))).data;
  };
  const add = (id: string, files: File[], as: Who = who.a, extra: [string, string][] = []) => form('addMediaProjectAssets', [id, 'FORM'], [...files.map((f) => ['files', f] as [string, File]), ...extra], as);
  const load = async (name: string, id: string, as: Who, sub = '') =>
    (await decode(await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}${sub}` })}`, as))).data;
  const png = (name = 'photo.png') => new File([PNG], name, { type: 'image/png' });
  const mp4 = (name = 'clip.mp4') => new File([MP4], name, { type: 'video/mp4' });
  const webm = (name = 'clip.webm') => new File([WEBM], name, { type: 'video/webm' });
  const blankProject = async (as: Who = who.a, template = 'blank') => {
    const r = await form('createMediaProject', [{ source: 'photos', template, aspect: '9:16', duration: 10, title: `PhysP0 ${template}` }, 'FORM'], [['files', png('first.png')]], as);
    expect(r).toMatchObject({ ok: true }); return r.id as string;
  };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-physp0-'));
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `physp0-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `PhysP0 ${name}`, handle: `physp0_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
  });

  const HEIC = Buffer.from('....ftypheic....mif1heic', 'latin1');
  /** MP4 fixture의 코덱 이름(avc1)만 hvc1로 바꾼 파일 — 머리 읽기는 상자 이름만 본다 (HEVC로 찍은 아이폰 영상 대신) */
  const HEVC = Buffer.from(MP4.toString('latin1').replaceAll('avc1', 'hvc1'), 'latin1'); // ftyp의 호환 이름과 샘플 항목 모두
  const hevc = (name = 'iphone.mp4') => new File([HEVC], name, { type: 'video/mp4' });

  it('refuses HEIC and MOV after creation with the reason and how to fix it, and adds the rest', async () => {
    const id = await blankProject();
    const r = await add(id, [new File([HEIC], 'IMG_0001.HEIC', { type: 'image/heic' }), new File([MP4], 'IMG_0002.MOV', { type: 'video/quicktime' }), png('ok.png')]);
    expect(r).toMatchObject({ ok: true });
    expect(r.added.map((a: { name: string }) => a.name)).toEqual(['ok.png']);
    expect(r.warnings).toEqual([
      'IMG_0001.HEIC is a HEIC photo, which browsers can’t read. On iPhone, open Settings › Camera › Formats and choose Most Compatible, then take the photo again. Or save a copy as JPEG and add that.',
      'IMG_0002.MOV is a MOV video, which can’t be used yet. Save or export it as an H.264 MP4 and add that. On iPhone, Settings › Camera › Formats › Most Compatible makes new videos H.264.',
    ]);
    expect(r.hevc).toBeUndefined();
    // HEIC뿐이면 오류 — 이유가 그대로 간다. 이름만 .jpg여도 브라우저가 heic이라고 보낸 것은 같은 이유
    expect(await add(id, [new File([HEIC], 'IMG_0003.heif', { type: '' })])).toMatchObject({ code: 'INVALID_FORMAT', error: expect.stringContaining('is a HEIC photo') });
    expect(await add(id, [new File([HEIC], 'renamed.jpg', { type: 'image/heic' })])).toMatchObject({ code: 'INVALID_FORMAT', error: expect.stringContaining('is a HEIC photo') });
    // 아무것도 더해지지 않았다
    const names = (await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, id))).map((a) => a.name).sort();
    expect(names).toEqual(['first.png', 'ok.png']);
    // 남의 프로젝트는 이유보다 먼저 찾을 수 없다
    expect(await add(id, [new File([HEIC], 'x.heic', { type: 'image/heic' })], who.b)).toMatchObject({ code: 'NOT_FOUND' });
  });

  it('adds an HEVC video but tells which one, and stays silent for H.264', async () => {
    const id = await blankProject();
    const r = await add(id, [hevc('iphone.mp4'), mp4('plain.mp4'), png('a.png')]);
    expect(r).toMatchObject({ ok: true, hevc: ['iphone.mp4'], warnings: [] });
    expect(r.added.map((a: { name: string }) => a.name)).toEqual(['iphone.mp4', 'plain.mp4', 'a.png']);
    const after = await load('studio-media-project', id, who.a);
    expect(after.project.assets.find((a: { name: string }) => a.name === 'iphone.mp4')).toMatchObject({ kind: 'video', status: 'ready', codec: 'hvc1' });
    expect((await add(id, [mp4('again.mp4')])).hevc).toBeUndefined();
  });

  it('a new project skips HEIC and MOV with the reason, notes HEVC, and needs at least one usable file', async () => {
    const make = (files: File[], as: Who = who.a) => form('createMediaProject', [{ source: 'photos', template: 'blank', aspect: '9:16', duration: 10, title: 'PhysP0 new' }, 'FORM'], files.map((f) => ['files', f] as [string, File]), as);
    const some = await make([new File([HEIC], 'IMG_1.HEIC', { type: 'image/heic' }), new File([MP4], 'IMG_2.MOV', { type: 'video/quicktime' }), hevc('iphone.mp4'), png('ok.png')]);
    expect(some).toMatchObject({ ok: true, hevc: ['iphone.mp4'] });
    expect(some.warnings).toHaveLength(2);
    expect(some.warnings[0]).toContain('IMG_1.HEIC is a HEIC photo'); expect(some.warnings[1]).toContain('IMG_2.MOV is a MOV video');
    const rows = await db.select().from(t.mediaProjectAssets).where(o.eq(t.mediaProjectAssets.projectId, some.id));
    expect(rows.map((a) => [a.name, a.status]).sort()).toEqual([['IMG_1.HEIC', 'failed'], ['IMG_2.MOV', 'failed'], ['iphone.mp4', 'ready'], ['ok.png', 'ready']]);
    expect(await make([new File([HEIC], 'only.heic', { type: 'image/heic' })])).toMatchObject({ code: 'INVALID_FORMAT', error: expect.stringContaining('is a HEIC photo') });
  });
});

// S1 남은 것 (lefa_test DB, 실제 웹 경로): 편집기 Links 탭의 줄 전부 저장(WE04 · WE06 — 틀린 줄이 있으면 아무것도 바꾸지 않는다),
// 갤러리 동영상(IMP-02 — 올리기 · 메타데이터 지우기 · 포스터 · 표지가 되지 않음 · 순서 · 공개 페이지 · 이어 보기 Range)
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const mp4 = readFileSync(new URL('./fixtures/media/turn-9x16.mp4', import.meta.url));
const jpg = readFileSync(new URL('./fixtures/media/still-4x5.jpg', import.meta.url));
const GPS = '+37.5665+126.9780/';
/** 받은 MP4의 moov 안에 위치(©xyz)가 든 udta를 붙인다 — 휴대폰이 찍은 영상처럼 (재생은 상관없고 머리만 맞다) */
function withGps(b: Buffer): Buffer {
  const box = (type: string, body: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32BE(body.length + 8); h.write(type, 4, 'latin1'); return Buffer.concat([h, body]); };
  const udta = box('udta', box('©xyz', Buffer.from(`\0\x12\x15\xc7${GPS}`, 'latin1')));
  let i = 0;
  while (i < b.length) { const size = b.readUInt32BE(i); if (b.toString('latin1', i + 4, i + 8) === 'moov') break; i += size; }
  const size = b.readUInt32BE(i); const moov = Buffer.concat([b.subarray(i, i + size), udta]); moov.writeUInt32BE(moov.length, 0);
  return Buffer.concat([b.subarray(0, i), moov, b.subarray(i + size)]);
}

describe.skipIf(!url)('editor leftovers: links saved as one list, videos in the gallery', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'owner' | 'fan', Who> = {} as never;
  let project = '';
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null, form?: FormData) => {
    if (form) form.set('__args', wire.encode(args));
    const res = await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: form ?? wire.encode(args), headers: { 'x-lefa-rpc': '1', ...(form ? {} : { 'content-type': 'application/json' }) } });
    return wire.decode<{ data?: any }>(await res.text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const save = (rows: Record<string, unknown>[], as: Who | null = who.owner, id = project) => rpc('external-links', 'saveExternalLinks', [id, rows], as);
  const linksOf = () => db.select().from(t.externalLinks).where(o.eq(t.externalLinks.projectId, project)).orderBy(t.externalLinks.position);
  const gallery = async () => (await db.select({ id: t.projectMedia.mediaId }).from(t.projectMedia).where(o.eq(t.projectMedia.projectId, project)).orderBy(t.projectMedia.position)).map((r) => r.id);
  const cover = async () => (await db.select({ c: t.projects.coverMediaId }).from(t.projects).where(o.eq(t.projects.id, project)))[0]!.c;
  const upload = (files: [string, Blob, string][], extra: [string, string | Blob, string?][] = []) => {
    const f = new FormData();
    for (const [name, blob, file] of files) f.append(`__1:${name}`, blob, file);
    for (const [k, v, n] of extra) if (typeof v === 'string') f.append(`__1:${k}`, v); else f.append(`__1:${k}`, v, n);
    return rpc('studio', 'addProjectPhotos', [project, { __form: 1 }], who.owner, f);
  };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-s1l-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage');
    for (const name of ['owner', 'fan'] as const) {
      const [u] = await db.insert(t.users).values({ email: `s1l-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `S1l ${name}`, handle: `s1l_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.owner.id, title: `S1l ${stamp}`, slug: `s1l-${stamp}`, status: 'draft', permissions: t.DEFAULT_PERMISSIONS }).returning();
    project = p!.id;
  });

  it('saves every link row at once: adds, edits, removes and orders, owner only', async () => {
    const first = await save([
      { kind: 'free', saleStatus: 'available', label: 'Instructions on Rebrickable', url: 'rebrickable.com/mocs/MOC-123456/' },
      { kind: 'paid', saleStatus: 'available', label: 'My store', url: 'https://shop.example.org/elephant' },
    ]);
    expect(first).toMatchObject({ ok: true, message: 'Links saved' });
    let rows = await linksOf();
    expect(rows.map((r) => [r.label, r.url, r.position])).toEqual([['Instructions on Rebrickable', 'https://rebrickable.com/mocs/MOC-123456/', 0], ['My store', 'https://shop.example.org/elephant', 1]]);
    expect(first.ids).toEqual(rows.map((r) => r.id));
    // 순서를 바꾸고, 하나는 품절로, 하나는 빼고 새 줄을 더한다 — 고친 줄은 id(누른 수)가 그대로
    await db.update(t.externalLinks).set({ clicks: 4 }).where(o.eq(t.externalLinks.id, rows[1]!.id));
    expect(await save([{ id: rows[1]!.id, kind: 'paid', saleStatus: 'sold_out', label: 'My store', url: 'https://shop.example.org/elephant' }, { kind: 'other', label: '', url: 'https://flickr.com/photos/x' }])).toMatchObject({ ok: true });
    rows = await linksOf();
    expect(rows.map((r) => [r.label, r.kind, r.saleStatus, r.clicks])).toEqual([['My store', 'paid', 'sold_out', 4], ['flickr.com', 'other', 'not_for_sale', 0]]);
    // 남의 작품 · 로그인 없이
    expect(await save([], who.fan)).toEqual({ error: 'This work isn’t yours, or it was deleted.' });
    expect(await save([], null)).toEqual({ error: 'Log in first.' });
    expect((await linksOf()).length).toBe(2);
  });

  it('changes nothing when one row is wrong, and says which row (WE06)', async () => {
    const before = await linksOf();
    const bad = await save([
      { id: before[0]!.id, kind: 'paid', saleStatus: 'available', label: 'Renamed', url: 'https://shop.example.org/elephant' },
      { kind: 'paid', label: 'Shop', url: 'http://my-shop.example.org/elephant' },
    ]);
    expect(bad).toEqual({ error: 'Links need to start with https://.', row: 1 });
    expect(await linksOf()).toEqual(before); // 첫 줄의 이름도 바뀌지 않았다
    // 다른 작품의 링크 id · 같은 id 두 번 · 9개
    const [other] = await db.insert(t.projects).values({ ownerId: who.fan.id, title: 'Other', slug: `s1l-o-${stamp}`, status: 'draft', permissions: t.DEFAULT_PERMISSIONS }).returning();
    const [foreign] = await db.insert(t.externalLinks).values({ projectId: other!.id, kind: 'free', label: 'x', url: 'https://example.org/x' }).returning();
    expect(await save([{ id: foreign!.id, kind: 'free', url: 'https://example.org/x' }])).toEqual({ error: 'The links changed while you were editing. Reload the page and try again.' });
    expect(await save([{ id: before[0]!.id, kind: 'free', url: 'https://a.example.org' }, { id: before[0]!.id, kind: 'free', url: 'https://b.example.org' }])).toEqual({ error: 'The links changed while you were editing. Reload the page and try again.' });
    expect(await save(Array.from({ length: 9 }, (_, i) => ({ kind: 'free', url: `https://example.org/${i}` })))).toEqual({ error: 'A work can have up to 8 sales and download links.' });
    expect(await linksOf()).toEqual(before);
    expect((await db.select().from(t.externalLinks).where(o.eq(t.externalLinks.id, foreign!.id))).length).toBe(1);
  });

  it('keeps a link that Lefa hid hidden when it is edited in the list', async () => {
    const [l] = await linksOf();
    await db.update(t.externalLinks).set({ hiddenAt: new Date() }).where(o.eq(t.externalLinks.id, l!.id));
    expect(await save([{ id: l!.id, kind: 'paid', saleStatus: 'available', label: 'Fixed', url: 'https://shop.example.org/fixed' }])).toMatchObject({ ok: true });
    const [after] = await linksOf();
    expect(after).toMatchObject({ id: l!.id, label: 'Fixed' });
    expect(after!.hiddenAt).not.toBeNull();
  });

  it('adds a video to the gallery: metadata stripped, size read from the file, poster kept, never the cover', async () => {
    const r = await upload([['photos', new Blob([new Uint8Array(withGps(mp4))], { type: 'video/mp4' }), 'clip.mp4']], [['poster:0', new Blob([jpg], { type: 'image/jpeg' }), 'poster.jpg'], ['duration:0', '0.5']]);
    expect(r).toMatchObject({ ok: true, message: 'Video added' });
    const [id] = await gallery();
    const [v] = await db.select().from(t.media).where(o.eq(t.media.id, id!));
    expect(v).toMatchObject({ kind: 'video', mime: 'video/mp4', width: 72, height: 128 });
    expect(v!.durationS).toBeCloseTo(0.5, 2);
    expect(v!.posterMediaId).toBeTruthy();
    const stored = await storage.readBuffer(v!.storageKey);
    expect(stored.includes(GPS)).toBe(false);
    expect(stored.length).toBe(withGps(mp4).length);
    expect(await cover()).toBeNull(); // 동영상만 있으면 표지가 없다
    expect(await rpc('studio', 'setCover', [project, id], who.owner)).toEqual({ error: 'A video can’t be the cover. Choose a photo.' });
    // 표지로 올리기에 동영상은 받지 않는다
    expect(await upload([['photos', new Blob([mp4], { type: 'video/mp4' }), 'b.mp4']], [['cover', 'on']])).toEqual({ error: 'b.mp4 is a video. Choose a photo for the cover.' });
    // 동영상이 아닌 것은 받지 않는다
    expect(await upload([['photos', new Blob([Buffer.from('nope')], { type: 'video/mp4' }), 'fake.mp4']])).toEqual({ error: 'fake.mp4 isn’t an MP4, MOV or WebM video.' });
  });

  it('orders photos and videos together, the first photo becomes the cover, and visitors get the video, its poster and byte ranges', async () => {
    expect(await upload([['photos', new Blob([jpg], { type: 'image/jpeg' }), 'a.jpg']])).toMatchObject({ ok: true, message: '1 photo added' });
    const [video, photo] = await gallery();
    expect(await cover()).toBe(photo);
    expect(await rpc('studio', 'reorderProjectPhotos', [project, [photo, video]], who.owner)).toMatchObject({ ok: true });
    expect(await gallery()).toEqual([photo, video]);
    // 사진을 지우면 다음 표지는 사진이어야 하는데 동영상뿐이다 → 표지 없음
    await rpc('studio', 'removeProjectPhoto', [project, photo], who.owner);
    expect(await cover()).toBeNull();
    await rpc('studio', 'addProjectPhotos', [project, { __form: 1 }], who.owner, (() => { const f = new FormData(); f.append('__1:photos', new Blob([jpg], { type: 'image/jpeg' }), 'b.jpg'); return f; })());
    await db.update(t.projects).set({ status: 'published', publishedAt: new Date(), rights: { by: who.owner.id, at: new Date().toISOString(), via: 'studio' } }).where(o.eq(t.projects.id, project));
    await (await import('../src/lib/published-media')).publishMedia(project);

    const p = await (await import('../src/lib/queries/project')).projectById(who.fan.id, project);
    const v = p!.media.find((m) => m.kind === 'video')!;
    expect(v).toMatchObject({ kind: 'video', width: 72, height: 128 });
    expect(v.poster).toMatch(/^\/files\/media\/.+\.jpg$/);
    const key = (u: string) => u.replace(/^\/files\//, '');
    // 포스터도 영상처럼 남이 볼 수 있다
    expect((await web(v.poster!, who.fan)).status).toBe(200);
    expect((await web(v.poster!, null)).status).toBe(200);
    const size = (await storage.read(key(v.url))).length;
    const whole = await web(v.url, null);
    expect(whole.status).toBe(200); expect(whole.headers.get('accept-ranges')).toBe('bytes');
    const part = await web(v.url, null, { headers: { range: 'bytes=0-99' } });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe(`bytes 0-99/${size}`);
    expect((await part.arrayBuffer()).byteLength).toBe(100);
    const tail = await web(v.url, null, { headers: { range: 'bytes=-10' } });
    expect(tail.headers.get('content-range')).toBe(`bytes ${size - 10}-${size - 1}/${size}`);
    expect((await web(v.url, null, { headers: { range: `bytes=${size}-` } })).status).toBe(416);
    // 초안으로 내리면 영상도 포스터도 남에게 닫힌다
    await db.update(t.projects).set({ status: 'draft' }).where(o.eq(t.projects.id, project));
    expect((await web(v.url, who.fan)).status).toBe(404);
    expect((await web(v.poster!, who.fan)).status).toBe(404);
    expect((await web(v.poster!, who.owner)).status).toBe(200);
  });
});

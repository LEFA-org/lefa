// Photo Mode 촬영 결과 통합 테스트 (S-B · 0066 — lefa_test DB, 실제 웹 경로 /api/rpc/photo-results · /api/load/photo-results · /api/events):
// 저장(멱등 · 검증 · 20 MB · 투명 PNG · 한도 · 주인만) · 목록 · 지우기 가드 · 작품에 사용(대표 · 갤러리 · N장 · 중복 · 충돌 · 가득 · 공개 작품) · 분석 이벤트 · 계정 삭제 · 내려받기 · 플래그 꺼짐 404
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { PHOTO_CONFIG, SHOT_SNAPSHOT_VERSION, planApply, type ApplyAs, type ShotSnapshot } from '../src/lib/photo';
import { outputSizeMatches } from '../src/lib/photo-results';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';

const crc = (b: Buffer) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
const chunk = (type: string, data: Buffer) => { const t = Buffer.concat([Buffer.from(type, 'ascii'), data]); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(t)); return Buffer.concat([len, t, c]); };
/** 헤더가 w × h인 PNG (서버는 그림을 디코딩하지 않고 파일 머리만 읽으므로 데이터는 한 줄이면 된다 — 큰 크기도 가볍다). tint가 다르면 바이트가 다르다 */
const png = (w = 2048, h = 1152, alpha = false, tint = 0) => {
  const bpp = alpha ? 4 : 3; const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * bpp, (tint % 250) + 1)]);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = alpha ? 6 : 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(row)), chunk('IEND', Buffer.alloc(0))]);
};
/** 헤더가 w × h인 최소 JPEG */
const jpg = (w = 2048, h = 1152) => { const sof = Buffer.alloc(19); sof.writeUInt16BE(17, 0); sof[2] = 8; sof.writeUInt16BE(h, 3); sof.writeUInt16BE(w, 5); sof[7] = 3; sof.set([1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1], 8); return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xc0]), sof, Buffer.from([0xff, 0xd9])]); };

const snap = (revisionId: string, o: { transparent?: boolean } = {}): ShotSnapshot => ({
  v: SHOT_SNAPSHOT_VERSION, renderer: PHOTO_CONFIG.rendererVersion,
  model: { space: 'model-mm-y-up', revisionId, frontYawDeg: 20, bounds: { min: [-176, 0, -246.1], max: [136, 210.7, -3.6] } },
  camera: { position: [300, 200, 400], target: [0, 100, -100], rollDeg: 0, projection: { kind: 'perspective', fovDeg: 40 } },
  lens: 'standard', frame: { aspect: '16:9', ratio: 16 / 9 }, quality: 'default',
  look: { environment: 'bright_studio', solid: null, brightness: 1, azimuthDeg: 35, shadow: true, transparent: !!o.transparent },
  material: 'realistic', focus: { partId: null }, effect: { kind: 'none' },
});

describe('shot output size', () => {
  const base = (aspect: string, quality: string, ratio: number) => ({ quality, frame: { aspect, ratio } }) as unknown as ShotSnapshot;
  it('accepts the asked size or a lower quality, nothing else', () => {
    expect(outputSizeMatches(base('16:9', 'default', 16 / 9), 2048, 1152)).toBe(true);
    expect(outputSizeMatches(base('16:9', 'default', 16 / 9), 1024, 576)).toBe(true); // 동의해 낮춘 재시도
    expect(outputSizeMatches(base('4:5', 'default', 0.8), 1638, 2048)).toBe(true);
    expect(outputSizeMatches(base('9:16', 'light', 9 / 16), 1152, 2048)).toBe(false); // light로 찍었다면서 default 크기
    expect(outputSizeMatches(base('16:9', 'default', 16 / 9), 2048, 2048)).toBe(false);
    expect(outputSizeMatches(base('16:9', 'light', 16 / 9), 2048, 1152)).toBe(false);
    expect(outputSizeMatches(base('current', 'default', 1.3), 2048, 1575)).toBe(true); // 1.3 → 1575.4, 반올림 오차 1px 안
    expect(outputSizeMatches(base('current', 'default', 1.3), 2048, 1570)).toBe(false);
  });
});

describe.skipIf(!url)('photo mode · saved shots', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage'); let del: typeof import('../src/lib/account-delete'); let ex: typeof import('../src/lib/data-export');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b' | 'gone', Who> = {} as never;
  let seq = 0; const rid = () => `req-${stamp}-${++seq}-${randomBytes(3).toString('hex')}`;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 21) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const decode = async (res: Response) => wire.decode<{ data?: any; notFound?: boolean }>(await res.text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (fn: string, args: unknown[], as: Who) => decode(await web(`/api/rpc/photo-results/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } }));
  const load = async (id: string, as: Who) => decode(await web(`/api/load/photo-results?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/projects/${id}` })}`, as));
  /** savePhotoResult(workId, input, FORM) — 웹의 rpc와 같은 모양 */
  const save = async (as: Who, work: string, rev: string, file: Buffer | null, o2: { requestId?: string; transparent?: boolean; mime?: string; input?: Record<string, unknown> } = {}) => {
    const body = new FormData();
    body.set('__args', wire.encode([work, { requestId: o2.requestId ?? rid(), revisionId: rev, snapshot: snap(rev, o2), source: 'manual', ...o2.input }, { __form: 2 }]));
    if (file) body.append('__2:file', new File([new Uint8Array(file)], 'photo.png', { type: o2.mime ?? 'image/png' }));
    return (await decode(await web('/api/rpc/photo-results/savePhotoResult', as, { method: 'POST', body, headers: { 'x-lefa-rpc': '1' } }))).data;
  };
  const apply = async (as: Who, work: string, ids: string[], how: 'cover' | 'gallery', expect?: string | null) => (await rpc('applyPhotoResults', [work, ids, how, expect], as)).data;
  const clearHits = () => db.delete(t.rateHits).where(o.sql`${t.rateHits.key} like 'photo-save:%'`);
  const makeWork = async (as: Who, extra: Record<string, unknown> = {}) => {
    const [p] = await db.insert(t.projects).values({ ownerId: as.id, title: `Shots ${seq}`, slug: `shots-${stamp}-${++seq}`, permissions: t.DEFAULT_PERMISSIONS, ...extra }).returning();
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'litor', sourceFileKey: 'x', sourceFileName: 'a.litor', status: 'ready', packageKey: 'none' }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    return { id: p!.id, rev: r!.id };
  };
  const row = async (id: string) => (await db.select().from(t.photoResults).where(o.eq(t.photoResults.id, id)))[0];
  const mediaRow = async (id: string) => (await db.select().from(t.media).where(o.eq(t.media.id, id)))[0];
  const galleryOf = async (work: string) => (await db.select().from(t.projectMedia).where(o.eq(t.projectMedia.projectId, work)).orderBy(t.projectMedia.position)).map((g) => g.mediaId);
  const coverOf = async (work: string) => (await db.select().from(t.projects).where(o.eq(t.projects.id, work)))[0]!.coverMediaId;
  const kinds = async (user: string) => (await db.select().from(t.analyticsEvents).where(o.and(o.eq(t.analyticsEvents.ownerId, user), o.inArray(t.analyticsEvents.kind, [...t.PHOTO_EVENT_KINDS])))).map((e) => e.kind + (e.detail ? `:${e.detail}` : ''));

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-photo-')); process.env.PHOTO_MODE = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage'); del = await import('../src/lib/account-delete'); ex = await import('../src/lib/data-export');
    for (const name of ['a', 'b', 'gone'] as const) {
      const [u] = await db.insert(t.users).values({ email: `photo-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Photo ${name}`, handle: `photo_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
  });

  it('saves a shot privately: file + settings, only for the owner, and lists it newest first', async () => {
    const w = await makeWork(who.a);
    const r = await save(who.a, w.id, w.rev, png(2048, 1152, false, 1));
    expect(r).toMatchObject({ ok: true, replayed: false, result: { status: 'saved', width: 2048, height: 1152, source: 'manual', revision: { id: w.rev, number: 1, current: true }, usedIn: { cover: false, gallery: false } } });
    expect(r.result.url).toMatch(/^\/files\//); expect(r.result.snapshot.look.environment).toBe('bright_studio');
    const m = await mediaRow(r.result.mediaId);
    expect(m).toMatchObject({ kind: 'render', ownerId: who.a.id, mime: 'image/png', derivation: { kind: 'view', revisionId: w.rev } });
    expect(await storage.exists(m!.storageKey)).not.toBeNull();
    expect(await galleryOf(w.id)).toEqual([]); // 저장만으로는 작품에 붙지 않는다
    const second = await save(who.a, w.id, w.rev, png(2048, 1152, false, 2));
    const page = (await load(w.id, who.a)).data;
    expect(page.results.map((x: { id: string }) => x.id)).toEqual([second.result.id, r.result.id]);
    expect(page).toMatchObject({ count: 2, limit: 60, work: { id: w.id, published: false, coverId: null, room: 100, currentRevisionId: w.rev } });
    // 남의 작품 · 남의 결과 · 로그인 없음은 없는 것과 같다
    expect((await load(w.id, who.b)).notFound).toBe(true);
    expect(await save(who.b, w.id, w.rev, png())).toMatchObject({ code: 'NOT_FOUND' });
    expect(await rpc('deletePhotoResult', [r.result.id], who.b)).toMatchObject({ data: { code: 'NOT_FOUND' } });
    expect(await rpc('applyPhotoResults', [w.id, [r.result.id], 'gallery'], who.b)).toMatchObject({ data: { code: 'NOT_FOUND' } });
    expect(await row(r.result.id)).toBeDefined(); expect(await mediaRow(r.result.mediaId)).toBeDefined();
    expect(await rpc('applyPhotoResults', [w.id, [r.result.id], 'gallery'], { id: '', cookie: 'nope' })).toMatchObject({ data: { code: 'NOT_FOUND' } });
    expect(await kinds(who.a.id)).toContain(`result_saved:2048x1152`);
  });

  it('is idempotent: the same request id twice is one result, one file, one gallery item', async () => {
    const w = await makeWork(who.a); const requestId = rid();
    const first = await save(who.a, w.id, w.rev, png(2048, 1152, false, 3), { requestId });
    const again = await save(who.a, w.id, w.rev, png(2048, 1152, false, 4), { requestId }); // 다시 보냄 — 파일이 달라도 처음 것
    expect(again).toMatchObject({ ok: true, replayed: true, result: { id: first.result.id, mediaId: first.result.mediaId } });
    const both = await Promise.all([save(who.a, w.id, w.rev, png(2048, 1152, false, 5), { requestId: rid() + '-p' }), save(who.a, w.id, w.rev, png(2048, 1152, false, 5), { requestId: rid() + '-q' })]);
    expect(both.every((x) => x.ok)).toBe(true);
    const sameTwice = rid(); const race = await Promise.all([save(who.a, w.id, w.rev, png(2048, 1152, false, 6), { requestId: sameTwice }), save(who.a, w.id, w.rev, png(2048, 1152, false, 6), { requestId: sameTwice })]);
    expect(new Set(race.map((x) => x.result.id)).size).toBe(1);
    expect(race.filter((x) => !x.replayed)).toHaveLength(1);
    const rows = await db.select().from(t.photoResults).where(o.eq(t.photoResults.projectId, w.id));
    expect(rows).toHaveLength(4);
    // 같은 결과를 두 번 눌러 써도 갤러리 항목은 하나
    const ids = [first.result.id];
    const a1 = await apply(who.a, w.id, ids, 'gallery'); const a2 = await apply(who.a, w.id, ids, 'gallery');
    expect(a1).toMatchObject({ ok: true, added: 1, skipped: 0, replayed: false }); expect(a2).toMatchObject({ ok: true, added: 0, skipped: 1, replayed: true });
    expect(await galleryOf(w.id)).toEqual([first.result.mediaId]);
    // 요청 id를 다른 작품에 쓰면 거절 (주인마다 유일)
    const other = await makeWork(who.a);
    expect(await save(who.a, other.id, other.rev, png(), { requestId })).toMatchObject({ code: 'BAD_INPUT', field: 'requestId' });
  });

  it('checks input: request id, version, settings, file type, transparency and sizes', async () => {
    const w = await makeWork(who.a);
    expect(await save(who.a, w.id, w.rev, png(), { requestId: 'short' })).toMatchObject({ code: 'BAD_INPUT', field: 'requestId' });
    expect(await save(who.a, w.id, 'nope', png())).toMatchObject({ code: 'BAD_INPUT', field: 'revisionId' });
    expect(await save(who.a, w.id, crypto.randomUUID(), png())).toMatchObject({ code: 'BAD_INPUT', field: 'revisionId' }); // 이 작품의 버전이 아니다
    expect(await save(who.a, w.id, w.rev, png(), { input: { source: 'magic' } })).toMatchObject({ code: 'BAD_INPUT', field: 'source' });
    expect(await save(who.a, w.id, w.rev, png(), { input: { snapshot: { v: 1 } } })).toMatchObject({ code: 'BAD_INPUT', field: 'snapshot' });
    expect(await save(who.a, w.id, w.rev, png(), { input: { snapshot: { ...snap(w.rev), extra: 1 } } })).toMatchObject({ code: 'BAD_INPUT', field: 'snapshot' });
    expect(await save(who.a, w.id, w.rev, png(), { input: { snapshot: snap('00000000-0000-4000-8000-000000000000') } })).toMatchObject({ code: 'BAD_INPUT', field: 'snapshot' }); // 설정이 말하는 버전이 다르다
    expect(await save(who.a, w.id, w.rev, null)).toMatchObject({ code: 'BAD_INPUT', field: 'file' });
    expect(await save(who.a, w.id, w.rev, Buffer.from('not an image'))).toMatchObject({ code: 'BAD_INPUT', field: 'file' });
    // 투명 설정인데 JPEG면 거절 (서버는 JPEG로 낮추지도 않는다), PNG면 통과
    expect(await save(who.a, w.id, w.rev, jpg(), { transparent: true, mime: 'image/jpeg' })).toMatchObject({ code: 'BAD_INPUT', field: 'file', error: 'A transparent photo has to be a PNG.' });
    expect(await save(who.a, w.id, w.rev, png(2048, 1152, true), { transparent: true })).toMatchObject({ ok: true });
    expect(await save(who.a, w.id, w.rev, jpg(), { mime: 'image/jpeg' })).toMatchObject({ ok: true, result: { width: 2048, height: 1152 } });
    // 설정이 말하는 크기와 다르면 거절, 품질을 낮춰(1,024px) 다시 찍은 것은 받는다
    expect(await save(who.a, w.id, w.rev, png(1000, 700))).toMatchObject({ code: 'BAD_INPUT', field: 'file', error: 'The photo’s size doesn’t match the shot settings. Try taking it again.' });
    expect(await save(who.a, w.id, w.rev, png(1024, 576))).toMatchObject({ ok: true, result: { width: 1024, height: 576 } });
    // 4,096 넘는 긴 변 · 20 MB 넘는 파일: 줄이지 않고 1,024px로 다시 찍도록 안내
    expect(await save(who.a, w.id, w.rev, png(5000, 2))).toMatchObject({ code: 'TOO_LARGE', retry: { maxLongSide: 1024 } });
    const big = Buffer.concat([png(2048, 1152), Buffer.alloc(21 * 1024 * 1024)]);
    expect(await save(who.a, w.id, w.rev, big)).toMatchObject({ code: 'TOO_LARGE', error: 'This photo is larger than 20 MB, so it can’t be saved.', retry: { maxLongSide: 1024 } });
    expect((await db.select().from(t.photoResults).where(o.eq(t.photoResults.projectId, w.id)))).toHaveLength(3); // 거절한 것은 남지 않는다
    expect((await db.select().from(t.media).where(o.and(o.eq(t.media.ownerId, who.a.id), o.eq(t.media.kind, 'render'), o.sql`${t.media.derivation}->>'revisionId' = ${w.rev}`)))).toHaveLength(3); // 올린 파일도 남지 않는다
  });

  it('caps shots per work and the save rate, without touching the monthly image allowance', async () => {
    process.env.PHOTO_RESULTS_MAX_PER_WORK = '3'; process.env.PHOTO_RESULTS_SAVES_PER_HOUR = '4'; await clearHits();
    try {
      const w = await makeWork(who.b);
      for (let i = 0; i < 3; i++) expect(await save(who.b, w.id, w.rev, png(2048, 1152, false, 10 + i))).toMatchObject({ ok: true });
      const full = await save(who.b, w.id, w.rev, png(2048, 1152, false, 20));
      expect(full).toMatchObject({ code: 'LIMIT', params: { max: 3 } });
      // 같은 요청 id를 다시 보내는 것은 한도와 속도에 세지 않는다
      const first = (await db.select().from(t.photoResults).where(o.eq(t.photoResults.projectId, w.id)))[0]!;
      expect(await save(who.b, w.id, w.rev, png(), { requestId: first.requestId })).toMatchObject({ ok: true, replayed: true });
      // 한 사람의 속도: 다른 작품이라도 한 시간에 4번 (위 3번이 이미 셌다 — 한도에 걸려 거절된 것은 세지 않는다)
      const w2 = await makeWork(who.b);
      expect(await save(who.b, w2.id, w2.rev, png(2048, 1152, false, 30))).toMatchObject({ ok: true });
      expect(await save(who.b, w2.id, w2.rev, png(2048, 1152, false, 31))).toMatchObject({ code: 'RATE_LIMITED' });
      // 월 이미지 한도(media_image_monthly)에는 올라가지 않는다
      const usage = await db.execute(o.sql`select count(*)::int as n from media_jobs where user_id = ${who.b.id}`) as unknown as { n: number }[];
      expect(usage[0]!.n).toBe(0);
    } finally { delete process.env.PHOTO_RESULTS_MAX_PER_WORK; delete process.env.PHOTO_RESULTS_SAVES_PER_HOUR; await clearHits(); }
  });

  it('applies as cover (appended at the end, old cover untouched), as gallery, and N at once', async () => {
    await clearHits();
    const w = await makeWork(who.a);
    const old = await db.insert(t.media).values({ ownerId: who.a.id, kind: 'image', storageKey: `media/${who.a.id}/old.jpg`, mime: 'image/jpeg', bytes: 3 }).returning();
    await db.insert(t.projectMedia).values({ projectId: w.id, mediaId: old[0]!.id, position: 0 }); await db.update(t.projects).set({ coverMediaId: old[0]!.id }).where(o.eq(t.projects.id, w.id));
    const [s1, s2, s3, s4] = [await save(who.a, w.id, w.rev, png(2048, 1152, false, 40)), await save(who.a, w.id, w.rev, png(2048, 1152, false, 41)), await save(who.a, w.id, w.rev, png(2048, 1152, false, 42)), await save(who.a, w.id, w.rev, png(2048, 1152, false, 43))];
    const rev0 = (await load(w.id, who.a)).data.work.rev;
    // 갤러리에: 대표는 그대로, 끝에 붙는다
    const g = await apply(who.a, w.id, [s1.result.id], 'gallery', rev0);
    expect(g).toMatchObject({ ok: true, added: 1, skipped: 0, coverChanged: false, autoCover: false, coverId: old[0]!.id, galleryCount: 2, published: false, pendingPublish: 0 });
    expect(await galleryOf(w.id)).toEqual([old[0]!.id, s1.result.mediaId]);
    // 낡은 rev로 다른 것을 쓰려 하면 거절 — 아무것도 쓰지 않는다
    expect(await apply(who.a, w.id, [s2.result.id], 'gallery', rev0)).toMatchObject({ code: 'GALLERY_CHANGED' });
    expect(await galleryOf(w.id)).toEqual([old[0]!.id, s1.result.mediaId]);
    // 대표로: 끝에 한 번 붙이고 대표 참조만 바뀐다 — 옛 대표는 그대로 갤러리 앞에 남는다
    const c = await apply(who.a, w.id, [s2.result.id], 'cover', g.rev);
    expect(c).toMatchObject({ ok: true, added: 1, coverChanged: true, coverId: s2.result.mediaId, galleryCount: 3 });
    expect(await galleryOf(w.id)).toEqual([old[0]!.id, s1.result.mediaId, s2.result.mediaId]); expect(await coverOf(w.id)).toBe(s2.result.mediaId);
    // 이미 갤러리에 있는 결과를 대표로: 새로 붙이지 않고 참조만
    const c2 = await apply(who.a, w.id, [s1.result.id], 'cover');
    expect(c2).toMatchObject({ ok: true, added: 0, skipped: 1, coverChanged: true, coverId: s1.result.mediaId, replayed: false });
    expect(await galleryOf(w.id)).toHaveLength(3);
    // N장 추가: 중복은 건너뛴다
    const many = await apply(who.a, w.id, [s1.result.id, s3.result.id, s4.result.id], 'gallery');
    expect(many).toMatchObject({ ok: true, added: 2, skipped: 1, coverChanged: false });
    expect(await galleryOf(w.id)).toEqual([old[0]!.id, s1.result.mediaId, s2.result.mediaId, s3.result.mediaId, s4.result.mediaId]);
    // 화면 상태가 목록에 보인다
    const page = (await load(w.id, who.a)).data;
    expect(page.results.find((r: { id: string }) => r.id === s1.result.id).usedIn).toMatchObject({ cover: true, gallery: true });
    expect(page.work.rev).toBe(many.rev);
    // 입력 검증
    expect(await apply(who.a, w.id, [], 'gallery')).toMatchObject({ code: 'BAD_INPUT' });
    expect(await apply(who.a, w.id, [s1.result.id, s2.result.id], 'cover')).toMatchObject({ code: 'BAD_INPUT' });
    expect(await apply(who.a, w.id, [s1.result.id], 'banner' as never)).toMatchObject({ code: 'BAD_INPUT' });
    expect(await apply(who.a, w.id, ['not-a-uuid'], 'gallery')).toMatchObject({ code: 'BAD_INPUT' });
    expect(await apply(who.a, w.id, Array.from({ length: 13 }, () => crypto.randomUUID()), 'gallery')).toMatchObject({ code: 'BAD_INPUT' });
    // 다른 작품의 결과는 쓸 수 없다
    const w2 = await makeWork(who.a);
    expect(await apply(who.a, w2.id, [s1.result.id], 'gallery')).toMatchObject({ code: 'NOT_FOUND' });
    expect(await kinds(who.a.id)).toEqual(expect.arrayContaining(['photo_applied:cover', 'photo_applied:gallery']));
  });

  it('the preview the screen shows (planApply) is what the server then does', async () => {
    await clearHits();
    const w = await makeWork(who.a);
    const shots = [] as { result: { id: string; mediaId: string } }[];
    for (let i = 0; i < 6; i++) shots.push(await save(who.a, w.id, w.rev, png(2048, 1152, false, 90 + i)));
    const preview = async (ids: string[], as: ApplyAs) => {
      const page = (await load(w.id, who.a)).data;
      const byId = new Map<string, { mediaId: string | null }>(page.results.map((r: { id: string; mediaId: string | null }) => [r.id, r]));
      return { plan: planApply(as, ids.map((id) => ({ resultId: id, mediaId: byId.get(id)!.mediaId })), { coverId: page.work.coverId, galleryIds: page.work.gallery.map((g: { id: string }) => g.id), max: page.work.max }), rev: page.work.rev as string };
    };
    const media = (i: number) => shots[i]!.result.mediaId;
    const step = async (idx: number[], as: ApplyAs) => {
      const ids = idx.map((i) => shots[i]!.result.id);
      const { plan, rev } = await preview(ids, as);
      const r = await apply(who.a, w.id, ids, as, rev);
      expect(r).toMatchObject({ ok: true, added: plan.fresh.length, skipped: plan.skipped.length + (plan.kind === 'promote' ? 0 : 0), autoCover: plan.autoCover });
      const cover = await coverOf(w.id);
      const want = plan.newCover ? shots.find((x) => x.result.id === plan.newCover)!.result.mediaId : undefined;
      if (want) expect(cover).toBe(want);
      expect(r.coverChanged).toBe(as === 'cover' && plan.newCover !== null);
      return { plan, gallery: await galleryOf(w.id) };
    };
    // 대표가 없다: 대표로 사용 = 첫 대표 (갤러리에 한 번)
    let x = await step([0], 'cover');
    expect(x.plan.kind).toBe('first_cover'); expect(x.gallery).toEqual([media(0)]);
    // 대표가 있다: 새 사진은 맨 뒤에, 대표 참조만 바뀐다
    x = await step([1], 'cover');
    expect(x.plan.kind).toBe('replace_cover'); expect(x.plan.positions).toEqual([2]); expect(x.gallery).toEqual([media(0), media(1)]);
    // 이미 든 사진을 대표로: 자리는 그대로
    x = await step([0], 'cover');
    expect(x.plan.kind).toBe('promote'); expect(x.gallery).toEqual([media(0), media(1)]);
    // N장 추가: 선택 순서대로, 이미 있는 것은 건너뛴다
    x = await step([3, 1, 2], 'gallery');
    expect(x.plan.kind).toBe('add'); expect(x.plan.positions).toEqual([3, 4]); expect(x.plan.skipped).toEqual([shots[1]!.result.id]); expect(x.gallery).toEqual([media(0), media(1), media(3), media(2)]);
    // 대표가 없는 작품에 갤러리 추가: 첫 사진이 대표가 된다는 예고 (autoCover)
    const w2 = await makeWork(who.a);
    const n = await save(who.a, w2.id, w2.rev, png(2048, 1152, false, 99)); const n2 = await save(who.a, w2.id, w2.rev, png(2048, 1152, false, 98));
    const pg = (await load(w2.id, who.a)).data;
    const plan2 = planApply('gallery', [n, n2].map((r) => ({ resultId: r.result.id, mediaId: r.result.mediaId })), { coverId: pg.work.coverId, galleryIds: [], max: pg.work.max });
    expect(plan2).toMatchObject({ kind: 'add', autoCover: true, newCover: n.result.id });
    const r2 = await apply(who.a, w2.id, [n.result.id, n2.result.id], 'gallery', pg.work.rev);
    expect(r2).toMatchObject({ ok: true, added: 2, autoCover: true, coverChanged: false, coverId: n.result.mediaId });
  });

  it('tells the owner when the first photo became the cover on its own, and when the gallery is full', async () => {
    await clearHits();
    const w = await makeWork(who.a);
    const s = await save(who.a, w.id, w.rev, png(2048, 1152, false, 50));
    expect(await apply(who.a, w.id, [s.result.id], 'gallery')).toMatchObject({ ok: true, added: 1, coverChanged: false, autoCover: true, coverId: s.result.mediaId });
    // 갤러리 가득: 새로 붙일 것이 남은 자리보다 많으면 거절, 이미 든 것은 자리를 먹지 않는다
    const full = await makeWork(who.a);
    const fill = await db.insert(t.media).values(Array.from({ length: 99 }, (_, i) => ({ ownerId: who.a.id, kind: 'image' as const, storageKey: `media/${who.a.id}/f${i}-${stamp}.jpg`, mime: 'image/jpeg', bytes: 1 }))).returning();
    await db.insert(t.projectMedia).values(fill.map((m, i) => ({ projectId: full.id, mediaId: m.id, position: i })));
    const [x, y] = [await save(who.a, full.id, full.rev, png(2048, 1152, false, 51)), await save(who.a, full.id, full.rev, png(2048, 1152, false, 52))];
    expect(await apply(who.a, full.id, [x.result.id, y.result.id], 'gallery')).toMatchObject({ code: 'GALLERY_FULL', params: { room: 1, max: 100 } });
    expect(await galleryOf(full.id)).toHaveLength(99);
    expect(await apply(who.a, full.id, [x.result.id], 'gallery')).toMatchObject({ ok: true, added: 1 });
    expect(await apply(who.a, full.id, [y.result.id], 'gallery')).toMatchObject({ code: 'GALLERY_FULL', params: { room: 0 } });
    expect(await apply(who.a, full.id, [x.result.id], 'cover')).toMatchObject({ ok: true, added: 0, replayed: true }); // 이미 대표이고 갤러리에 있다 — 가득이어도 거절하지 않는다
  });

  it('on a published work only the edit copy changes — the public copy waits for Publish changes', async () => {
    await clearHits();
    const w = await makeWork(who.a, { status: 'published', publishedAt: new Date() });
    const first = await save(who.a, w.id, w.rev, png(2048, 1152, false, 60));
    await apply(who.a, w.id, [first.result.id], 'cover');
    const pub = await import('../src/lib/published-media'); await pub.publishMedia(w.id);
    const next = await save(who.a, w.id, w.rev, png(2048, 1152, false, 61));
    const r = await apply(who.a, w.id, [next.result.id], 'cover');
    expect(r).toMatchObject({ ok: true, published: true, pendingPublish: expect.any(Number), coverChanged: true });
    expect(r.pendingPublish).toBeGreaterThan(0);
    const [p] = await db.select().from(t.projects).where(o.eq(t.projects.id, w.id));
    expect(p!.coverMediaId).toBe(next.result.mediaId); expect(p!.publishedCoverMediaId).toBe(first.result.mediaId); // 공개본은 그대로
    expect((await db.select().from(t.projectMediaPublished).where(o.eq(t.projectMediaPublished.projectId, w.id))).map((g) => g.mediaId)).toEqual([first.result.mediaId]);
    expect((await load(w.id, who.a)).data.work).toMatchObject({ published: true, pendingPublish: r.pendingPublish });
    // 공개본이 아직 쓰는 사진은 지울 수 없다 — 편집본에서 빼도 공개본에 남아 있는 동안
    await db.delete(t.projectMedia).where(o.and(o.eq(t.projectMedia.projectId, w.id), o.eq(t.projectMedia.mediaId, first.result.mediaId)));
    expect(await rpc('deletePhotoResult', [first.result.id], who.a)).toMatchObject({ data: { code: 'IN_USE', usedIn: { publishedCover: true, publishedGallery: true, cover: false, gallery: false } } });
    await pub.publishMedia(w.id);
    expect(await rpc('deletePhotoResult', [first.result.id], who.a)).toMatchObject({ data: { ok: true } });
  });

  it('refuses to delete a shot a work uses and says where; deleting an unused one removes row and file', async () => {
    await clearHits();
    const w = await makeWork(who.a);
    const used = await save(who.a, w.id, w.rev, png(2048, 1152, false, 70)); const spare = await save(who.a, w.id, w.rev, png(2048, 1152, false, 71));
    await apply(who.a, w.id, [used.result.id], 'cover');
    const refused = (await rpc('deletePhotoResult', [used.result.id], who.a)).data;
    expect(refused).toMatchObject({ code: 'IN_USE', usedIn: { cover: true, gallery: true } });
    expect(await row(used.result.id)).toBeDefined(); expect(await mediaRow(used.result.mediaId)).toBeDefined();
    // 다듬은 사본(크롭)이 작품에 있으면 그것도 쓰는 곳이다 (원본이 갤러리에 없어도)
    const [crop] = await db.insert(t.media).values({ ownerId: who.a.id, kind: 'render', storageKey: `media/${who.a.id}/crop-${stamp}.png`, mime: 'image/png', bytes: 1, sourceMediaId: spare.result.mediaId }).returning();
    await db.insert(t.projectMedia).values({ projectId: w.id, mediaId: crop!.id, position: 5 });
    expect(await rpc('deletePhotoResult', [spare.result.id], who.a)).toMatchObject({ data: { code: 'IN_USE', usedIn: { edited: true, gallery: false } } });
    await db.delete(t.projectMedia).where(o.eq(t.projectMedia.mediaId, crop!.id)); await db.delete(t.media).where(o.eq(t.media.id, crop!.id));
    const key = (await mediaRow(spare.result.mediaId))!.storageKey;
    expect(await rpc('deletePhotoResult', ['not-a-uuid'], who.a)).toMatchObject({ data: { code: 'NOT_FOUND' } });
    expect(await rpc('deletePhotoResult', [spare.result.id], who.a)).toMatchObject({ data: { ok: true } });
    expect(await row(spare.result.id)).toBeUndefined(); expect(await mediaRow(spare.result.mediaId)).toBeUndefined(); expect(await storage.exists(key)).toBeNull();
    expect(await rpc('deletePhotoResult', [spare.result.id], who.a)).toMatchObject({ data: { code: 'NOT_FOUND' } }); // 두 번 지워도 같다
    // 작품에서 빼면 지울 수 있다
    await db.delete(t.projectMedia).where(o.eq(t.projectMedia.projectId, w.id)); await db.update(t.projects).set({ coverMediaId: null }).where(o.eq(t.projects.id, w.id));
    expect(await rpc('deletePhotoResult', [used.result.id], who.a)).toMatchObject({ data: { ok: true } });
    // 다른 작품이 쓰는 같은 사진이면 행만 지우고 파일은 남긴다 (게시물 등)
    const w2 = await makeWork(who.a); const kept = await save(who.a, w2.id, w2.rev, png(2048, 1152, false, 72));
    const [post] = await db.insert(t.posts).values({ authorId: who.a.id, kind: 'general', body: 'x', visibility: 'draft' }).returning();
    await db.insert(t.postMedia).values({ postId: post!.id, mediaId: kept.result.mediaId, position: 0 });
    expect(await rpc('deletePhotoResult', [kept.result.id], who.a)).toMatchObject({ data: { ok: true } });
    expect(await mediaRow(kept.result.mediaId)).toBeDefined();
  });

  it('keeps shots from older model versions and marks them', async () => {
    await clearHits();
    const w = await makeWork(who.a); const oldShot = await save(who.a, w.id, w.rev, png(2048, 1152, false, 80));
    const [r2] = await db.insert(t.revisions).values({ projectId: w.id, number: 2, source: 'litor', sourceFileKey: 'x', sourceFileName: 'a.litor', status: 'ready', packageKey: 'none' }).returning();
    await db.update(t.projects).set({ currentRevisionId: r2!.id }).where(o.eq(t.projects.id, w.id));
    const page = (await load(w.id, who.a)).data;
    expect(page.results.find((r: { id: string }) => r.id === oldShot.result.id).revision).toEqual({ id: w.rev, number: 1, current: false });
    expect(await apply(who.a, w.id, [oldShot.result.id], 'gallery')).toMatchObject({ ok: true }); // 이전 버전 사진도 그대로 쓸 수 있다
    await db.delete(t.revisions).where(o.eq(t.revisions.id, w.rev)); // 버전을 지워도 사진은 남는다
    expect((await load(w.id, who.a)).data.results.find((r: { id: string }) => r.id === oldShot.result.id)).toMatchObject({ status: 'saved', revision: null });
    // 사진 파일이 사라졌으면 설정만 남고 "없음"
    await db.delete(t.projectMedia).where(o.eq(t.projectMedia.projectId, w.id)); await db.update(t.projects).set({ coverMediaId: null }).where(o.eq(t.projects.id, w.id));
    await db.delete(t.media).where(o.eq(t.media.id, oldShot.result.mediaId));
    expect((await load(w.id, who.a)).data.results.find((r: { id: string }) => r.id === oldShot.result.id)).toMatchObject({ status: 'missing', url: null, mediaId: null });
    expect(await apply(who.a, w.id, [oldShot.result.id], 'gallery')).toMatchObject({ code: 'IMAGE_MISSING' });
  });

  it('takes the browser’s Photo Mode events only from the owner, only with the flag on, and never stores free text', async () => {
    const w = await makeWork(who.a);
    const send = (as: Who | null, body: unknown) => web('/api/events', as, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } });
    const tgt = { kind: 'project', id: w.id };
    expect((await send(who.a, { kind: 'photo_opened', target: tgt })).status).toBe(204);
    expect((await send(who.a, { kind: 'render_finished', target: tgt, detail: { stage: 'render', ms: 2449, tier: 'mid', parts: '1000-4999' } })).status).toBe(204);
    expect((await send(who.a, { kind: 'photo_failed', target: tgt, detail: { stage: 'save', code: 'context_lost' } })).status).toBe(204);
    expect((await send(who.b, { kind: 'photo_opened', target: tgt })).status).toBe(204); // 남의 작품: 받은 척, 남기지 않는다
    expect((await send(null, { kind: 'photo_opened', target: tgt })).status).toBe(204);
    expect((await send(who.a, { kind: 'photo_opened', target: null })).status).toBe(400);
    expect((await send(who.a, { kind: 'photo_opened', target: tgt, detail: { title: 'My secret build' } })).status).toBe(400);
    expect((await send(who.a, { kind: 'photo_opened', target: tgt, detail: 'free text' })).status).toBe(400);
    expect((await send(who.a, { kind: 'render_finished', target: tgt, detail: { stage: 'moon' } })).status).toBe(400);
    expect((await send(who.a, { kind: 'result_saved', target: tgt })).status).toBe(400); // 서버만 남기는 종류
    expect((await send(who.a, { kind: 'photo_applied', target: tgt })).status).toBe(400);
    const mine = await db.select().from(t.analyticsEvents).where(o.and(o.eq(t.analyticsEvents.targetId, w.id), o.inArray(t.analyticsEvents.kind, [...t.PHOTO_EVENT_KINDS])));
    expect(mine.map((e) => `${e.kind}:${e.detail ?? ''}`).sort()).toEqual(['photo_failed:save.context_lost', 'photo_opened:', 'render_finished:render.ms2400.mid.1000-4999'].sort());
    expect(mine.find((e) => e.kind === 'render_finished')!.client).toMatch(/^desktop-/);
    process.env.PHOTO_MODE = '';
    try { expect((await send(who.a, { kind: 'photo_opened', target: tgt })).status).toBe(400); } finally { process.env.PHOTO_MODE = '1'; }
  });

  it('is invisible while PHOTO_MODE is off: actions and the loader are 404', async () => {
    const w = await makeWork(who.a);
    process.env.PHOTO_MODE = '';
    try {
      expect((await web('/api/rpc/photo-results/applyPhotoResults', who.a, { method: 'POST', body: wire.encode([w.id, [], 'gallery']), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).status).toBe(404);
      expect((await web('/api/rpc/photo-results/deletePhotoResult', who.a, { method: 'POST', body: wire.encode([crypto.randomUUID()]), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).status).toBe(404);
      expect((await load(w.id, who.a)).notFound).toBe(true);
    } finally { process.env.PHOTO_MODE = '1'; }
    expect((await load(w.id, who.a)).notFound).toBeUndefined();
  });

  it('puts shots and Photo Mode activity in the data download, and removes them with the account', async () => {
    await clearHits();
    const w = await makeWork(who.gone); const s = await save(who.gone, w.id, w.rev, png(2048, 1152, false, 90));
    await db.insert(t.analyticsEvents).values({ kind: 'photo_opened', ownerId: who.gone.id, day: '2026-12-18', targetKind: 'project', targetId: w.id });
    const e = await ex.requestExport(who.gone.id); await ex.buildExport(e.id);
    const files = unzipSync(new Uint8Array(readFileSync(storage.storagePath(`exports/${who.gone.id}/${e.id}.zip`))));
    const data = JSON.parse(strFromU8(files['lefa-data.json']!));
    expect(data.photoResults).toHaveLength(1);
    expect(data.photoResults[0]).toMatchObject({ id: s.result.id, project_id: w.id, model_version: 1, width: 2048, height: 1152, source: 'manual', snapshot: { look: { environment: 'bright_studio' }, camera: { rollDeg: 0 } } });
    expect(files[data.photoResults[0].file]).toBeDefined(); expect(data.photoResults[0]).not.toHaveProperty('media_id');
    expect(data.photoActivity.map((x: { kind: string }) => x.kind)).toEqual(expect.arrayContaining(['photo_opened', 'result_saved']));
    expect(strFromU8(files['README.txt']!)).toContain('photoResults');
    const key = (await mediaRow(s.result.mediaId))!.storageKey;
    expect(await del.deleteAccount(who.gone.id)).toMatchObject({ ok: true });
    expect(await db.select().from(t.photoResults).where(o.eq(t.photoResults.ownerId, who.gone.id))).toHaveLength(0);
    expect(await kinds(who.gone.id)).toEqual([]);
    expect(await mediaRow(s.result.mediaId)).toBeUndefined(); expect(existsSync(storage.storagePath(key))).toBe(false);
  });
});

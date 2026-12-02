// 완성 기록 "I built this" (10-08, lefa_test DB): 원작과 따로 · 공개 여부는 쓴 사람이 · 숨김 · 정지 · 차단은 댓글과 같은 규칙
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

// 1×1 PNG — 끝에 한 바이트를 붙여 파일마다 다르게
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const png = (n: number) => new File([Buffer.concat([PNG, Buffer.from([n])])], `build-${n}.png`, { type: 'image/png' });

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('build records', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm'); let wire: typeof import('../src/wire');
  let mod: typeof import('../src/lib/moderation'); let storage: string;
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  let owner: Who, anna: Who, ben: Who, cleo: Who, staff: Who, project: string, v1: string, v2: string;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const page = async (as: Who | null, tab = 'builds') =>
    wire.decode<{ data?: any }>(await (await web(`/api/load/project?${new URLSearchParams({ __p: JSON.stringify({ id: project }), __path: `/projects/${project}`, tab })}`, as)).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null, form?: FormData) => {
    if (form) form.set('__args', wire.encode(args));
    return wire.decode<{ data?: any }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: form ?? wire.encode(args), headers: { 'x-lefa-rpc': '1', ...(form ? {} : { 'content-type': 'application/json' }) } })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const record = (as: Who | null, f: Record<string, string | string[] | File[]>) => {
    const form = new FormData(); form.append('__1:projectId', project);
    for (const [k, v] of Object.entries(f)) for (const x of Array.isArray(v) ? v : [v]) form.append(`__1:${k}`, x as string | Blob);
    return rpc('guide', 'saveBuildRecord', [{ __form: 1 }], as, form);
  };
  const person = async (name: string, role: 'member' | 'staff' = 'member'): Promise<Who> => {
    const [u] = await db.insert(t.users).values({ email: `gb-${name}-${stamp}@t.local`, passwordHash: 'x', role }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: `GB ${name}`, handle: `gb-${name}-${stamp}` });
    const cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    return { id: u!.id, cookie };
  };
  const who = (items: { author: { displayName: string } }[]) => items.map((i) => i.author.displayName).sort();
  const rec = async (as: Who) => (await db.select().from(t.buildRecords).where(o.and(o.eq(t.buildRecords.projectId, project), o.eq(t.buildRecords.userId, as.id))))[0];
  const told = () => db.select().from(t.notifications).where(o.and(o.eq(t.notifications.userId, owner.id), o.eq(t.notifications.kind, 'build_record')));

  beforeAll(async () => {
    storage = process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-guide-builds-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire'); mod = await import('../src/lib/moderation');
    owner = await person('owner'); anna = await person('anna'); ben = await person('ben'); cleo = await person('cleo'); staff = await person('staff', 'staff');
    const [pr] = await db.insert(t.projects).values({ ownerId: owner.id, title: `Build Crane ${stamp}`, slug: `gb-${stamp}`, kind: 'buildable', status: 'published', publishedAt: new Date(), permissions: { ...t.DEFAULT_PERMISSIONS, viewParts: 'followers' } }).returning();
    project = pr!.id;
    const mk = async (number: number) => (await db.insert(t.revisions).values({ projectId: project, number, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'a.ldr', status: 'ready', partCount: 10, capabilities: { view3d: false, partSelection: false, poses: false, steps: true }, publishedAt: new Date() }).returning())[0]!.id; // steps: 조립 단계가 있어 Buildable
    v1 = await mk(1); v2 = await mk(2);
    await db.update(t.projects).set({ currentRevisionId: v2 }).where(o.eq(t.projects.id, project));
  });

  it('keeps a completion record apart from the creator’s own work', async () => {
    const r = await record(anna, { version: '1', review: 'Took a weekend. The crane arm was fiddly.', isPublic: 'on', photos: [png(1), png(2)] });
    expect(r.data).toMatchObject({ ok: true, message: 'Saved — the creator was told.' });
    const mine = await rec(anna);
    expect(mine).toMatchObject({ revisionId: v1, isPublic: true, review: 'Took a weekend. The crane arm was fiddly.' });
    // 사진은 기록에만 — 프로젝트의 사진 · 표지 · 갤러리에 섞이지 않는다
    expect((await db.select().from(t.buildRecordMedia).where(o.eq(t.buildRecordMedia.recordId, mine!.id))).length).toBe(2);
    expect((await db.select().from(t.projectMedia).where(o.eq(t.projectMedia.projectId, project))).length).toBe(0);
    expect((await db.select().from(t.projects).where(o.eq(t.projects.id, project)))[0]).toMatchObject({ coverMediaId: null, publishedCoverMediaId: null });
    const d = await page(ben);
    expect(d.p.media).toEqual([]); expect(d.p.cover).toBeNull();
    expect(d.counts.builds).toBe(1);
    expect(d.tabs.map((x: string[]) => x[0])).toContain('builds');
    expect(d.guide.builds).toHaveLength(1);
    expect(d.guide.builds[0]).toMatchObject({ review: 'Took a weekend. The crane arm was fiddly.', revision: 1, isCurrent: false, mine: false, isPublic: true, author: { displayName: 'GB anna' } });
    expect(d.guide.builds[0].photos).toHaveLength(2);
    // 올린 사진은 공개 기록이면 누구나 본다
    expect((await web(d.guide.builds[0].photos[0].url, null)).status).toBe(200);
    // 만든 사람에게 알림 (한 번)
    expect(await told()).toHaveLength(1);
    const item = (await (async () => wire.decode<{ data?: any }>(await (await web(`/api/load/notifications?__p=%7B%7D&__path=%2Fnotifications`, owner)).text()).data)()).items.find((i: { kind: string }) => i.kind === 'build_record'); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(item).toMatchObject({ verb: 'shared a build of', subject: `Build Crane ${stamp}`, href: `/projects/${project}?tab=builds` });
  });

  it('lets the author edit and flip public/private without telling the creator twice, and private is for the author only', async () => {
    expect((await record(anna, { version: '2', review: 'Updated: now on v2', isPublic: 'on', keepSent: '1', keep: [] })).data).toMatchObject({ ok: true, message: 'Saved' });
    expect(await told()).toHaveLength(1); // 다시 저장해도 알림은 한 번
    expect(await rec(anna)).toMatchObject({ revisionId: v2, review: 'Updated: now on v2' });
    // 비공개로 — 남에게는 사라지고 쓴 사람은 그대로 본다
    expect((await record(anna, { review: 'Just for me', keepSent: '1', keep: [] })).data).toMatchObject({ ok: true });
    expect((await page(ben)).guide.builds).toEqual([]); expect((await page(ben)).counts.builds).toBe(0);
    expect((await page(null)).guide.builds).toEqual([]);
    const own = (await page(anna)).guide.builds; expect(own).toHaveLength(1); expect(own[0]).toMatchObject({ mine: true, isPublic: false });
    expect((await page(ben)).tabs.map((x: string[]) => x[0])).toContain('builds'); // Buildable이니 기록하러 올 수 있다
    // 다시 공개로 돌려도 알림은 늘지 않는다
    expect((await record(anna, { review: 'Public again', isPublic: 'on', keepSent: '1', keep: [] })).data).toMatchObject({ ok: true });
    expect(await told()).toHaveLength(1);
  });

  it('keeps and removes photos, caps them at six, and deletes the files with the record', async () => {
    const mine = (await rec(anna))!;
    const withPhotos = await record(anna, { review: 'photos', isPublic: 'on', photos: [png(3), png(4), png(5)] });
    expect(withPhotos.data).toMatchObject({ ok: true });
    const ids = (await db.select().from(t.buildRecordMedia).where(o.eq(t.buildRecordMedia.recordId, mine.id)).orderBy(t.buildRecordMedia.position)).map((m) => m.mediaId);
    expect(ids).toHaveLength(3);
    // keep에 없는 사진은 지운다 (파일까지)
    const [drop] = await db.select().from(t.media).where(o.eq(t.media.id, ids[2]!));
    expect(existsSync(join(storage, drop!.storageKey))).toBe(true);
    expect((await record(anna, { review: 'two left', isPublic: 'on', keepSent: '1', keep: [ids[0]!, ids[1]!] })).data).toMatchObject({ ok: true });
    expect((await db.select().from(t.media).where(o.eq(t.media.id, ids[2]!))).length).toBe(0);
    expect(existsSync(join(storage, drop!.storageKey))).toBe(false);
    expect((await record(anna, { review: 'too many', isPublic: 'on', keepSent: '1', keep: [ids[0]!, ids[1]!], photos: [1, 2, 3, 4, 5].map(png) })).data.error).toBe('Up to 6 photos per record.');
    expect((await record(anna, { review: 'not an image', isPublic: 'on', keepSent: '1', keep: [ids[0]!, ids[1]!], photos: [new File(['nope'], 'a.png', { type: 'image/png' })] })).data.error).toMatch(/isn’t a JPEG/);
    // 지우면 사진 파일도 간다
    const [keepRow] = await db.select().from(t.media).where(o.eq(t.media.id, ids[0]!));
    expect((await rpc('guide', 'deleteBuildRecord', [project], anna)).data).toMatchObject({ ok: true });
    expect(await rec(anna)).toBeUndefined();
    expect(existsSync(join(storage, keepRow!.storageKey))).toBe(false);
    expect((await rpc('guide', 'deleteBuildRecord', [project], anna)).data.error).toBe('There is nothing to delete.');
  });

  it('refuses the creator, anonymous people, other versions, and public records when the creator asks to be asked first', async () => {
    expect((await record(owner, { review: 'mine', isPublic: 'on' })).data.error).toMatch(/your own project/);
    expect((await record(null, { review: 'x' })).data).toMatchObject({ needLogin: true });
    expect((await record(ben, { version: '9', review: 'x' })).data.error).toBe('That version isn’t available.');
    expect((await record(ben, { review: 'x'.repeat(1001) })).data.error).toMatch(/under 1,000/);
    await db.update(t.projects).set({ permissions: { ...t.DEFAULT_PERMISSIONS, viewParts: 'followers', allowBuilds: false } }).where(o.eq(t.projects.id, project));
    expect((await record(ben, { review: 'public?', isPublic: 'on' })).data.error).toMatch(/can only stay private/);
    expect((await record(ben, { review: 'private is fine' })).data).toMatchObject({ ok: true });
    expect((await page(ben)).guide.buildsPublicOk).toBe(false);
    expect((await page(cleo)).guide.builds).toEqual([]);
    await db.update(t.projects).set({ permissions: { ...t.DEFAULT_PERMISSIONS, viewParts: 'followers' } }).where(o.eq(t.projects.id, project));
    await db.delete(t.buildRecords).where(o.eq(t.buildRecords.userId, ben.id));
  });

  it('hides blocked people, hidden records and suspended authors the way comments are hidden', async () => {
    for (const w of [anna, ben]) expect((await record(w, { review: `by ${w.id.slice(0, 4)}`, isPublic: 'on' })).data).toMatchObject({ ok: true });
    expect(who((await page(cleo)).guide.builds)).toEqual(['GB anna', 'GB ben']);
    // 차단: 한쪽이 막으면 서로 안 보인다
    await db.insert(t.blocks).values({ blockerId: cleo.id, blockedId: ben.id });
    expect(who((await page(cleo)).guide.builds)).toEqual(['GB anna']); expect((await page(cleo)).counts.builds).toBe(1);
    await db.delete(t.blocks).where(o.eq(t.blocks.blockerId, cleo.id));
    await db.insert(t.blocks).values({ blockerId: ben.id, blockedId: cleo.id });
    expect(who((await page(cleo)).guide.builds)).toEqual(['GB anna']);
    await db.delete(t.blocks).where(o.eq(t.blocks.blockerId, ben.id));
    // 정지: 정지된 동안 그 사람의 기록은 남에게 안 보인다 (본인은 본다)
    await db.update(t.users).set({ suspendedUntil: new Date(Date.now() + 86_400_000) }).where(o.eq(t.users.id, anna.id));
    expect(who((await page(cleo)).guide.builds)).toEqual(['GB ben']);
    await db.update(t.users).set({ suspendedUntil: null }).where(o.eq(t.users.id, anna.id));
    // 신고 → 운영이 숨김: 남에게는 안 보이고 쓴 사람은 왜 숨겼는지 본다
    const target = (await rec(ben))!;
    expect((await rpc('settings', 'reportContent', ['build', target.id, 'spam', 'ad'], cleo)).data).toMatchObject({ ok: true });
    expect((await db.select().from(t.reports).where(o.eq(t.reports.targetId, target.id)))[0]).toMatchObject({ targetKind: 'build', reporterId: cleo.id });
    const info = await mod.targetInfo('build', target.id);
    expect(info).toMatchObject({ kind: 'build', ownerId: ben.id, gone: false, url: `/projects/${project}?tab=builds`, sub: expect.stringContaining('Build') });
    expect(await mod.decide(staff.id, 'build', target.id, { action: 'hide', reason: 'spam', message: 'This is an advert' })).toEqual({ ok: true });
    expect(who((await page(cleo)).guide.builds)).toEqual(['GB anna']); expect((await page(cleo)).counts.builds).toBe(1);
    const seen = (await page(ben)).guide.builds.find((b: { mine: boolean }) => b.mine);
    expect(seen.hidden).toMatchObject({ reason: 'Spam or advertising', message: 'This is an advert' });
    expect((await db.select().from(t.notifications).where(o.and(o.eq(t.notifications.userId, ben.id), o.eq(t.notifications.kind, 'moderation')))).length).toBe(1);
    await mod.restore(staff.id, 'build', target.id);
    expect(who((await page(cleo)).guide.builds)).toEqual(['GB anna', 'GB ben']);
  });

  it('is removed with the account', async () => {
    const [u] = await db.select().from(t.buildRecords).where(o.eq(t.buildRecords.userId, ben.id));
    expect(u).toBeTruthy();
    const { deleteAccount } = await import('../src/lib/account-delete');
    expect(await deleteAccount(ben.id)).toMatchObject({ ok: true });
    expect(await rec(ben)).toBeUndefined();
  });
});

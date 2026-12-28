// 피드백 시스템 통합 테스트 (lefa_test DB, 웹 경로): 보내기 · 검증 · 중복 · 동의한 것만 저장 · 내 것만 보기 · 비공개 첨부 · 운영자 처리 · 알림 · 탈퇴
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { categoryForPath, cleanLink, redactLog, safePage } from '../src/lib/user-feedback-config';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

describe('feedback rules', () => {
  it('picks the related feature from the screen', () => {
    expect(['/studio/media/projects/x/edit', '/studio/import/new', '/studio/projects', '/projects/x/build', '/parts', '/explore', '/settings/account', '/about'].map(categoryForPath))
      .toEqual(['media_lab', 'import', 'studio', 'viewer', 'parts', 'explore', 'account', 'other']);
  });
  it('removes tokens, mail addresses, query strings and passwords from logs and screens', () => {
    for (const [raw, secret] of [['access_token=abc123def', 'abc123def'], ['{"refreshToken":"abc123","client_secret":"hunter2"}', 'hunter2'], ['GET "/api/load/x?q=john%40example.com&code=Zx81"', 'Zx81']] as const) expect(redactLog(raw)).not.toContain(secret);
    const line = redactLog('GET https://lefa.pics/api/x?token=abc123 a@b.com Bearer eyJhbGciOi.eyJzdWIi.sig password="hunter2" /reset/AbCdEf123 blob:https://x/1');
    for (const secret of ['abc123', 'a@b.com', 'eyJzdWIi', 'hunter2', 'AbCdEf123']) expect(line).not.toContain(secret);
    expect(safePage('/reset/SECRET?x=1')).toBe('/reset/[removed]');
    expect(safePage('/studio?q=private')).toBe('/studio');
  });
  it('takes only http(s) reference links', () => {
    expect(cleanLink('https://instagram.com/p/abc')).toBe('https://instagram.com/p/abc');
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'https://user:pw@example.com', 'nonsense']) expect(cleanLink(bad)).toBeNull();
  });
});

describe.skipIf(!process.env.DATABASE_URL_TEST)('feedback system', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm'); let wire: typeof import('../src/wire');
  type Who = { id: string; cookie: string; handle: string };
  const who: Record<'ana' | 'ben' | 'staff', Who> = {} as never;
  const stamp = Date.now();
  const web = (path: string, as: Who | null, init: RequestInit = {}) => { const h = new Headers(init.headers); if (as) h.set('cookie', `lefa_session=${as.cookie}`); return app.request(`http://lefa.local${path}`, { ...init, headers: h }); };
  const load = async (name: string, path: string, params: Record<string, string>, as: Who | null, sp: Record<string, string> = {}) =>
    wire.decode<{ data?: any; notFound?: boolean; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ ...sp, __p: JSON.stringify(params), __path: path })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/rpc/user-feedback/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const form = async (fn: string, fields: [string, string | File][], as: Who | null, id?: string) => {
    const f = new FormData(); const n = id ? 1 : 0;
    for (const [k, v] of fields) f.append(`__${n}:${k}`, v);
    f.set('__args', wire.encode(id ? [id, { __form: 1 }] : [{ __form: 0 }]));
    return wire.decode<{ data?: any }>(await (await web(`/api/rpc/user-feedback/${fn}`, as, { method: 'POST', body: f, headers: { 'x-lefa-rpc': '1' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const base = (extra: Record<string, string | null> = {}): [string, string][] => Object.entries({ type: 'bug', category: 'media_lab', title: 'Export stops', description: 'The export stops at 80 percent.', page: '/studio/media', version: 'abc1234', ...extra }).filter((e): e is [string, string] => e[1] !== null);
  const shot = () => new File([PNG], 'first frame.png', { type: 'image/png' });
  const notes = (u: Who) => db.select().from(t.notifications).where(o.and(o.eq(t.notifications.userId, u.id), o.eq(t.notifications.kind, 'feedback')));

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-fbk-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    for (const name of ['ana', 'ben', 'staff'] as const) {
      const [u] = await db.insert(t.users).values({ email: `fbk-${name}-${stamp}@t.local`, passwordHash: 'x', role: name === 'staff' ? 'staff' : 'member' }).returning();
      const handle = `fbk_${name}_${stamp}`;
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Fbk ${name}`, handle });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie, handle };
    }
  });

  it('checks the fields, links and files', async () => {
    const send = (extra: Record<string, string | null>, more: [string, string | File][] = []) => form('sendUserFeedback', [...base(extra), ...more], who.ana);
    expect(await form('sendUserFeedback', base(), null)).toMatchObject({ error: 'Log in first.' });
    expect(await send({ type: 'rant' })).toMatchObject({ field: 'type' });
    expect(await send({ category: 'nope' })).toMatchObject({ field: 'category' });
    expect(await send({ title: ' ' })).toMatchObject({ field: 'title' });
    expect(await send({ description: 'short' })).toMatchObject({ field: 'description' });
    expect(await send({}, [['link', 'javascript:alert(1)']])).toMatchObject({ field: 'links' });
    expect(await send({}, [['file', new File(['<svg/>'], 'x.png', { type: 'image/png' })]])).toMatchObject({ field: 'files' });
    expect(await send({}, Array.from({ length: 6 }, () => ['file', shot()] as [string, File]))).toMatchObject({ field: 'files' });
    // 합이 100MB를 넘으면 읽기 전에 막는다
    const half = () => new File([new Uint8Array(51 * 1024 * 1024)], 'v.mp4', { type: 'video/mp4' });
    expect(await send({}, [['file', half()], ['file', half()]])).toMatchObject({ field: 'files', error: 'Attachments can add up to 100 MB at a time.' });
  });

  it('stores diagnostics and project details only with consent, and one item per draft', async () => {
    const [work] = await db.insert(t.projects).values({ ownerId: who.ana.id, title: `Castle ${stamp}`, slug: `castle-${stamp}`, status: 'draft', permissions: t.DEFAULT_PERMISSIONS }).returning();
    const page = `/studio/projects/${work!.id}`;
    const bare = await form('sendUserFeedback', base({ page }), who.ana);
    const [a] = await db.select().from(t.feedbacks).where(o.eq(t.feedbacks.id, bare.id));
    expect(a!.context).toEqual({ page: '/studio/projects/[id]', version: 'abc1234' });
    const clientKey = crypto.randomUUID();
    const diagnostics = JSON.stringify({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Chrome/140.0.0.0', errorCode: 'rpc:x', logs: ['boom token=sekret123'] });
    const fields = base({ page, clientKey, diagnostics, shareProject: 'true' });
    const [first, second] = [await form('sendUserFeedback', fields, who.ana), await form('sendUserFeedback', fields, who.ana)];
    expect(second.id).toBe(first.id);
    const [b] = await db.select().from(t.feedbacks).where(o.eq(t.feedbacks.id, first.id));
    expect(b!.context).toMatchObject({ diagnostics: { browser: 'Chrome 140', os: 'macOS', logs: ['boom token=[removed]'] }, project: { projectId: work!.id, title: `Castle ${stamp}` } });
    // 남의 작품이면 제목은 담지 않는다
    const other = await form('sendUserFeedback', base({ page, shareProject: 'true' }), who.ben);
    const [c] = await db.select().from(t.feedbacks).where(o.eq(t.feedbacks.id, other.id));
    expect((c!.context as { project: object }).project).toEqual({ projectId: work!.id });
  });

  it('keeps each person’s feedback and files private; staff triage it and the sender is told', async () => {
    const sent = await form('sendUserFeedback', [...base({ title: `Private ${stamp}` }), ['link', 'https://youtube.com/watch?v=1'], ['file', shot()]], who.ana);
    const mine = (await load('feedback-detail', `/feedback/${sent.id}`, { id: sent.id }, who.ana)).data.item;
    expect(mine).toMatchObject({ status: 'received', links: ['https://youtube.com/watch?v=1'], admin: null });
    const url = mine.files[0].url as string;
    expect((await web(url, who.ana)).status).toBe(200);
    expect((await web(url, who.staff)).status).toBe(200);
    expect((await web(url, who.ben)).status).toBe(404);
    expect((await web(url, null)).status).toBe(404);
    expect(await load('feedback-detail', `/feedback/${sent.id}`, { id: sent.id }, who.ben)).toMatchObject({ notFound: true });
    expect((await load('feedback', '/feedback', {}, who.ben)).data.rows.map((r: { id: string }) => r.id)).not.toContain(sent.id);
    expect(await form('replyToFeedback', [['content', 'let me in']], who.ben, sent.id)).toMatchObject({ code: 'gone' });
    // 운영자가 아니면 운영 화면 · 처리는 없는 것
    expect(await load('ops-feedback', '/ops/feedback', {}, who.ana)).toMatchObject({ notFound: true });
    expect(await load('ops-feedback-detail', `/ops/feedback/${sent.id}`, { id: sent.id }, who.ana)).toMatchObject({ notFound: true });
    expect(await rpc('changeFeedbackStatus', [sent.id, 'done', ''], who.ana)).toMatchObject({ notFound: true });
    expect(await rpc('changeFeedbackPriority', [sent.id, 'high'], who.ana)).toMatchObject({ notFound: true });
    // 사용자가 '운영자인 척'해도 사용자의 말
    await form('replyToFeedback', [['content', 'more detail'], ['as', 'staff'], ['internal', 'true']], who.ana, sent.id);
    expect((await db.select().from(t.feedbackComments).where(o.eq(t.feedbackComments.feedbackId, sent.id)))[0]).toMatchObject({ staff: false, isInternal: false });

    expect(await form('replyToFeedback', [['content', 'secret memo'], ['as', 'staff'], ['internal', 'true'], ['file', shot()]], who.staff, sent.id)).toEqual({ ok: true });
    expect(await notes(who.ana)).toHaveLength(0);
    expect(await form('replyToFeedback', [['content', 'Looking into it'], ['as', 'staff']], who.staff, sent.id)).toEqual({ ok: true });
    expect((await rpc('changeFeedbackPriority', [sent.id, 'high'], who.staff)).data).toEqual({ ok: true });
    expect((await rpc('changeFeedbackStatus', [sent.id, 'done', 'Fixed the export'], who.staff)).data).toEqual({ ok: true });
    expect(await notes(who.ana)).toHaveLength(2);
    const after = (await load('feedback-detail', `/feedback/${sent.id}`, { id: sent.id }, who.ana)).data.item;
    expect(after.status).toBe('done');
    expect(after.history).toEqual([expect.objectContaining({ from: 'received', to: 'done', reason: 'Fixed the export' })]);
    expect(after.comments.map((c: { content: string }) => c.content)).toEqual(['more detail', 'Looking into it']);
    expect(JSON.stringify(after)).not.toContain('secret memo');
    const admin = (await load('ops-feedback-detail', `/ops/feedback/${sent.id}`, { id: sent.id }, who.staff)).data.item;
    const memo = admin.comments.find((c: { internal: boolean }) => c.internal);
    expect((await web(memo.files[0].url, who.ana)).status).toBe(404);
    expect((await web(memo.files[0].url, who.staff)).status).toBe(200);
    expect(admin.admin.priority).toBe('high');

    await form('replyToFeedback', [['content', 'still broken'], ['kind', 'retest_fail']], who.ana, sent.id);
    const list = (await load('ops-feedback', '/ops/feedback', {}, who.staff, { user: who.ana.handle, status: 'done', priority: 'high', q: `Private ${stamp}`, type: 'bug', category: 'media_lab' })).data;
    expect(list.rows).toEqual([expect.objectContaining({ id: sent.id, userReplied: true })]);
    expect(list.counts.total).toBeGreaterThanOrEqual(list.counts.open + list.counts.inProgress + list.counts.done);
  });

  it('is removed with the account', async () => {
    const sent = await form('sendUserFeedback', [...base(), ['file', shot()]], who.ben);
    const [a] = await db.select().from(t.feedbackAttachments).where(o.eq(t.feedbackAttachments.feedbackId, sent.id));
    const storage = await import('../src/lib/storage');
    expect(await storage.exists(a!.filePath)).not.toBeNull();
    // 운영자가 붙인 파일도 주인의 폴더에 있어 함께 지워진다
    expect(await form('replyToFeedback', [['content', 'see this'], ['as', 'staff'], ['file', shot()]], who.staff, sent.id)).toEqual({ ok: true });
    const theirs = (await db.select().from(t.feedbackAttachments).where(o.eq(t.feedbackAttachments.feedbackId, sent.id))).find((x) => x.uploaderId === who.staff.id);
    expect(theirs!.filePath.startsWith(`feedback/${who.ben.id}/`)).toBe(true);
    const { deleteAccount } = await import('../src/lib/account-delete');
    expect(await deleteAccount(who.ben.id)).toMatchObject({ ok: true });
    expect(await db.select().from(t.feedbacks).where(o.eq(t.feedbacks.userId, who.ben.id))).toEqual([]);
    expect(await storage.exists(a!.filePath)).toBeNull();
    expect(await storage.exists(theirs!.filePath)).toBeNull();
  });
});

// 피드백 시스템 통합 테스트 (lefa_test DB, 웹 경로): 보내기 · 검증 · 중복 · 동의한 것만 저장 · 내 것만 보기 · 비공개 첨부 · 운영자 처리 · 알림 · 탈퇴
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { categoryForPath, cleanLink, cleanStage, FEEDBACK_LIMITS as L, FEEDBACK_PICKS, FEEDBACK_TYPES, maskIds, receiptNo, receiptPrefix, redactLog, safePage, screenName, stageOf, titleFrom } from '../src/lib/user-feedback-config';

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
  it('names the screen and hides ids before showing what is sent', () => {
    const id = '0a1b2c3d-0000-0000-0000-000000000000';
    expect(maskIds(`/studio/projects/${id}/story`)).toBe('/studio/projects/[id]/story');
    expect([`/studio/projects/${id}/story`, `/projects/${id}`, '/explore'].map(screenName)).toEqual(['Work editor', 'Work screen', 'Explore and profiles']);
    expect(FEEDBACK_PICKS.map((k) => FEEDBACK_TYPES.find(([v]) => v === k)?.[1])).toEqual(['Bug', 'Inconvenience', 'A shot I want', 'Work presentation', 'Privacy or security concern', 'Something else']);
  });
  it('takes only http(s) reference links', () => {
    expect(cleanLink('https://instagram.com/p/abc')).toBe('https://instagram.com/p/abc');
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'https://user:pw@example.com', 'nonsense']) expect(cleanLink(bad)).toBeNull();
  });
});

describe('feedback title, receipt number and work step', () => {
  it('makes a title from the first line of what was written', () => {
    expect(titleFrom('  Export   stops  \nmore detail')).toBe('Export stops');
    const long = titleFrom('a'.repeat(L.derivedTitleMax + 20));
    expect(Array.from(long)).toHaveLength(L.derivedTitleMax);
    expect(long.endsWith('…')).toBe(true);
    expect(Array.from(titleFrom('🧱'.repeat(100)))).toHaveLength(L.derivedTitleMax); // 이모지를 반으로 자르지 않는다
  });
  it('writes a receipt number that operators can search', () => {
    expect(receiptNo('0a1b2c3d-0000-0000-0000-000000000000')).toBe('FB-0A1B2C3D');
    expect(receiptPrefix(' fb-0A1B2C3D ')).toBe('0a1b2c3d');
    expect(receiptPrefix('FB-%')).toBeNull();
  });
  it('keeps only the fixed words of the work step', () => {
    expect(stageOf('?tab=showcase&section=model&q=private&scene=0a1b2c3d-0000-0000-0000-000000000000', { n: 2, of: 3 })).toBe('tab=showcase&section=model&at=2/3');
    expect(stageOf('')).toBeUndefined();
    expect(cleanStage('tab=My secret&mode=fine&token=abc&at=1/2x')).toBe('mode=fine');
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
  const base = (extra: Record<string, string | null> = {}): [string, string][] => Object.entries({ type: 'bug', category: 'media_lab', title: 'Export stops', description: 'The export stops at 80 percent.', page: '/studio/media', version: 'abc1234', ...extra }).filter((e): e is [string, string] => e[1] !== null).concat([['include', 'page'], ['include', 'stage']]);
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
    // 로그인한 화면에서 보낸 것은 로그인이 풀리면 이름 없이 받지 않는다
    expect(await form('sendUserFeedback', [...base(), ['member', 'true']], null)).toMatchObject({ error: 'Log in first.' });
    expect(await send({ type: 'rant' })).toMatchObject({ field: 'type' });
    expect(await send({ category: 'nope' })).toMatchObject({ field: 'category' });
    expect(await send({ description: '  ' })).toMatchObject({ field: 'description' });
    expect(await send({ description: 'x'.repeat(L.descriptionMax + 1) })).toMatchObject({ field: 'description' });
    for (const field of ['expected', 'actual', 'steps']) expect(await send({ [field]: 'x'.repeat(L.detailMax + 1) })).toMatchObject({ field });
    expect(await send({}, [['link', 'javascript:alert(1)']])).toMatchObject({ field: 'links' });
    expect(await send({}, [['file', new File(['<svg/>'], 'x.png', { type: 'image/png' })]])).toMatchObject({ field: 'files' });
    expect(await send({}, Array.from({ length: 6 }, () => ['file', shot()] as [string, File]))).toMatchObject({ field: 'files' });
    // 합이 100MB를 넘으면 읽기 전에 막는다
    const half = () => new File([new Uint8Array(51 * 1024 * 1024)], 'v.mp4', { type: 'video/mp4' });
    expect(await send({}, [['file', half()], ['file', half()]])).toMatchObject({ field: 'files', error: 'Attachments can add up to 100 MB at a time.' });
  });

  it('needs only a short text: the title, type and feature are filled in, and a receipt number comes back', async () => {
    const sent = await form('sendUserFeedback', [['description', 'Too dark\nthe whole page'], ['include', 'page'], ['include', 'stage'], ['page', '/studio/projects'], ['stage', 'tab=parts&evil=<b>']], who.ana);
    expect(sent).toMatchObject({ ok: true, receipt: receiptNo(sent.id) });
    const [f] = await db.select().from(t.feedbacks).where(o.eq(t.feedbacks.id, sent.id));
    expect(f).toMatchObject({ type: 'other', category: 'studio', title: 'Too dark', expected: '', actual: '', steps: '' });
    expect((f!.context as { stage: string }).stage).toBe('tab=parts');

    const full = await form('sendUserFeedback', [...base({ type: 'security' }), ['expected', 'Hidden'], ['actual', 'Visible'], ['steps', '1. Open it']], who.ana);
    expect((await load('feedback-detail', `/feedback/${full.id}`, { id: full.id }, who.ana)).data.item).toMatchObject({ receipt: full.receipt, type: 'security', expected: 'Hidden', actual: 'Visible', steps: '1. Open it' });
    expect((await load('feedback', '/feedback', {}, who.ana)).data.rows.find((r: { id: string }) => r.id === full.id).receipt).toBe(full.receipt);
    expect((await form('sendUserFeedback', base({ type: 'expression' }), who.ana)).ok).toBe(true);
    const found = (await load('ops-feedback', '/ops/feedback', {}, who.staff, { q: full.receipt })).data.rows;
    expect(found.map((r: { id: string }) => r.id)).toEqual([full.id]);
  });

  it('takes feedback without logging in: no files, no project, limited per IP, IP not stored, and nobody else can read it', async () => {
    const ip = `203.0.113.${stamp % 250}`;
    const anon = async (fields: [string, string | File][], from = ip) => {
      const f = new FormData(); for (const [k, v] of fields) f.append(`__0:${k}`, v);
      f.set('__args', wire.encode([{ __form: 0 }]));
      return wire.decode<{ data?: any }>(await (await app.request('http://lefa.local/api/rpc/user-feedback/sendUserFeedback', { method: 'POST', body: f, headers: { 'x-lefa-rpc': '1', 'x-forwarded-for': from } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
    };
    const work = '0a1b2c3d-0000-0000-0000-000000000000';
    expect(await anon([['description', 'with a file'], ['file', shot()]])).toMatchObject({ field: 'files', error: 'Log in to attach files.' });
    const clientKey = crypto.randomUUID();
    const fields: [string, string][] = [['description', `Anonymous ${stamp}`], ['page', `/projects/${work}`], ['include', 'page'], ['include', 'project'], ['projectPage', `/projects/${work}`], ['clientKey', clientKey]];
    const [first, again] = [await anon(fields), await anon(fields)];
    expect(again).toEqual(first);
    const [f] = await db.select().from(t.feedbacks).where(o.eq(t.feedbacks.id, first.id));
    expect(f).toMatchObject({ userId: null, category: 'viewer' });
    expect(f!.context).toEqual({ page: '/projects/[id]' });
    expect(JSON.stringify(f)).not.toContain(ip);
    expect((await db.execute(o.sql`select count(*)::int as n from rate_hits where key like ${`%${ip}%`}`) as unknown as { n: number }[])[0]!.n).toBe(0);

    // 남의 눈에는 없는 것
    for (const as of [who.ana, who.ben]) {
      expect(await load('feedback-detail', `/feedback/${first.id}`, { id: first.id }, as)).toMatchObject({ notFound: true });
      expect((await load('feedback', '/feedback', {}, as)).data.rows.map((r: { id: string }) => r.id)).not.toContain(first.id);
      expect(await form('replyToFeedback', [['content', 'hi']], as, first.id)).toMatchObject({ code: 'gone' });
    }
    expect((await load('feedback-detail', `/feedback/${first.id}`, { id: first.id }, null)).data).toBeUndefined();

    // 운영자는 보고 처리한다. 알릴 사람은 없다
    expect((await load('ops-feedback', '/ops/feedback', {}, who.staff, { q: first.receipt })).data.rows[0]).toMatchObject({ id: first.id, anonymous: true, handle: null });
    expect((await load('ops-feedback-detail', `/ops/feedback/${first.id}`, { id: first.id }, who.staff)).data.item.admin).toMatchObject({ userId: null });
    expect(await form('replyToFeedback', [['content', 'noted'], ['as', 'staff'], ['file', shot()]], who.staff, first.id)).toEqual({ ok: true });
    expect((await rpc('changeFeedbackStatus', [first.id, 'reviewing', ''], who.staff)).data).toEqual({ ok: true });

    for (let i = 1; i < L.anonPerIpPerDay; i += 1) expect((await anon([['description', `more ${i}`]])).ok).toBe(true);
    expect(await anon([['description', 'one too many']])).toMatchObject({ code: 'daily_limit' });
    expect((await anon([['description', 'from elsewhere']], '198.51.100.7')).ok).toBe(true);
    await db.delete(t.feedbacks).where(o.isNull(t.feedbacks.userId));
    await db.execute(o.sql`delete from rate_hits where key like 'feedback-anon%'`);
  });

  it('counts an IPv6 /64 as one sender and caps all anonymous feedback per day without blocking members', async () => {
    const anon = async (description: string, from: string) => {
      const f = new FormData(); f.append('__0:description', description); f.set('__args', wire.encode([{ __form: 0 }]));
      return wire.decode<{ data?: any }>(await (await app.request('http://lefa.local/api/rpc/user-feedback/sendUserFeedback', { method: 'POST', body: f, headers: { 'x-lefa-rpc': '1', 'x-forwarded-for': from } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
    };
    const clear = () => db.execute(o.sql`delete from rate_hits where key like 'feedback-anon%'`);
    await clear();
    // 같은 /64 안에서 주소를 바꿔도(줄여 쓰든 펼쳐 쓰든) 한 사람으로 센다
    for (let i = 1; i <= L.anonPerIpPerDay; i += 1) expect((await anon(`v6 ${i}`, `2001:db8:1:2::${i}`)).ok).toBe(true);
    expect(await anon('same network', '2001:0DB8:0001:0002:ffff:ffff:ffff:ffff')).toMatchObject({ code: 'daily_limit' });
    expect((await anon('next network', '2001:db8:1:3::1')).ok).toBe(true);
    // IPv4를 IPv6 모양으로 적은 주소는 그 IPv4로 센다 (모두 한 /64로 묶이지 않게)
    for (let i = 1; i <= L.anonPerIpPerDay; i += 1) expect((await anon(`mapped ${i}`, '::ffff:203.0.113.1')).ok).toBe(true);
    expect(await anon('same v4', '203.0.113.1')).toMatchObject({ code: 'daily_limit' });
    expect((await anon('another v4', '::ffff:203.0.113.2')).ok).toBe(true);

    // 로그인하지 않은 사람 전체의 하루 상한: IP를 계속 바꿔도 넘지 못한다
    await clear();
    await db.execute(o.sql`insert into rate_hits (key) select 'feedback-anon-all' from generate_series(1, ${L.anonAllPerDay - 1}::int)`);
    expect((await anon('the last one', '198.51.100.20')).ok).toBe(true);
    expect(await anon('over the site cap', '198.51.100.21')).toMatchObject({ code: 'daily_limit' });
    expect(await form('sendUserFeedback', [['description', `Member ${stamp}`], ['member', 'true']], who.ben)).toMatchObject({ ok: true });
    await db.delete(t.feedbacks).where(o.isNull(t.feedbacks.userId));
    await clear();
  });

  it('stores diagnostics and project details only with consent, and one item per draft', async () => {
    const [work] = await db.insert(t.projects).values({ ownerId: who.ana.id, title: `Castle ${stamp}`, slug: `castle-${stamp}`, status: 'draft', permissions: t.DEFAULT_PERMISSIONS }).returning();
    const page = `/studio/projects/${work!.id}`;
    const bare = await form('sendUserFeedback', base({ page }), who.ana);
    const [a] = await db.select().from(t.feedbacks).where(o.eq(t.feedbacks.id, bare.id));
    expect(a!.context).toEqual({ page: '/studio/projects/[id]', version: 'abc1234' });
    const clientKey = crypto.randomUUID();
    const diagnostics = JSON.stringify({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Chrome/140.0.0.0', errorCode: 'rpc:x', logs: ['boom token=sekret123'] });
    const fields: [string, string][] = [...base({ page, clientKey, diagnostics, projectPage: page }), ['include', 'browser'], ['include', 'errors'], ['include', 'project']];
    const [first, second] = [await form('sendUserFeedback', fields, who.ana), await form('sendUserFeedback', fields, who.ana)];
    expect(second.id).toBe(first.id);
    const [b] = await db.select().from(t.feedbacks).where(o.eq(t.feedbacks.id, first.id));
    expect(b!.context).toMatchObject({ diagnostics: { browser: 'Chrome 140', os: 'macOS', logs: ['boom token=[removed]'] }, project: { projectId: work!.id, title: `Castle ${stamp}` } });
    // 남의 작품이면 제목은 담지 않는다
    const other = await form('sendUserFeedback', [...base({ page, projectPage: page }), ['include', 'project']], who.ben);
    const [c] = await db.select().from(t.feedbacks).where(o.eq(t.feedbacks.id, other.id));
    expect((c!.context as { project: object }).project).toEqual({ projectId: work!.id });
  });

  it('does not take what was turned off, even when it is sent anyway', async () => {
    const page = '/studio/projects/0a1b2c3d-0000-0000-0000-000000000000';
    const diagnostics = JSON.stringify({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Chrome/140.0.0.0', viewport: '1440x900', language: 'ko-KR', errorCode: 'rpc:x', logs: ['boom'] });
    const everything: [string, string][] = [['description', 'nothing extra'], ['page', page], ['projectPage', page], ['stage', 'tab=parts'], ['diagnostics', diagnostics]];
    const contextOf = async (include: string[]) => {
      const sent = await form('sendUserFeedback', [...everything, ...include.map((k): [string, string] => ['include', k])], who.ana);
      const [f] = await db.select().from(t.feedbacks).where(o.eq(t.feedbacks.id, sent.id));
      return { category: f!.category, context: f!.context };
    };
    expect(await contextOf([])).toEqual({ category: 'other', context: {} });
    expect(await contextOf(['browser'])).toEqual({ category: 'other', context: { diagnostics: { userAgent: expect.any(String), browser: 'Chrome 140', os: 'macOS', viewport: '1440x900', language: 'ko-KR', logs: [] } } });
    expect(await contextOf(['errors'])).toEqual({ category: 'other', context: { diagnostics: { errorCode: 'rpc:x', logs: ['boom'] } } });
    expect(await contextOf(['page', 'stage'])).toEqual({ category: 'studio', context: { page: '/studio/projects/[id]', stage: 'tab=parts' } });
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

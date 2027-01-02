// Ops 새 화면용 읽기 로더 (Today · Inbox · Testers · 한 사람, lefa_test DB): 운영자만 · 숫자 · 거르기 · 메일이 없음 · 초대 · 회수 · 업로드 상태
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
const HOUR = 3_600_000; const DAY = 24 * HOUR;

describe.skipIf(!url)('ops dashboard loaders', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let access: typeof import('../src/lib/cbt-access'); let wire: typeof import('../src/wire');
  const stamp = Date.now(); let seq = 0;
  const people: string[] = [];
  const ago = (ms: number) => new Date(Date.now() - ms);
  const id: Record<string, string> = {}; // 이름 → uuid
  let staff: { id: string; cookie: string }; let outsider: { id: string; cookie: string };

  const load = async (path: string, cookie?: string) => {
    const res = await app.request(`http://lefa.local/api/load/${path}`, { headers: cookie ? { cookie } : {} });
    return { status: res.status, ...(wire.decode(await res.text()) as { data?: any; notFound?: true; redirect?: string }) };
  };
  const ops = async (path: string) => { const r = await load(path, staff.cookie); if (!r.data) throw new Error(`${path}: ${JSON.stringify(r)}`); return r.data; };
  const gone = (r: { status: number; notFound?: true; redirect?: string }) => r.status === 404 || r.notFound === true || !!r.redirect?.startsWith('/login');
  const person = async (name: string, role: 'user' | 'staff' = 'user', email = `dash-${name}-${stamp}@t.local`, verified = true) => {
    const [u] = await db.insert(t.users).values({ email, passwordHash: 'x', role, emailVerifiedAt: verified ? new Date() : null }).returning();
    people.push(u!.id); id[name] = u!.id;
    await db.insert(t.profiles).values({ userId: u!.id, displayName: `Name ${name}`, handle: `${name}_${stamp}`.slice(0, 30) });
    const token = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    return { id: u!.id, email, cookie: `lefa_session=${token}` };
  };
  const work = async (owner: string, title: string) => (await db.insert(t.projects).values({ ownerId: owner, title, slug: `${title.toLowerCase().replace(/\W+/g, '-')}-${++seq}-${stamp}`, permissions: t.DEFAULT_PERMISSIONS }).returning())[0]!;
  const rev = async (projectId: string, number: number, status: 'uploaded' | 'converting' | 'ready' | 'failed', when: Date, extra: Partial<typeof t.revisions.$inferInsert> = {}) =>
    (await db.insert(t.revisions).values({ projectId, number, sourceFileKey: `k/${projectId}/${number}`, sourceFileName: `f${number}.io`, source: 'web_upload', status, createdAt: when, ...extra }).returning())[0]!;

  beforeAll(async () => {
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    access = await import('../src/lib/cbt-access'); wire = await import('../src/wire');
    // 이 파일의 숫자는 표 전체를 센다 — 다른 시험이 남긴 것을 치운다 (시험 DB)
    for (const tbl of ['support_requests', 'feedbacks', 'reports', 'appeals', 'publications', 'creator_applications', 'mail_deliveries', 'mail_campaigns', 'cbt_applications', 'cbt_access'])
      await db.execute(o.sql`delete from ${o.sql.identifier(tbl)}`);
    await db.execute(o.sql`delete from waitlist_signups`);

    staff = await person('staff', 'staff'); outsider = await person('outsider');
    const a = await person('a'); const b = await person('b', 'user', `dash-b-${stamp}@t.local`); const r = await person('r');
    await access.grantAccess(staff.id, { userId: a.id });
    await db.update(t.cbtAccess).set({ note: 'Round 1 batch' }).where(o.eq(t.cbtAccess.userId, a.id));
    await db.insert(t.sessions).values({ id: `s-${stamp}`, userId: a.id, expiresAt: new Date(Date.now() + HOUR) }); // 승인한 뒤 로그인
    // b: 메일 초대 → 같은 메일로 가입해 확인 → 이어짐, 신청에서 온 사람
    await access.grantAccess(staff.id, { email: b.email });
    expect(await access.hasAccess(b.id)).toBe(true);
    const [bAccess] = await db.select().from(t.cbtAccess).where(o.eq(t.cbtAccess.userId, b.id));
    await db.insert(t.cbtApplications).values({ email: null, emailHash: `h-${stamp}-b`, note: 'I build trains', status: 'approved', consentVersion: 'v', entry: 'home', expiresAt: new Date(Date.now() + DAY), accessId: bAccess!.id, createdAt: ago(9 * DAY) });
    // 초대만 받은 사람 · 회수된 사람
    await access.grantAccess(staff.id, { email: `dash-invited-${stamp}@t.local` });
    await db.update(t.cbtAccess).set({ grantedAt: ago(5 * DAY) }).where(o.eq(t.cbtAccess.emailKey, `dash-invited-${stamp}@t.local`));
    await access.grantAccess(staff.id, { userId: r.id });
    const [rAccess] = await db.select().from(t.cbtAccess).where(o.eq(t.cbtAccess.userId, r.id));
    await access.revokeAccess(staff.id, rAccess!.id, 'left the beta');
    id.aAccess = (await db.select().from(t.cbtAccess).where(o.eq(t.cbtAccess.userId, a.id)))[0]!.id; id.bAccess = bAccess!.id; id.rAccess = rAccess!.id;
    id.iAccess = (await db.select().from(t.cbtAccess).where(o.eq(t.cbtAccess.emailKey, `dash-invited-${stamp}@t.local`)))[0]!.id;

    // 올린 것: a — 부품 누락(최신) · 해결된 실패 · 막 실패 · 오래된 실패, b — 정상 · 처리 중, 비참여자 — 실패
    const a1 = await work(a.id, 'Gingerbread fork'); await rev(a1.id, 1, 'ready', ago(3 * DAY), { partCount: 400 });
    await rev(a1.id, 2, 'ready', ago(2 * DAY), { partCount: 412, unmatched: { undrawn: 12, undrawnIds: [], skipped: [{ designation: 'x', count: 5 }, { designation: 'y', count: 4 }, { designation: 'z', count: 3 }] } });
    const a2 = await work(a.id, 'Mini garden'); await rev(a2.id, 1, 'failed', ago(5 * DAY), { failure: { step: 'parse', message: 'Bad header' } }); await rev(a2.id, 2, 'ready', ago(4 * DAY), { partCount: 98 });
    const a3 = await work(a.id, 'Castle gate'); await rev(a3.id, 1, 'failed', ago(HOUR), { failure: { step: 'convert', message: 'Model has no parts after parsing' } });
    const a4 = await work(a.id, 'Old tower'); await rev(a4.id, 1, 'failed', ago(10 * DAY), { failure: { step: 'map', message: 'old' } });
    const b1 = await work(b.id, 'Red train'); await rev(b1.id, 1, 'ready', ago(DAY), { partCount: 50 });
    const b2 = await work(b.id, 'Blue train'); await rev(b2.id, 1, 'converting', ago(HOUR));
    const x1 = await work(outsider.id, 'Outsider model'); await rev(x1.id, 1, 'failed', ago(HOUR), { failure: { step: 'convert', message: 'outsider failure' } });
    await db.execute(o.sql`insert into media_jobs (user_id, kind, format, aspect, status, token_hash) values (${a.id}, 'video', 'mp4', '16:9', 'failed', ${`t1-${stamp}`}), (${a.id}, 'image', 'png', '1:1', 'ready', ${`t2-${stamp}`})`);

    // 문의 · 피드백
    const sup = (userId: string, subject: string, status: 'open' | 'waiting' | 'closed', when: Date) => db.insert(t.supportRequests).values({ userId, topic: 'bug', subject, status, createdAt: when, updatedAt: when }).returning().then(async ([r0]) => {
      await db.insert(t.supportMessages).values({ requestId: r0!.id, authorId: userId, staff: false, body: `Body of ${subject}` }); return r0!; });
    await sup(a.id, 'Cannot upload my file', 'open', ago(2 * DAY)); await sup(b.id, 'Asked about privacy', 'waiting', ago(DAY)); await sup(a.id, 'Old solved thing', 'closed', ago(20 * DAY));
    const fb = async (userId: string | null, title: string, status: string, lastActor: 'user' | 'staff', when: Date, reply = false) => {
      const [f] = await db.insert(t.feedbacks).values({ userId, type: 'usability', category: 'studio', title, description: `About ${title}`, status, lastActor, createdAt: when, updatedAt: when, clientKey: randomUUID() }).returning();
      if (reply) await db.insert(t.feedbackComments).values({ feedbackId: f!.id, authorId: userId, content: 'One more thing', staff: false });
      return f!;
    };
    await fb(a.id, 'Parts list is empty', 'received', 'user', ago(3 * DAY), true); await fb(null, 'Anonymous idea', 'received', 'user', ago(DAY));
    await fb(a.id, 'Steps out of order', 'in_progress', 'staff', ago(4 * DAY)); await fb(a.id, 'Photo mode button', 'reviewing', 'user', ago(2 * HOUR), true); await fb(b.id, 'Loving the viewer', 'done', 'staff', ago(6 * DAY));

    // 그 밖의 처리할 일
    const [camp] = await db.insert(t.mailCampaigns).values({ kind: 'obt_open', status: 'sending' }).returning();
    const sign = async (n: number) => (await db.insert(t.waitlistSignups).values({ email: null, emailHash: `w-${stamp}-${n}`, consentVersion: 'v', entry: 'home', expiresAt: new Date(Date.now() + DAY) }).returning())[0]!;
    await db.insert(t.mailDeliveries).values([{ campaignId: camp!.id, signupId: (await sign(1)).id, status: 'failed', attemptedAt: ago(3 * HOUR) }, { campaignId: camp!.id, signupId: (await sign(2)).id, status: 'sent' }]);
    await db.insert(t.publications).values({ targetKind: 'work', targetId: a1.id, ownerId: a.id, status: 'pending', submittedAt: ago(2 * DAY) });
    await db.insert(t.reports).values([{ reporterId: b.id, targetKind: 'project', targetId: a1.id, reason: 'spam', status: 'open', createdAt: ago(6 * HOUR) }, { reporterId: b.id, targetKind: 'project', targetId: a2.id, reason: 'spam', status: 'reviewing' }]);
    await db.insert(t.appeals).values({ userId: a.id, targetKind: 'project', targetId: a1.id, decisionAt: ago(DAY), body: 'please', status: 'open', createdAt: ago(10 * HOUR) });
    await db.insert(t.creatorApplications).values({ userId: a.id, round: 1, status: 'received', createdAt: ago(DAY) });
    await db.insert(t.cbtApplications).values({ email: `dash-pending-${stamp}@t.local`, emailHash: `h-${stamp}-p`, status: 'pending', consentVersion: 'v', entry: 'home', expiresAt: new Date(Date.now() + DAY), createdAt: ago(4 * HOUR) });
  });
  afterAll(async () => {
    await db.delete(t.users).where(o.inArray(t.users.id, people)); // 작품 · 올린 것 · 문의 · 권한은 따라 지워진다
    for (const tbl of ['cbt_access', 'cbt_applications', 'mail_campaigns', 'waitlist_signups', 'feedbacks', 'reports', 'appeals', 'support_requests', 'publications', 'creator_applications']) await db.execute(o.sql`delete from ${o.sql.identifier(tbl)}`);
  });

  it('is for staff only: the others get 404 on every loader', async () => {
    const paths = ['ops', 'ops-today', 'ops-inbox', 'ops-testers', `ops-tester?id=${id.aAccess}`, 'ops-cbt-applications'];
    for (const p of paths) {
      expect(gone(await load(p)), `${p} anonymous`).toBe(true);
      expect(gone(await load(p, outsider.cookie)), `${p} signed in`).toBe(true);
      expect((await load(p, staff.cookie)).data, `${p} staff`).toBeTruthy();
    }
  });

  it('Today: counts and oldest time per item, testers, and the uploads that went wrong', async () => {
    const d = await ops('ops-today');
    const item = (k: string) => d.needs.items.find((i: { key: string }) => i.key === k);
    expect(d.needs.items.map((i: { key: string }) => i.key)).toEqual(['cbt_applications', 'invites', 'support', 'feedback', 'reports', 'publication', 'founding', 'mail_failed']);
    expect(item('invites')).toMatchObject({ count: 1 });
    expect(Math.round((Date.now() - item('invites').oldest.getTime()) / DAY)).toBe(5);
    expect(item('support')).toMatchObject({ count: 1 });
    expect(Math.round((Date.now() - item('support').oldest.getTime()) / DAY)).toBe(2);
    expect(item('feedback')).toMatchObject({ count: 2, withNewReply: 1 });
    expect(item('reports')).toMatchObject({ count: 2, reports: 1, appeals: 1 });
    expect(Math.round((Date.now() - item('reports').oldest.getTime()) / HOUR)).toBe(10); // 신고(6시간)가 아니라 이의(10시간)가 더 오래됐다
    expect(item('publication')).toMatchObject({ count: 1 });
    expect(item('founding')).toMatchObject({ count: 1 });
    expect(item('mail_failed')).toMatchObject({ count: 1 });
    expect(item('cbt_applications')).toMatchObject({ count: 1 });
    expect(d.needs.total).toBe(1 + 1 + 2 + 2 + 1 + 1 + 1 + 1);
    expect(d.testers).toEqual({ applied: 1, approved: 2, signedInSince: 1, invited: 1, uploads7d: { total: 7, ready: 2, processing: 1, superseded: 2, failed: 1, partsMissing: 1 } });
    // 참여자의 것만 · 해결된 것(더 새 버전이 ready) 제외 · 7일 안만
    expect(d.uploadProblems.map((u: { work: string; state: string }) => [u.work, u.state])).toEqual([['Castle gate', 'failed'], ['Gingerbread fork', 'parts_missing']]);
    expect(d.uploadProblems[0]).toMatchObject({ number: 1, failure: { step: 'convert', message: 'Model has no parts after parsing' }, handle: `a_${stamp}` });
    expect(d.uploadProblems[1]).toMatchObject({ number: 2, missing: 12, missingKinds: 3, parts: 412 });
    expect(d).toMatchObject({ phase: 'RELEASE', badges: { invited: 1, inbox: 3, publication: 1, reports: 2, applications: 1 } });
    expect(d.latestInbox.length).toBeLessThanOrEqual(5);
    expect(JSON.stringify(d)).not.toContain('@');
  });

  it('Inbox: support and feedback in one list, by tab, kind and search, and no email', async () => {
    const inbox = (sp = '') => ops(`ops-inbox${sp}`);
    const needs = await inbox();
    expect(needs).toMatchObject({ kind: 'all', tab: 'needs', counts: { kind: { all: 8, support: 3, feedback: 5 }, tab: { needs: 4, waiting: 2, done: 2, all: 8 } } });
    expect(needs.rows.map((r: { title: string; state: string; kind: string }) => [r.title, r.kind, r.state]).sort()).toEqual([
      ['Anonymous idea', 'feedback', 'untriaged'], ['Cannot upload my file', 'support', 'reply_owed'], ['Parts list is empty', 'feedback', 'untriaged'], ['Photo mode button', 'feedback', 'new_reply']]);
    expect(needs.rows.find((r: { title: string }) => r.title === 'Parts list is empty')).toMatchObject({ newReply: true, needsYou: true, handle: `a_${stamp}`, name: 'Name a' });
    expect(needs.rows.find((r: { title: string }) => r.title === 'Anonymous idea')).toMatchObject({ userId: null, handle: null, name: null });
    expect(needs.rows.find((r: { title: string }) => r.title === 'Cannot upload my file')).toMatchObject({ snippet: 'Body of Cannot upload my file', detail: 'bug' });
    // 가장 최근 활동이 먼저
    const times = needs.rows.map((r: { at: Date }) => r.at.getTime()); expect(times).toEqual([...times].sort((x: number, y: number) => y - x));
    expect((await inbox('?tab=waiting')).rows.map((r: { title: string }) => r.title).sort()).toEqual(['Asked about privacy', 'Steps out of order']);
    expect((await inbox('?tab=done')).rows.map((r: { title: string }) => r.title).sort()).toEqual(['Loving the viewer', 'Old solved thing']);
    expect((await inbox('?tab=all&kind=support')).rows).toHaveLength(3);
    expect((await inbox('?tab=all&kind=feedback')).rows).toHaveLength(5);
    expect((await inbox('?tab=all&kind=feedback')).counts.tab).toMatchObject({ needs: 4, all: 8 }); // 탭 수는 종류와 무관
    expect((await inbox('?tab=all&q=parts')).rows.map((r: { title: string }) => r.title)).toEqual(['Parts list is empty']);
    expect((await inbox(`?tab=all&q=${`b_${stamp}`}`)).rows.map((r: { title: string }) => r.title).sort()).toEqual(['Asked about privacy', 'Loving the viewer']); // 핸들로
    expect((await inbox('?tab=all&q=%25')).rows).toEqual([]);
    expect((await inbox('?tab=bogus&kind=bogus')).tab).toBe('needs');
    expect(JSON.stringify(await inbox('?tab=all'))).not.toContain('@');
  });

  it('Testers: approved, invited and revoked with the counts, search, and flags', async () => {
    const all = await ops('ops-testers');
    expect(all).toMatchObject({ filter: 'all', counts: { all: 4, approved: 2, invited: 1, revoked: 1 }, badges: { invited: 1 } });
    const by = (name: string) => all.rows.find((r: { handle: string | null; email: string }) => r.handle === `${name}_${stamp}`);
    expect(by('a')).toMatchObject({ state: 'approved', works: 4, uploadProblem: true, needsReply: true, email: `dash-a-${stamp}@t.local`, name: 'Name a' });
    expect(by('b')).toMatchObject({ state: 'approved', works: 2, uploadProblem: false, needsReply: false });
    expect(by('r')).toMatchObject({ state: 'revoked', works: 0 });
    expect(all.rows.find((r: { state: string }) => r.state === 'invited')).toMatchObject({ userId: null, handle: null, email: `dash-invited-${stamp}@t.local`, works: 0, joinedAt: null });
    expect(all.rows.at(-1).state).toBe('revoked'); // 회수된 사람은 맨 아래
    expect((await ops('ops-testers?s=approved')).rows).toHaveLength(2);
    expect((await ops('ops-testers?s=invited')).rows).toHaveLength(1);
    expect((await ops('ops-testers?s=revoked')).rows).toHaveLength(1);
    expect((await ops('ops-testers?s=bogus')).filter).toBe('all');
    expect((await ops(`ops-testers?q=${encodeURIComponent(`invited-${stamp}`)}`)).rows).toHaveLength(1);
    expect((await ops(`ops-testers?q=${`a_${stamp}`}`)).rows.map((r: { state: string }) => r.state)).toEqual(['approved']);
    expect((await ops('ops-testers?q=%25')).rows).toEqual([]);
  });

  it('one tester: works, uploads, missing parts, media jobs, messages and history', async () => {
    const a = await ops(`ops-tester?id=${id.aAccess}`);
    expect(a).toMatchObject({ state: 'approved', handle: `a_${stamp}`, name: 'Name a', email: `dash-a-${stamp}@t.local`, wayIn: 'account_grant', grantedBy: 'Name staff',
      stats: { works: 4, uploads: 6, failed: 2, partsMissing: 1, mediaJobs: 2, mediaJobsFailed: 1, messages: 5, needReply: 3 } });
    expect(a.latestSession).toBeInstanceOf(Date);
    expect(a.uploads.map((u: { work: string; number: number; state: string }) => `${u.work} v${u.number} ${u.state}`)).toEqual([
      'Castle gate v1 failed', 'Gingerbread fork v2 parts_missing', 'Gingerbread fork v1 superseded', 'Mini garden v2 ready', 'Mini garden v1 superseded', 'Old tower v1 failed']);
    expect(a.messages.length).toBe(5);
    expect(a.history.map((h: { kind: string }) => h.kind)).toEqual(['joined', 'approved']);
    expect(a.history.find((h: { kind: string }) => h.kind === 'approved')).toMatchObject({ by: 'Name staff', note: 'Round 1 batch' });
    expect(a.lastUploadAt ?? a.stats.lastUpload).toBeInstanceOf(Date);

    const b = await ops(`ops-tester?id=${id.bAccess}`);
    expect(b).toMatchObject({ state: 'approved', wayIn: 'application', stats: { works: 2, uploads: 2, failed: 0, partsMissing: 0, messages: 2 } });
    expect(b.history.map((h: { kind: string }) => h.kind)).toEqual(['applied', 'approved', 'joined']);
    expect(b.uploads.map((u: { state: string }) => u.state)).toEqual(['processing', 'ready']);

    const invited = await ops(`ops-tester?id=${id.iAccess}`);
    expect(invited).toMatchObject({ state: 'invited', userId: null, handle: null, stats: null, uploads: [], messages: [], wayIn: 'email_invite' });
    expect(invited.history.map((h: { kind: string }) => h.kind)).toEqual(['invited']);

    const revoked = await ops(`ops-tester?id=${id.rAccess}`);
    expect(revoked).toMatchObject({ state: 'revoked', revokedBy: 'Name staff' });
    expect(revoked.history.at(-1)).toMatchObject({ kind: 'revoked', by: 'Name staff', note: 'left the beta' });
  });

  it('one tester: an unknown or malformed id is a 404 even for staff, and nothing is written', async () => {
    for (const p of ['ops-tester', 'ops-tester?id=nope', `ops-tester?id=${randomUUID()}`]) {
      const r = await load(p, staff.cookie);
      expect(r.notFound, p).toBe(true);
    }
    const before = (await db.select().from(t.auditLog)).length;
    await ops('ops-today'); await ops('ops-inbox'); await ops('ops-testers');
    expect((await db.select().from(t.auditLog)).length).toBe(before);
  });
});

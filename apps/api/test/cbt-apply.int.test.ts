// CBT 참여 신청 (0081, lefa_test DB): 받기 · 한도 · 동시 신청 · 운영자 승인 → 가입 연결 · 거절 · 삭제 · 내려받기 · 보관 만료. 메일은 보내지 않는다 (전송을 가로챈다)
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const background: Promise<unknown>[] = [];
vi.mock('../src/request', async (original) => {
  const m = await original<typeof import('../src/request')>();
  return { ...m, runInBackground: (p: Promise<unknown>) => { background.push(p.catch(() => {})); m.runInBackground(p); } };
});

const url = process.env.DATABASE_URL_TEST;
type Mail = { to: string; subject: string; text: string };

describe.skipIf(!url)('CBT applications', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let phase: typeof import('../src/lib/service-phase'); let outbox: typeof import('../src/lib/outbox'); let limits: typeof import('../src/lib/limits');
  let config: typeof import('../src/lib/cbt-config'); let access: typeof import('../src/lib/cbt-access'); let wire: typeof import('../src/wire');
  let lib: typeof import('../src/lib/cbt-apply'); let waitlist: typeof import('../src/lib/waitlist'); let storage: typeof import('../src/lib/storage');
  let original: Record<string, unknown>;
  const stamp = Date.now(); let seq = 0;
  const people: string[] = [];
  let mails: Mail[] = []; let logs: string[] = [];
  const UA = 'Mozilla/5.0 (iPhone) Safari/604.1';

  const mail = () => `apply-${stamp}-${++seq}@t.local`;
  const idle = async () => { while (background.length) await Promise.all(background.splice(0)); };
  const deploy = async (value: string) => { vi.stubEnv('SERVICE_PHASE', value); return phase.syncPhase(); };
  const call = async (path: string, args: unknown[], cookie?: string, ip?: string) => {
    const res = await app.request(`http://lefa.local/api/rpc/${path}`, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json', 'user-agent': UA, ...(ip ? { 'x-forwarded-for': ip } : {}), ...(cookie ? { cookie } : {}) } });
    const text = await res.text();
    const body = wire.decode(text) as { data?: any; notFound?: true; error?: string };
    return { status: res.status, ...body };
  };
  const load = async (path: string, cookie?: string) => {
    const res = await app.request(`http://lefa.local/api/load/${path}`, { headers: cookie ? { cookie } : {} });
    return { status: res.status, ...(wire.decode(await res.text()) as { data?: any; notFound?: true; redirect?: string }) };
  };
  const apply = async (email: string, extra: Record<string, unknown> = {}, cookie?: string) => {
    const r = await call('cbt-apply/apply', [{ email, consent: true, age14: true, consentVersion: config.CBT_CONFIG.consentVersion, entry: 'direct', ...extra }], cookie);
    await idle();
    return r.data as { code: string; serviceUrl?: string };
  };
  /** 없는 것처럼 답했는가: 404이거나 notFound 봉투 (화면 데이터는 200에 담아 보낸다) */
  const gone = (r: { status: number; notFound?: true }) => r.status === 404 || r.notFound === true;
  const rows = () => db.select().from(t.cbtApplications).orderBy(t.cbtApplications.createdAt);
  const rowOf = async (email: string) => (await db.select().from(t.cbtApplications).where(o.eq(t.cbtApplications.email, email)))[0]!;
  const person = async (role: 'user' | 'staff' = 'user', email = `apply-user-${stamp}-${++seq}@t.local`, verified = false) => {
    const n = ++seq;
    const [u] = await db.insert(t.users).values({ email, passwordHash: 'x', role, emailVerifiedAt: verified ? new Date() : null }).returning();
    people.push(u!.id);
    await db.insert(t.profiles).values({ userId: u!.id, displayName: 'Applicant', handle: `ap${n}_${stamp}`.slice(0, 30) });
    const token = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    return { id: u!.id, email, cookie: `lefa_session=${token}` };
  };
  const ops = async (fn: string, staff: { cookie: string }, ...args: unknown[]) => { const r = await call(`ops-cbt-apply/${fn}`, args, staff.cookie); await idle(); return r; };
  const invites = () => db.select().from(t.cbtAccess);
  const tokenIn = (m: Mail) => /\/apply\/status\?token=([\w-]+)/.exec(m.text)![1]!;
  const status = async (token: string) => (await load(`cbt-apply-status?token=${token}`)).data as { valid: boolean; email?: string; status?: string; appliedAt?: Date; creatorType?: string | null; expiresAt?: Date; canWithdraw?: boolean };
  const withdraw = async (token: string) => (await call('cbt-apply/withdraw', [{ token }])).data as { code: string };
  const tokens = () => db.select().from(t.cbtApplicationTokens);
  const mailsTo = (email: string) => mails.filter((m) => m.to === email);

  const reset = async () => {
    await idle();
    await db.delete(t.cbtApplications);
    await db.delete(t.cbtAccess);
    await db.delete(t.servicePhaseLog);
    await db.delete(t.auditLog).where(o.sql`${t.auditLog.action} like 'cbt_application.%' or ${t.auditLog.action} like 'cbt_access.%'`);
    await limits.resetLimits('cbt-apply-'); await limits.resetLimits('cbt-status-');
    phase.resetPhaseSync();
  };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-cbtapply-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    phase = await import('../src/lib/service-phase'); outbox = await import('../src/lib/outbox'); limits = await import('../src/lib/limits');
    config = await import('../src/lib/cbt-config'); access = await import('../src/lib/cbt-access'); wire = await import('../src/wire');
    lib = await import('../src/lib/cbt-apply'); waitlist = await import('../src/lib/waitlist'); storage = await import('../src/lib/storage');
    original = { ...config.CBT_CONFIG };
    Object.assign(config.CBT_CONFIG, { retentionDays: 30, contact: 'help@t.local', applyRetentionDays: 180 });
  });
  beforeEach(async () => {
    vi.stubEnv('APP_URL', 'http://localhost:3000'); vi.stubEnv('BETA_URL', 'http://beta.localhost:3000'); vi.stubEnv('CBT_APPLY_ENABLED', '1');
    await reset(); await deploy('CBT');
    mails = []; logs = [];
    for (const k of ['log', 'error', 'warn'] as const) vi.spyOn(console, k).mockImplementation((...a: unknown[]) => { logs.push(a.map(String).join(' ')); });
    outbox.setMailTransport({ sendMail: async (m) => { mails.push(m as Mail); return { id: `msg-${mails.length}` }; } });
  });
  afterEach(async () => {
    await idle();
    // 어떤 시험에서도 서버 로그에 신청자의 메일 주소가 남지 않는다
    expect(logs.filter((l) => l.includes(`apply-${stamp}`))).toEqual([]);
    vi.unstubAllEnvs(); vi.restoreAllMocks(); outbox.setMailTransport(null);
  });
  afterAll(async () => {
    await reset();
    Object.assign(config.CBT_CONFIG, original);
    if (people.length) await db.delete(t.users).where(o.inArray(t.users.id, people));
  });

  it('is a missing page while the switch is off — except the status, link and withdraw paths for what was already received', async () => {
    vi.stubEnv('CBT_APPLY_ENABLED', '');
    const r = await call('cbt-apply/apply', [{ email: mail(), consent: true, age14: true, consentVersion: config.CBT_CONFIG.consentVersion }]);
    expect(r.status).toBe(404);
    expect(gone(await load('cbt-apply'))).toBe(true);
    expect(await rows()).toEqual([]);
    // 상태 · 상태 링크 재요청 · 철회는 꺼져 있어도 동작한다 (없는 토큰이면 정상 응답, 404가 아니다)
    for (const fn of ['requestStatusLink', 'withdraw']) expect((await call(`cbt-apply/${fn}`, [{ email: mail(), token: 'x' }])).status).toBe(200);
    expect(gone(await load('cbt-apply-status?token=x'))).toBe(false);
    // 스위치가 꺼져 cbt-apply 로더가 없으니 상태 로더가 문의처 · 링크 기간을 함께 준다 (토큰이 틀려도)
    expect((await load('cbt-apply-status?token=x')).data).toEqual({ valid: false, contact: 'help@t.local', linkDays: 30 });
    vi.stubEnv('CBT_APPLY_ENABLED', '1');
    expect((await load('cbt-apply')).data).toMatchObject({ open: true, phase: 'CBT', consentVersion: config.CBT_CONFIG.consentVersion, retentionDays: 180, contact: 'help@t.local', noteMax: 300, linkDays: 30, serviceUrl: 'http://localhost:3000' });
  });

  it('closes outside CBT, without a retention period, and refuses bad input in order', async () => {
    await deploy('OBT');
    expect(await apply(mail())).toEqual({ code: 'closed', serviceUrl: 'http://localhost:3000' });
    await deploy('CBT');
    config.CBT_CONFIG.applyRetentionDays = null;
    expect((await apply(mail())).code).toBe('closed');
    expect((await load('cbt-apply')).data).toMatchObject({ open: false });
    config.CBT_CONFIG.applyRetentionDays = 180;
    expect(await apply('nope')).toEqual({ code: 'invalid_email' });
    expect(await apply(`${mail()},other@t.local`)).toEqual({ code: 'invalid_email' });
    expect(await apply(mail(), { consent: false })).toEqual({ code: 'consent_required' });
    expect(await apply(mail(), { age14: false })).toEqual({ code: 'consent_required' });
    expect(await apply(mail(), { age14: undefined })).toEqual({ code: 'consent_required' });
    expect(await apply(mail(), { consentVersion: 'old' })).toEqual({ code: 'consent_required' });
    expect(await apply(mail(), { note: 'x'.repeat(config.CBT_CONFIG.applyNoteMax + 1) })).toEqual({ code: 'note_too_long' });
    expect(await apply(mail(), { note: 'x'.repeat(config.CBT_CONFIG.applyNoteMax) })).toEqual({ code: 'accepted' });
    expect(await rows()).toHaveLength(1);
  });

  it('stores a pending row, mails a receipt with a status link, and answers the same when the address applied before', async () => {
    const email = mail();
    const first = await call('cbt-apply/apply', [{ email: ` ${email.toUpperCase()} `, consent: true, age14: true, consentVersion: config.CBT_CONFIG.consentVersion, entry: 'work', creatorType: 'physical', note: '  I build   trains  ', utm: { source: 'Insta', medium: 'social' } }], 'lefa_lang=ko');
    await idle();
    expect(first.data).toEqual({ code: 'accepted' });
    expect(await rows()).toMatchObject([{ email, emailHash: createHash('sha256').update(email).digest('hex'), status: 'pending', creatorType: 'physical', note: 'I build trains', entry: 'work', locale: 'ko', source: 'insta', medium: 'social', decidedBy: null, accessId: null, consentVersion: config.CBT_CONFIG.consentVersion }]);
    const [stored] = await rows();
    expect(Math.round((stored!.expiresAt.getTime() - Date.now()) / 86_400_000)).toBe(180);
    expect(stored!.receiptMailAt).toBeInstanceOf(Date);
    // 접수 메일: 신청한 화면 언어로, 상태 링크와 함께. 토큰은 해시로만 저장한다
    expect(mails).toMatchObject([{ to: email, subject: expect.stringContaining('클로즈 베타 신청을 받았어요') }]);
    expect(mails[0]!.text).toContain('http://localhost:3000/apply/status?token=');
    const token = tokenIn(mails[0]!);
    expect(await tokens()).toMatchObject([{ id: createHash('sha256').update(token).digest('hex'), applicationId: stored!.id }]);
    expect(JSON.stringify(await tokens())).not.toContain(token);
    // 다시 신청해도 같은 답이고 처음 적은 것을 덮지 않는다. 메일함 주인에게는 상태 링크 메일만 간다
    const again = await call('cbt-apply/apply', [{ email, consent: true, age14: true, consentVersion: config.CBT_CONFIG.consentVersion, creatorType: 'digital', note: 'changed' }], 'lefa_lang=en');
    await idle();
    expect(again.data).toEqual(first.data);
    expect(await rows()).toMatchObject([{ creatorType: 'physical', note: 'I build trains' }]);
    expect(mails).toHaveLength(2);
    expect(mails[1]).toMatchObject({ to: email, subject: expect.stringContaining('신청 상태 링크') }); // 처음 신청한 언어
    expect(await tokens()).toHaveLength(2);
  });

  it('gives the same answer for an address that already has access, and stores nothing', async () => {
    const invited = mail(); const member = await person('user', mail(), true); const staff = await person('staff');
    await access.grantAccess(staff.id, { email: invited });
    await access.grantAccess(staff.id, { userId: member.id });
    expect(await apply(invited)).toEqual({ code: 'accepted' });
    expect(await apply(member.email)).toEqual({ code: 'accepted' });
    expect(await apply(staff.email)).toEqual({ code: 'accepted' });
    expect(await rows()).toEqual([]);
    // 아직 가입하지 않은 초대는 메일함 주인에게 가입 안내를 다시 보낸다. 이미 계정이 있는 쪽에는 아무것도 가지 않는다
    expect(mails).toMatchObject([{ to: invited, subject: expect.stringContaining('closed beta') }]);
    expect(mails[0]!.text).toContain('http://beta.localhost:3000/signup');
    expect(await apply(mail())).toEqual({ code: 'accepted' });
  });

  it('ignores a filled honeypot without storing, mailing or counting it', async () => {
    const email = mail();
    expect(await apply(email, { website: 'http://spam.example' })).toEqual({ code: 'accepted' });
    expect(await rows()).toEqual([]);
    expect(mails).toEqual([]);
    for (let i = 0; i < config.CBT_CONFIG.applyPerIp[0]; i++) expect((await apply(mail(), { website: 'x' })).code).toBe('accepted');
    expect((await apply(mail())).code).toBe('accepted'); // 벌집은 한도를 쓰지 않았다
  });

  it('limits an IP, an address and the number of waiting applications', async () => {
    for (let i = 0; i < config.CBT_CONFIG.applyPerIp[0]; i++) expect((await apply(mail())).code).toBe('accepted');
    expect(await apply(mail())).toEqual({ code: 'rate_limited' });
    await limits.resetLimits('cbt-apply-');
    const email = mail();
    for (let i = 0; i < config.CBT_CONFIG.applyPerEmail[0]; i++) expect((await apply(email)).code).toBe('accepted');
    expect(await apply(email)).toEqual({ code: 'rate_limited' });
    expect(mailsTo(email)).toHaveLength(3); // 접수 1 + 상태 링크 2: 메일함 주인에게 가는 수도 같은 한도 안이다
    await limits.resetLimits('cbt-apply-');
    const before = (await rows()).length;
    config.CBT_CONFIG.applyPendingMax = before;
    try {
      expect(await apply(mail())).toEqual({ code: 'full' });
      expect(await apply(email)).toEqual({ code: 'full' }); // 이미 신청한 메일도 같은 답이라 등록 여부가 드러나지 않는다
    } finally { config.CBT_CONFIG.applyPendingMax = 500; }
    expect(await rows()).toHaveLength(before);
  });

  it('makes one row from two applications at once, with the same answer', async () => {
    const email = mail();
    const body = { email, consent: true, age14: true, consentVersion: config.CBT_CONFIG.consentVersion, creatorType: 'digital' };
    const [a, b] = await Promise.all([call('cbt-apply/apply', [body]), call('cbt-apply/apply', [body])]);
    await idle();
    expect(a).toEqual(b);
    expect(a.data).toEqual({ code: 'accepted' });
    expect(await rows()).toHaveLength(1);
    expect(mailsTo(email)).toHaveLength(2); // 하나는 접수, 하나는 상태 링크
  });

  it('shows the status from the link, for the link only, and lets a link be asked for again', async () => {
    const email = mail(); await apply(email, { creatorType: 'both' });
    const token = tokenIn(mails[0]!);
    const [row] = await rows();
    expect(await status(token)).toEqual({ valid: true, email: waitlist.maskEmail(email), status: 'pending', appliedAt: row!.createdAt, creatorType: 'both', expiresAt: row!.expiresAt, canWithdraw: true, contact: 'help@t.local', linkDays: 30 });
    expect(await status(token)).toMatchObject({ valid: true }); // 열어 보는 것은 토큰을 쓰지 않는다
    expect(JSON.stringify(await status(token))).not.toContain(email);
    for (const bad of ['', 'nope', 'x'.repeat(200)]) expect(await status(bad)).toEqual({ valid: false, contact: 'help@t.local', linkDays: 30 });
    expect((await load('cbt-apply-status')).data).toEqual({ valid: false, contact: 'help@t.local', linkDays: 30 });
    await db.update(t.cbtApplicationTokens).set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await status(token)).toEqual({ valid: false, contact: 'help@t.local', linkDays: 30 });
    // "Already applied? Check your application": 신청이 있는 메일에만 메일이 가고 응답은 같다
    mails = [];
    const known = await call('cbt-apply/requestStatusLink', [{ email }]); await idle();
    const unknown = await call('cbt-apply/requestStatusLink', [{ email: mail() }]); await idle();
    expect(known.data).toEqual({ code: 'accepted' });
    expect(unknown).toEqual(known);
    expect(mails).toHaveLength(1);
    expect(await status(tokenIn(mails[0]!))).toMatchObject({ valid: true, status: 'pending' });
    expect((await call('cbt-apply/requestStatusLink', [{ email: 'nope' }])).data).toEqual({ code: 'invalid_email' });
    for (let i = 0; i < config.CBT_CONFIG.applyPerEmail[0]; i++) await call('cbt-apply/requestStatusLink', [{ email }]);
    expect((await call('cbt-apply/requestStatusLink', [{ email }])).data).toEqual({ code: 'rate_limited' });
  });

  it('withdraws from the link: the email and note go at once, the link stops, and the address can apply again', async () => {
    const email = mail(); await apply(email, { note: 'please' });
    const token = tokenIn(mails[0]!);
    expect(await withdraw('nope')).toEqual({ code: 'expired' });
    expect(await withdraw(token)).toEqual({ code: 'withdrawn' });
    expect(await rows()).toMatchObject([{ status: 'withdrawn', email: null, emailHash: null, note: null }]);
    expect(await tokens()).toEqual([]);
    expect(await status(token)).toEqual({ valid: false, contact: 'help@t.local', linkDays: 30 });
    expect(await withdraw(token)).toEqual({ code: 'expired' });
    // 같은 메일로 다시 신청하면 새 줄
    expect(await apply(email)).toEqual({ code: 'accepted' });
    expect((await rows()).map((r) => r.status)).toEqual(['withdrawn', 'pending']);
    // 승인된 신청은 메일 초대가 따로 있어 링크로 철회하지 못한다
    const staff = await person('staff');
    await ops('approve', staff, (await rowOf(email)).id);
    const t2 = tokenIn(mailsTo(email)[1]!);
    expect(await status(t2)).toMatchObject({ valid: true, status: 'approved', canWithdraw: false });
    expect(await withdraw(t2)).toEqual({ code: 'not_allowed' });
    expect(await rowOf(email)).toMatchObject({ status: 'approved' });
  });

  it('takes a declined address again as pending, and an expired one as a new row', async () => {
    const staff = await person('staff');
    const email = mail(); await apply(email, { note: 'first' });
    const id = (await rowOf(email)).id;
    expect((await ops('reject', staff, id, 'Not a fit this round')).data).toEqual({ ok: true });
    expect(await apply(email, { note: 'second', creatorType: 'both' })).toEqual({ code: 'accepted' });
    expect(await rows()).toMatchObject([{ id, status: 'pending', note: 'second', creatorType: 'both', decidedBy: null, decidedAt: null, decisionMailAt: null }]);
    expect(mailsTo(email).map((m) => m.subject.includes('received') || m.subject.includes('got your'))).toEqual([true, false, true]); // 접수 · 거절 · 다시 접수
    await db.update(t.cbtApplications).set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await apply(email, { note: 'third' })).toEqual({ code: 'accepted' });
    expect(await rows()).toMatchObject([{ id, status: 'expired', email: null, emailHash: null, note: null }, { status: 'pending', email, note: 'third' }]);
    expect((await tokens()).every((k) => k.applicationId !== id)).toBe(true); // 만료된 줄의 링크는 함께 사라진다
  });

  it('is for staff only: everyone else gets a 404', async () => {
    const staff = await person('staff'); const member = await person('user', mail(), true);
    await access.grantAccess(staff.id, { userId: member.id });
    const email = mail(); await apply(email);
    const id = (await rowOf(email)).id;
    for (const who of [undefined, member.cookie]) {
      for (const path of ['ops-cbt-applications', `ops-cbt-application?id=${id}`]) {
        const res = await load(path, who);
        expect(gone(res) || !!res.redirect?.startsWith('/login'), path).toBe(true); // 로그인 전이면 로그인으로
      }
      expect(gone(await call('ops-cbt-apply/approve', [id], who))).toBe(true);
      expect(gone(await call('ops-cbt-apply/reject', [id, 'a note'], who))).toBe(true);
    }
    expect(await rows()).toMatchObject([{ status: 'pending' }]);
    expect(await invites()).toHaveLength(1); // 멤버의 권한 하나뿐
    expect((await load('ops-cbt-applications', staff.cookie)).data).toMatchObject({ filter: 'pending' });
    expect((await load(`ops-cbt-application?id=${id}`, staff.cookie)).data).toMatchObject({ id, email });
  });

  it('lists by status and searches', async () => {
    const staff = await person('staff');
    const a = mail(), b = mail(), c = mail(), w = mail();
    await apply(a, { note: 'I build trains' }); await apply(b, { note: 'moc castles' }); await apply(c); await apply(w);
    await withdraw(tokenIn(mailsTo(w)[0]!));
    await ops('approve', staff, (await rowOf(a)).id); await ops('reject', staff, (await rowOf(b)).id, 'Out of scope');
    const list = async (sp: string) => (await load(`ops-cbt-applications${sp}`, staff.cookie)).data;
    expect(await list('')).toMatchObject({ filter: 'pending', accepting: true, counts: { pending: 1, approved: 1, rejected: 1 }, rows: [{ email: c, status: 'pending' }] });
    expect((await list('?s=approved')).rows).toMatchObject([{ email: a, status: 'approved', decidedBy: 'Applicant', accessId: expect.any(String) }]);
    expect((await list('?s=rejected')).rows).toMatchObject([{ email: b }]);
    expect((await list('?s=all')).rows).toHaveLength(3); // 철회 · 만료는 목록에 없다
    expect((await list('?s=all&q=castle')).rows.map((r: { email: string }) => r.email)).toEqual([b]);
    expect((await list(`?s=all&q=${encodeURIComponent(a.slice(0, 12))}`)).rows.length).toBeGreaterThanOrEqual(1);
    expect((await list('?s=all&q=%25')).rows).toEqual([]); // 검색어의 %는 모두 고르기가 아니다
    expect((await list('?s=bogus')).filter).toBe('pending');
  });

  it('shows one application: source, language, consent, earlier decisions and the history', async () => {
    const staff = await person('staff');
    const email = mail();
    await call('cbt-apply/apply', [{ email, consent: true, age14: true, consentVersion: config.CBT_CONFIG.consentVersion, entry: 'home', note: 'trains', creatorType: 'physical', utm: { source: 'kakao', medium: 'social', campaign: 'cbt', content: 'day1' } }], 'lefa_lang=ko'); await idle();
    const id = (await rowOf(email)).id;
    const detail = async () => (await load(`ops-cbt-application?id=${id}`, staff.cookie)).data;
    expect(await detail()).toMatchObject({ id, email, status: 'pending', creatorType: 'physical', note: 'trains', locale: 'ko', entry: 'home', source: 'kakao', medium: 'social', campaign: 'cbt', content: 'day1',
      consentVersion: config.CBT_CONFIG.consentVersion, consentedAt: expect.any(Date), ageConfirmed: true, receiptMailAt: expect.any(Date), decisionMailAt: null, earlier: [] });
    expect((await detail()).history.map((h: { kind: string }) => h.kind)).toEqual(['applied', 'receipt_mail']);
    await ops('reject', staff, id, 'Not this round');
    await new Promise((r) => setTimeout(r, 15));
    await apply(email, { note: 'again' });
    const d = await detail();
    expect(d).toMatchObject({ status: 'pending', note: 'again', decidedAt: null, decisionMailAt: null });
    expect(d.earlier).toMatchObject([{ decision: 'declined', by: 'Applicant', note: 'Not this round' }]); // 같은 메일의 이전 신청
    await ops('approve', staff, id);
    const done = await detail();
    expect(done.history.map((h: { kind: string }) => h.kind)).toEqual(['applied', 'receipt_mail', 'approved', 'decision_mail']);
    expect(done.history.find((h: { kind: string }) => h.kind === 'approved')).toMatchObject({ by: 'Applicant', note: null });
    expect(done.earlier).toHaveLength(1);
    for (const bad of ['nope', randomUUID()]) expect((await load(`ops-cbt-application?id=${bad}`, staff.cookie)).notFound, bad).toBe(true);
    // 철회된 줄은 상세에도 없다
    const w = mail(); await apply(w); await withdraw(tokenIn(mailsTo(w)[0]!));
    const [wid] = (await rows()).filter((r) => r.status === 'withdrawn');
    expect((await load(`ops-cbt-application?id=${wid!.id}`, staff.cookie)).notFound).toBe(true);
  });

  it('approves: makes an email invite, links it, mails in the applicant’s language once, and connects the later sign-up', async () => {
    const staff = await person('staff');
    const byLocale: Record<string, string> = {};
    for (const lang of ['en', 'ko', 'ja']) {
      const email = mail(); byLocale[lang] = email;
      await call('cbt-apply/apply', [{ email, consent: true, age14: true, consentVersion: config.CBT_CONFIG.consentVersion }], `lefa_lang=${lang}`); await idle();
    }
    mails = [];
    const email = byLocale.ko!;
    expect(await access.signupBlock(email)).toBe('invite_only');
    const { id } = await rowOf(email);
    const [x, y] = await Promise.all([ops('approve', staff, id), ops('approve', staff, id)]);
    expect([x.data, y.data].filter((d) => d.ok)).toEqual([{ ok: true }]);
    expect([x.data, y.data].filter((d) => d.error)).toEqual([{ error: 'not_pending' }]);
    const [app1] = await db.select().from(t.cbtApplications).where(o.eq(t.cbtApplications.id, id));
    const [invite] = await invites();
    expect(await invites()).toHaveLength(1);
    expect(invite).toMatchObject({ emailKey: email, status: 'active', grantedBy: staff.id, userId: null });
    expect(app1).toMatchObject({ status: 'approved', decidedBy: staff.id, accessId: invite!.id });
    expect(app1!.decisionMailAt).toBeInstanceOf(Date);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: email, subject: expect.stringContaining('클로즈 베타') });
    expect(mails[0]!.text).toContain('http://beta.localhost:3000/signup');
    // 이메일 초대가 있으니 가입이 열리고, 메일을 확인한 계정에 권한이 이어진다
    expect(await access.signupBlock(email)).toBeNull();
    const [u] = await db.insert(t.users).values({ email, passwordHash: 'x', emailVerifiedAt: new Date() }).returning(); people.push(u!.id);
    expect(await access.hasAccess(u!.id)).toBe(true);
    expect(await invites()).toMatchObject([{ userId: u!.id, emailKey: email }]);
    // 다른 언어
    for (const [lang, word] of [['en', 'closed beta'], ['ja', 'クローズドベータ']] as const) {
      mails = [];
      expect((await ops('approve', staff, (await rowOf(byLocale[lang]!)).id)).data).toEqual({ ok: true });
      expect(mails).toMatchObject([{ to: byLocale[lang], subject: expect.stringContaining(word) }]);
    }
    // 감사 로그에는 메일이 없다
    const audit = await db.select().from(t.auditLog).where(o.like(t.auditLog.action, 'cbt_%'));
    expect(audit.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(audit)).not.toContain('@t.local');
    expect(audit.find((l) => l.action === 'cbt_application.approve')).toMatchObject({ actorId: staff.id, targetKind: 'cbt_application' });
  });

  it('approves an address that got access meanwhile without a second invite or mail', async () => {
    const staff = await person('staff');
    const email = mail(); await apply(email);
    await access.grantAccess(staff.id, { email });
    mails = [];
    expect((await ops('approve', staff, (await rowOf(email)).id)).data).toEqual({ ok: true });
    expect(await invites()).toHaveLength(1);
    expect(await rowOf(email)).toMatchObject({ status: 'approved', accessId: (await invites())[0]!.id, decisionMailAt: null });
    expect(mails).toEqual([]);
  });

  it('keeps the status, link and withdraw paths working while the switch is off, for what was received before', async () => {
    const email = mail(); await apply(email);
    const first = tokenIn(mailsTo(email)[0]!);
    vi.stubEnv('CBT_APPLY_ENABLED', '');
    expect(await status(first)).toMatchObject({ valid: true, status: 'pending', canWithdraw: true, contact: 'help@t.local', linkDays: 30 });
    mails = [];
    expect((await call('cbt-apply/requestStatusLink', [{ email }])).data).toEqual({ code: 'accepted' }); await idle();
    expect(mailsTo(email)).toHaveLength(1);
    expect((await call('cbt-apply/apply', [{ email: mail(), consent: true, age14: true, consentVersion: config.CBT_CONFIG.consentVersion }])).status).toBe(404); // 새 신청만 닫힌다
    expect(await withdraw(first)).toEqual({ code: 'withdrawn' });
    expect(await rows()).toMatchObject([{ status: 'withdrawn', email: null, note: null }]);
  });

  it('rolls the invite back when the approval cannot be saved', async () => {
    const staff = await person('staff');
    const email = mail(); await apply(email);
    const { id } = await rowOf(email);
    mails = [];
    await db.execute(o.sql`create or replace function cbt_apply_test_fail() returns trigger language plpgsql as $$ begin raise exception 'forced'; end $$`);
    await db.execute(o.sql`create trigger cbt_apply_test_fail before update on cbt_applications for each row when (new.status = 'approved') execute function cbt_apply_test_fail()`);
    try {
      expect((await ops('approve', staff, id)).status).toBe(500);
    } finally {
      await db.execute(o.sql`drop trigger cbt_apply_test_fail on cbt_applications`);
      await db.execute(o.sql`drop function cbt_apply_test_fail()`);
    }
    expect(await invites()).toEqual([]); // 초대만 남지 않는다
    expect(await db.select().from(t.auditLog).where(o.eq(t.auditLog.action, 'cbt_access.grant'))).toEqual([]);
    expect(await rowOf(email)).toMatchObject({ status: 'pending', accessId: null });
    expect(mails).toEqual([]);
    expect((await ops('approve', staff, id)).data).toEqual({ ok: true }); // 고친 뒤에는 된다
    expect(await invites()).toHaveLength(1);
  });

  it('sends no decline mail and makes no link when the applicant withdrew just after the decision', async () => {
    const staff = await person('staff');
    const email = mail(); await apply(email);
    const { id } = await rowOf(email); const token = tokenIn(mailsTo(email)[0]!);
    mails = [];
    const real = db.transaction.bind(db) as (...a: unknown[]) => Promise<unknown>; let n = 0;
    // 두 번째 트랜잭션(= 메일 직전 확인) 앞에서 신청자가 철회한다
    const spy = vi.spyOn(db, 'transaction').mockImplementation((async (fn: unknown, cfg: unknown) => { if (++n === 2) await lib.withdraw({ token }); return real(fn, cfg); }) as never);
    const r = await ops('reject', staff, id, 'spam'); spy.mockRestore();
    expect(r.data).toEqual({ ok: true });
    expect(mails).toEqual([]);
    expect(await tokens()).toEqual([]);
    expect(await rows()).toMatchObject([{ status: 'withdrawn', email: null, emailHash: null, note: null }]);
  });

  it('sends no approval mail when the application expired just after the approval', async () => {
    const staff = await person('staff');
    const email = mail(); await apply(email);
    const { id } = await rowOf(email);
    mails = [];
    const real = db.transaction.bind(db) as (...a: unknown[]) => Promise<unknown>; let n = 0;
    const spy = vi.spyOn(db, 'transaction').mockImplementation((async (fn: unknown, cfg: unknown) => {
      if (++n === 2) { await db.update(t.cbtApplications).set({ expiresAt: new Date(Date.now() - 1000) }); await (await import('../src/lib/cbt-apply-expiry')).expireApplications(); }
      return real(fn, cfg);
    }) as never);
    await ops('approve', staff, id); spy.mockRestore();
    expect(mails).toEqual([]);
    expect(await rows()).toMatchObject([{ status: 'expired', email: null, decisionMailAt: null }]);
  });

  it('does not count or list an expired pending application that the sweep has not wiped yet', async () => {
    const staff = await person('staff');
    const live = mail(), old = mail(); await apply(live); await apply(old);
    await db.update(t.cbtApplications).set({ expiresAt: new Date(Date.now() - 1000) }).where(o.eq(t.cbtApplications.email, old));
    const data = (await load('ops-cbt-applications?s=all', staff.cookie)).data;
    expect(data.counts.pending).toBe(1);
    expect(data.rows.map((r: { email: string }) => r.email)).toEqual([live]);
    expect((await load('ops-cbt-applications', staff.cookie)).data.rows.map((r: { email: string }) => r.email)).toEqual([live]);
  });

  it('keeps settling mail campaigns when the application expiry throws', async () => {
    const [s] = await db.insert(t.waitlistSignups).values({ email: `keep-${stamp}@t.local`, emailHash: `h-${stamp}`, consentVersion: 'v', entry: 'direct', expiresAt: new Date(Date.now() + 86_400_000) }).returning();
    await db.insert(t.waitlistTokens).values({ id: `tok-${stamp}`, signupId: s!.id, purpose: 'manage', expiresAt: new Date(Date.now() - 1000) });
    await apply(mail());
    await db.update(t.cbtApplications).set({ expiresAt: new Date(Date.now() - 1000) });
    await db.execute(o.sql`create or replace function cbt_apply_test_fail() returns trigger language plpgsql as $$ begin raise exception 'forced'; end $$`);
    await db.execute(o.sql`create trigger cbt_apply_test_fail before update on cbt_applications for each row execute function cbt_apply_test_fail()`);
    try {
      await expect(waitlist.sweepWaitlist()).resolves.toBeUndefined();
    } finally {
      await db.execute(o.sql`drop trigger cbt_apply_test_fail on cbt_applications`);
      await db.execute(o.sql`drop function cbt_apply_test_fail()`);
      await db.delete(t.waitlistSignups).where(o.eq(t.waitlistSignups.id, s!.id));
    }
    expect(logs.some((l) => l.includes('expire applications failed'))).toBe(true);
    expect((await db.select().from(t.waitlistTokens).where(o.eq(t.waitlistTokens.id, `tok-${stamp}`)))).toEqual([]); // 뒤의 정리가 건너뛰어지지 않았다
    logs = logs.filter((l) => !l.includes('expire applications failed'));
  });

  it('removes the application with the account even when the stored address has different case or spaces', async () => {
    const me = await person('user', `keep-${stamp}-Case@t.local`, true);
    await db.update(t.users).set({ email: `  ${me.email.toUpperCase()}\t` }).where(o.eq(t.users.id, me.id));
    await apply(me.email);
    expect(await rows()).toHaveLength(1);
    expect(await (await import('../src/lib/account-delete')).deleteAccount(me.id)).toMatchObject({ ok: true });
    expect(await rows()).toEqual([]);
  });

  it('declines with a required log note that the applicant never sees, and mails them a decline with a status link', async () => {
    const staff = await person('staff');
    const email = mail(); await call('cbt-apply/apply', [{ email, consent: true, age14: true, consentVersion: config.CBT_CONFIG.consentVersion }], 'lefa_lang=ja'); await idle();
    const { id } = await rowOf(email);
    mails = [];
    expect((await ops('reject', staff, id, '')).data).toEqual({ error: 'bad_input' });
    expect((await ops('reject', staff, id, '   ')).data).toEqual({ error: 'bad_input' });
    expect((await ops('reject', staff, id, 'x'.repeat(501))).data).toEqual({ error: 'bad_input' });
    expect((await ops('reject', staff, id, undefined)).data).toEqual({ error: 'bad_input' });
    expect((await ops('reject', staff, 'nope', 'note')).data).toEqual({ error: 'not_found' });
    expect((await ops('approve', staff, randomUUID())).data).toEqual({ error: 'not_found' });
    expect(await rowOf(email)).toMatchObject({ status: 'pending' });
    expect(mails).toEqual([]);
    expect((await ops('reject', staff, id, '  Secret reason: spam list  ')).data).toEqual({ ok: true });
    expect((await ops('reject', staff, id, 'again')).data).toEqual({ error: 'not_pending' });
    expect((await ops('approve', staff, id)).data).toEqual({ error: 'not_pending' });
    expect(await rowOf(email)).toMatchObject({ status: 'rejected', decidedBy: staff.id, decisionMailAt: expect.any(Date) });
    expect(await invites()).toEqual([]);
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({ to: email, subject: expect.stringContaining('クローズドベータ') });
    expect(mails[0]!.text).not.toContain('Secret reason');
    expect(mails[0]!.text).toContain(`${config.CBT_CONFIG.applyRetentionDays}日間`);
    expect(await status(tokenIn(mails[0]!))).toMatchObject({ valid: true, status: 'rejected', canWithdraw: true });
    const audit = await db.select().from(t.auditLog).where(o.eq(t.auditLog.action, 'cbt_application.reject'));
    expect(audit).toMatchObject([{ actorId: staff.id, data: { note: 'Secret reason: spam list' } }]);
    expect(JSON.stringify(audit)).not.toContain('@');
    // 거절된 뒤에도 링크로 철회해 지울 수 있다
    expect(await withdraw(tokenIn(mails[0]!))).toEqual({ code: 'withdrawn' });
    expect(await rows()).toMatchObject([{ status: 'withdrawn', email: null }]);
  });

  it('is open to everyone in its own places even in CBT', async () => {
    const res = await app.request('http://lefa.local/api/rpc/cbt-apply/apply', { method: 'POST', body: wire.encode([{ email: mail(), consent: true, age14: true, consentVersion: config.CBT_CONFIG.consentVersion }]), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json', 'user-agent': UA } });
    expect(res.status).toBe(200); // 로그인하지 않아도 (게이트의 공개 모듈)
    await idle();
    const site = await import('../src/lib/site-move');
    const at = { phase: 'CBT' as const, appUrl: 'http://localhost:3000', betaUrl: 'http://beta.localhost:3000' };
    for (const path of ['/apply', '/apply/status', '/apply/status/'])
      expect(site.screenMove({ ...at, site: 'main', access: 'anon', path, search: '?token=x' }), path).toBeNull();
    // 메일에 실제로 들어가는 상태 링크가 도메인을 나눈 CBT의 main(메일 링크의 주소)에서 옮겨지지 않고 그대로 열린다
    const email = mail(); await apply(email);
    const link = new URL(/https?:\/\/\S+\/apply\/status\?token=[\w-]+/.exec(mailsTo(email)[0]!.text)![0]);
    expect(link.origin).toBe(at.appUrl);
    expect(site.screenMove({ ...at, site: 'main', access: 'anon', path: link.pathname, search: link.search })).toBeNull();
    expect(await status(link.searchParams.get('token')!)).toMatchObject({ valid: true, status: 'pending' });
    // 승인 메일의 가입 링크는 작업 화면이라 beta로 간다 (status와 달리)
    expect(site.screenMove({ ...at, site: 'main', access: 'anon', path: '/signup' })).toBe('http://beta.localhost:3000/signup');
    expect((await load('cbt-apply-status?token=nope')).data).toMatchObject({ valid: false }); // 로그인 없이, CBT 게이트 아래에서도
  });

  it('removes the application with the account and puts it in the downloaded data', async () => {
    const staff = await person('staff');
    const me = await person('user', `keep-${stamp}-me@t.local`, true); const other = mail();
    await apply(me.email, { note: 'my own note', creatorType: 'digital' }); await apply(other, { note: `someone else ${stamp}` });
    await ops('approve', staff, (await rowOf(me.email)).id);
    const ex = await import('../src/lib/data-export');
    const made = await ex.requestExport(me.id);
    await ex.buildExport(made.id);
    const raw = strFromU8(unzipSync(await storage.read(`exports/${me.id}/${made.id}.zip`))['lefa-data.json']!);
    const data = JSON.parse(raw);
    expect(data.cbtApplications).toEqual([expect.objectContaining({ status: 'approved', creator_type: 'digital', note: 'my own note', locale: 'en' })]);
    expect(raw).not.toContain(`someone else ${stamp}`);
    expect(raw).not.toContain(staff.id); // 처리한 운영자는 뺀다
    for (const k of ['decided_by', 'reject_reason', 'email', 'email_hash', 'access_id']) expect(Object.keys(data.cbtApplications[0])).not.toContain(k);
    const del = await import('../src/lib/account-delete');
    expect(await del.deleteAccount(me.id)).toMatchObject({ ok: true });
    expect(await rows()).toMatchObject([{ email: other }]);
    expect(await invites()).toEqual([]);
  });

  it('wipes the mail, note and links when the period ends, and everything after the beta has been over a while', async () => {
    const email = mail(); await apply(email, { note: 'n', creatorType: 'viewer', utm: { source: 'blog' } });
    expect(await tokens()).toHaveLength(1);
    await db.update(t.cbtApplications).set({ expiresAt: new Date(Date.now() - 1000) });
    await waitlist.sweepWaitlist();
    expect(await rows()).toMatchObject([{ status: 'expired', email: null, emailHash: null, note: null, creatorType: 'viewer', source: 'blog' }]);
    expect(await tokens()).toEqual([]);
    // 기한이 지난 링크는 줄이 살아 있어도 치운다
    await apply(mail());
    await db.update(t.cbtApplicationTokens).set({ expiresAt: new Date(Date.now() - 1000) });
    await waitlist.sweepWaitlist();
    expect(await tokens()).toEqual([]);
    // CBT가 끝나고 기간이 지나면 기록 자체를 지운다
    const sweep = (await import('../src/lib/retention')).sweepRetention;
    await sweep();
    expect(await rows()).toHaveLength(2); // CBT 중에는 그대로
    const ago = (d: number) => new Date(Date.now() - d * 86_400_000);
    await db.delete(t.servicePhaseLog);
    await db.insert(t.servicePhaseLog).values([{ fromPhase: null, toPhase: 'CBT', observedAt: ago(200) }, { fromPhase: 'CBT', toPhase: 'OBT', observedAt: ago(89) }]);
    await sweep();
    expect(await rows()).toHaveLength(2);
    await db.update(t.servicePhaseLog).set({ observedAt: ago(91) }).where(o.eq(t.servicePhaseLog.toPhase, 'OBT'));
    await sweep();
    expect(await rows()).toEqual([]);
  });
});

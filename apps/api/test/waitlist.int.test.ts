// OBT 대기 신청 · 개방 알림 (계약 T07 · T08 · T09 · T11의 발송, lefa_test DB). 메일은 보내지 않는다 (전송을 가로챈다)
import { createHash, randomBytes } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const background: Promise<unknown>[] = [];
vi.mock('../src/request', async (original) => {
  const m = await original<typeof import('../src/request')>();
  return { ...m, runInBackground: (p: Promise<unknown>) => { background.push(p.catch(() => {})); m.runInBackground(p); } };
});

const url = process.env.DATABASE_URL_TEST;
type Mail = { to: string; subject: string; text: string };

describe.skipIf(!url)('waitlist and the Open Beta mail', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let phase: typeof import('../src/lib/service-phase'); let outbox: typeof import('../src/lib/outbox'); let limits: typeof import('../src/lib/limits');
  let campaign: typeof import('../src/lib/campaign'); let waitlist: typeof import('../src/lib/waitlist'); let config: typeof import('../src/lib/cbt-config');
  let wire: typeof import('../src/wire');
  let original: Record<string, unknown>;
  const stamp = Date.now(); let seq = 0;
  const people: string[] = [];
  let mails: Mail[] = []; let logs: string[] = [];
  let failWith: ((m: Mail) => Error | null) | null = null;
  const UA = 'Mozilla/5.0 (iPhone) Safari/604.1';

  const mail = () => `wait-${stamp}-${++seq}@t.local`;
  const idle = async () => { while (background.length) await Promise.all(background.splice(0)); };
  const deploy = async (value: string) => { vi.stubEnv('SERVICE_PHASE', value); return phase.syncPhase(); };
  const call = async (path: string, args: unknown[], cookie?: string) => {
    const res = await app.request(`http://lefa.local/api/rpc/${path}`, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json', 'user-agent': UA, ...(cookie ? { cookie } : {}) } });
    const body = wire.decode(await res.text()) as { data?: unknown; notFound?: true; error?: string };
    return { status: res.status, ...body };
  };
  const join = async (email: string, extra: Record<string, unknown> = {}, lang?: string) => {
    const r = await call('waitlist/join', [{ email, consent: true, consentVersion: config.CBT_CONFIG.consentVersion, entry: 'home', ...extra }], lang && `lefa_lang=${lang}`);
    await idle();
    return r.data as { code: string; serviceUrl?: string };
  };
  const rpc = async (path: string, arg: unknown) => { const r = await call(path, [arg]); await idle(); return r.data as { code: string }; };
  const load = async (path: string, cookie?: string) => wire.decode(await (await app.request(`http://lefa.local/api/load/${path}`, { headers: cookie ? { cookie } : {} })).text()) as { data?: any; notFound?: true };
  const tokenIn = (m: Mail, path: 'cancel' | 'confirm' = 'cancel') => new RegExp(`/waitlist/${path}\\?token=([\\w-]+)`).exec(m.text)![1]!;
  const rows = () => db.select().from(t.waitlistSignups).orderBy(t.waitlistSignups.createdAt);
  const row = async (email: string) => (await db.select().from(t.waitlistSignups).where(o.eq(t.waitlistSignups.email, email)))[0]!;
  const events = (kind: string) => db.select().from(t.analyticsEvents).where(o.eq(t.analyticsEvents.kind, kind as 'waitlist_created'));
  const deliveries = async () => (await db.execute(o.sql`select d.id, d.status, d.attempts, d.error_code as code, d.provider_message_id as message, s.email from mail_deliveries d join waitlist_signups s on s.id = d.signup_id`)) as unknown as { id: string; status: string; attempts: number; code: string | null; message: string | null; email: string }[];
  const statusOf = async (email: string) => (await deliveries()).find((d) => d.email === email)?.status;
  const campaignRow = async () => (await db.select().from(t.mailCampaigns))[0]!;
  const sentTo = (email: string) => mails.filter((m) => m.to === email).length;
  const person = async (role: 'user' | 'staff' = 'user') => {
    const n = ++seq;
    const [u] = await db.insert(t.users).values({ email: `wl-user-${stamp}-${n}@t.local`, passwordHash: 'x', role }).returning();
    people.push(u!.id);
    await db.insert(t.profiles).values({ userId: u!.id, displayName: 'Waitlist', handle: `wl${n}_${stamp}`.slice(0, 30) });
    const token = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(token).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    return { id: u!.id, cookie: `lefa_session=${token}` };
  };
  /** OBT로 배포하고 운영자가 확인했다 */
  const open = async (staff: { cookie: string }) => {
    await deploy('OBT');
    const { data } = await load('ops-waitlist', staff.cookie);
    expect((await call('ops-waitlist/confirmPhase', [{ id: data.latest.id, result: 'ok' }], staff.cookie)).data).toBe('ok');
  };
  const ops = async (fn: string, staff: { cookie: string }, ...args: unknown[]) => (await call(`ops-waitlist/${fn}`, args, staff.cookie)).data;
  const run = async () => campaign.runCampaign((await campaignRow()).id);

  const reset = async () => {
    await idle();
    await db.delete(t.mailCampaigns);
    await db.delete(t.waitlistSignups);
    await db.delete(t.servicePhaseLog);
    await db.delete(t.jobs).where(o.eq(t.jobs.kind, 'send_campaign'));
    await db.delete(t.analyticsEvents).where(o.sql`${t.analyticsEvents.kind} like 'waitlist%' or ${t.analyticsEvents.kind} in ('public_work_view', 'landing_view')`);
    await db.execute(o.sql`update projects set public_hold = false where public_hold`);
    await db.execute(o.sql`update profiles set public_hold = false where public_hold`);
    await limits.resetLimits('waitlist-'); await limits.resetLimits('events:');
    phase.resetPhaseSync();
  };

  beforeAll(async () => {
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    phase = await import('../src/lib/service-phase'); outbox = await import('../src/lib/outbox'); limits = await import('../src/lib/limits');
    campaign = await import('../src/lib/campaign'); waitlist = await import('../src/lib/waitlist'); config = await import('../src/lib/cbt-config'); wire = await import('../src/wire');
    original = { ...config.CBT_CONFIG };
    Object.assign(config.CBT_CONFIG, { retentionDays: 30, contact: 'help@t.local', sendIntervalMs: 0, sendGapMs: 0 });
  });
  beforeEach(async () => {
    vi.stubEnv('APP_URL', 'http://localhost:3000'); vi.stubEnv('BETA_URL', 'http://beta.localhost:3000');
    await reset(); await deploy('CBT');
    mails = []; logs = []; failWith = null;
    for (const k of ['log', 'error', 'warn'] as const) vi.spyOn(console, k).mockImplementation((...a: unknown[]) => { logs.push(a.map(String).join(' ')); });
    outbox.setMailTransport({ sendMail: async (m) => { const e = failWith?.(m as Mail); if (e) throw e; mails.push(m as Mail); return { id: `msg-${mails.length}` }; } });
  });
  afterEach(async () => {
    await idle();
    // 어떤 시험에서도 서버 로그에 신청자의 메일 주소가 남지 않는다
    expect(logs.filter((l) => l.includes(`wait-${stamp}`))).toEqual([]);
    vi.unstubAllEnvs(); vi.restoreAllMocks(); outbox.setMailTransport(null);
  });
  afterAll(async () => {
    await reset();
    Object.assign(config.CBT_CONFIG, original);
    if (people.length) await db.delete(t.users).where(o.inArray(t.users.id, people));
  });

  it('T07: two sign-ups at once make one row, one event and the same answer', async () => {
    const email = mail();
    const body = { email: ` ${email.toUpperCase()} `, consent: true, consentVersion: config.CBT_CONFIG.consentVersion, entry: 'work', creatorType: 'digital', utm: { source: 'Instagram', medium: 'social', campaign: 'cbt', content: 'day02' } };
    const [a, b] = await Promise.all([call('waitlist/join', [body]), call('waitlist/join', [body])]);
    await idle();
    expect(a).toEqual(b);
    expect(a.data).toEqual({ code: 'accepted' });
    expect(await rows()).toMatchObject([{ email, emailHash: createHash('sha256').update(email).digest('hex'), status: 'active', creatorType: 'digital', entry: 'work', source: 'instagram', content: 'day02' }]);
    expect(await events('waitlist_created')).toMatchObject([{ detail: 'work', source: 'instagram', campaign: 'cbt', content: 'day02', targetId: null, ownerId: null }]);
    // 다시 신청해도 같은 답이고 최초 유형 · 유입을 덮지 않는다
    expect(await join(email, { creatorType: 'physical', entry: 'home', utm: { source: 'other' } })).toEqual({ code: 'accepted' });
    expect(await rows()).toMatchObject([{ creatorType: 'digital', entry: 'work', source: 'instagram' }]);
    expect((await events('waitlist_created')).length).toBe(1);
    expect(mails).toEqual([]);
    expect(JSON.stringify(await events('waitlist_created'))).not.toContain('@');
  });

  it('refuses bad input, limits an address, and closes without settings', async () => {
    expect(await join('nope')).toEqual({ code: 'invalid_email' });
    expect(await join(`${mail()},other@t.local`)).toEqual({ code: 'invalid_email' });
    expect(await join(mail(), { consent: false })).toEqual({ code: 'consent_required' });
    expect(await join(mail(), { consentVersion: 'old' })).toEqual({ code: 'consent_required' });
    for (let i = 0; i < config.CBT_CONFIG.perIp[0]; i++) expect((await join(mail())).code).toBe('accepted');
    expect(await join(mail())).toEqual({ code: 'rate_limited' });
    expect((await rpc('waitlist/requestManageLink', { email: mail() })).code).toBe('rate_limited');
    config.CBT_CONFIG.retentionDays = null;
    expect(await join(mail())).toEqual({ code: 'closed', serviceUrl: 'http://localhost:3000' });
    expect((await load('waitlist')).data).toMatchObject({ open: false, phase: 'CBT' });
    config.CBT_CONFIG.retentionDays = 30;
    expect((await load('waitlist')).data).toMatchObject({ open: true, serviceUrl: 'http://localhost:3000', retentionDays: 30, contact: 'help@t.local' });
    expect((await rows()).length).toBe(config.CBT_CONFIG.perIp[0]);
  });

  it('T09: a form sent after the service opened makes no row', async () => {
    await deploy('OBT');
    expect(await join(mail())).toEqual({ code: 'closed', serviceUrl: 'http://localhost:3000' });
    expect(await rows()).toEqual([]);
    expect(await events('waitlist_created')).toEqual([]);
  });

  it('sends a one-time link only to an active sign-up, with the same answer either way', async () => {
    const email = mail(), unknown = mail();
    await join(email);
    expect(await rpc('waitlist/requestManageLink', { email: unknown })).toEqual({ code: 'accepted' });
    expect(await rpc('waitlist/requestManageLink', { email })).toEqual({ code: 'accepted' });
    expect(mails.map((m) => m.to)).toEqual([email]);
    const token = tokenIn(mails[0]!);
    expect((await db.select().from(t.waitlistTokens)).map((r) => r.id)).toEqual([createHash('sha256').update(token).digest('hex')]);
    // 링크를 열기만 하면 토큰이 남는다
    expect((await load(`waitlist-cancel?token=${token}`)).data).toMatchObject({ valid: true, signup: { email: `${email.slice(0, 2)}•••${email.slice(email.indexOf('@'))}` } });
    expect((await load(`waitlist-cancel?token=${token}`)).data).toMatchObject({ valid: true });
    expect((await load(`waitlist-confirm?token=${token}`)).data).toEqual({ valid: false }); // 다른 용도로는 못 쓴다
    expect(await rpc('waitlist/confirm', { token })).toEqual({ code: 'expired' });
    const both = await Promise.all([rpc('waitlist/cancel', { token }), rpc('waitlist/cancel', { token })]);
    expect(both.map((r) => r.code).sort()).toEqual(['cancelled', 'expired']);
    expect((await load(`waitlist-cancel?token=${token}`)).data).toEqual({ valid: false });
    expect(await row(email)).toMatchObject({ status: 'cancelled' });
    expect((await events('waitlist_cancelled')).length).toBe(1);
    // 철회한 뒤에는 관리 링크를 보내지 않는다
    await rpc('waitlist/requestManageLink', { email });
    expect(mails.length).toBe(1);
  });

  it('stops mailing one address after the limit but answers the same', async () => {
    const email = mail(); await join(email);
    for (let i = 0; i < config.CBT_CONFIG.perEmail[0] + 1; i++) expect(await rpc('waitlist/requestManageLink', { email })).toEqual({ code: 'accepted' });
    expect(mails.length).toBe(config.CBT_CONFIG.perEmail[0]);
  });

  it('brings a cancelled sign-up back only after the address confirms', async () => {
    const email = mail(); await join(email, { creatorType: 'viewer' });
    await rpc('waitlist/requestManageLink', { email });
    await rpc('waitlist/cancel', { token: tokenIn(mails[0]!) });
    expect(await join(email, { creatorType: 'both' }, 'ko')).toEqual({ code: 'accepted' });
    expect(await row(email)).toMatchObject({ status: 'cancelled', creatorType: 'viewer', locale: 'en' });
    expect(mails[1]!.subject).toContain('다시 신청할까요');
    await join(email);
    const first = tokenIn(mails[1]!, 'confirm'), second = tokenIn(mails[2]!, 'confirm');
    expect((await load(`waitlist-confirm?token=${first}`)).data).toEqual({ valid: true });
    await deploy('OBT');
    expect((await rpc('waitlist/confirm', { token: first })).code).toBe('closed'); // 토큰은 남는다
    await deploy('CBT');
    expect(await rpc('waitlist/confirm', { token: first })).toEqual({ code: 'accepted' });
    expect(await rpc('waitlist/confirm', { token: first })).toEqual({ code: 'expired' });
    expect(await row(email)).toMatchObject({ status: 'active', creatorType: 'both', cancelledAt: null, locale: 'ko' });
    expect(await rpc('waitlist/confirm', { token: second })).toEqual({ code: 'expired' });
    expect((await rows()).length).toBe(1);
  });

  it('erases the address when the keeping time is over', async () => {
    const email = mail(); await join(email, { creatorType: 'physical' });
    await rpc('waitlist/requestManageLink', { email });
    await db.update(t.waitlistSignups).set({ expiresAt: new Date(Date.now() - 1000) });
    await waitlist.sweepWaitlist();
    expect(await rows()).toMatchObject([{ email: null, emailHash: null, status: 'expired', creatorType: 'physical' }]);
    expect(await db.select().from(t.waitlistTokens)).toEqual([]);
    await join(email);
    expect((await rows()).map((r) => r.status)).toEqual(['expired', 'active']);
  });

  it('keeps addresses out of the log when the database or the mail provider fails', async () => {
    const email = mail();
    const version = config.CBT_CONFIG.consentVersion;
    (config.CBT_CONFIG as { consentVersion: unknown }).consentVersion = null; // insert가 깨진다 — 오류 메시지에는 질의 값이 들어 있다
    expect(await join(email)).toEqual({ code: 'accepted' });
    config.CBT_CONFIG.consentVersion = version;
    expect(logs.some((l) => l.startsWith('[waitlist] join failed: 23502'))).toBe(true);
    await join(email);
    failWith = (m) => Object.assign(new Error(`Mail API answered 422: ${m.to} is not allowed`), { status: 422 });
    await rpc('waitlist/requestManageLink', { email });
    expect(logs.some((l) => l.includes('http_422'))).toBe(true);
  });

  it('only staff can see or send, and the screen has no addresses', async () => {
    const staff = await person('staff'), user = await person();
    const email = mail(); await join(email);
    for (const fn of ['confirmPhase', 'startCampaign', 'pauseCampaign', 'resumeCampaign', 'retryFailed', 'resolveUnknown']) {
      expect((await call(`ops-waitlist/${fn}`, [], user.cookie)).data, fn).toBeUndefined();
    }
    expect((await load('ops-waitlist', user.cookie)).data).toBeUndefined();
    await db.insert(t.analyticsEvents).values([{ kind: 'landing_view', day: '2026-12-30', visitor: 'seen-only', source: 'instagram' }]);
    const { data } = await load('ops-waitlist', staff.cookie);
    expect(data.signups.byStatus).toEqual([{ key: 'active', n: 1 }]);
    expect(data.channels).toEqual(expect.arrayContaining([expect.objectContaining({ source: 'instagram', sessions: 1, signups: 0 })]));
    expect(JSON.stringify(data)).not.toContain('@');
  });

  it('does not count testers or staff, and takes waitlist_open with its place', async () => {
    const staff = await person('staff'), tester = await person();
    await db.insert(t.cbtAccess).values({ userId: tester.id });
    const post = (cookie?: string) => app.request('http://lefa.local/api/events', { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': UA, ...(cookie ? { cookie } : {}) }, body: JSON.stringify({ kind: 'waitlist_open', detail: 'creator', utm_content: 'Day 3' }) });
    for (const c of [staff.cookie, tester.cookie, undefined, undefined]) expect((await post(c)).status).toBe(204);
    expect(await events('waitlist_open')).toMatchObject([{ detail: 'creator', content: 'day-3' }]);
  });

  it('sends nothing until the OBT change is confirmed, then each active sign-up once', async () => {
    const staff = await person('staff');
    const a = mail(), b = mail(), gone = mail();
    await join(a, {}, 'ko');
    for (const e of [b, gone]) await join(e);
    await rpc('waitlist/requestManageLink', { email: gone });
    await rpc('waitlist/cancel', { token: tokenIn(mails[0]!) });
    mails = [];
    expect(await ops('startCampaign', staff)).toBe('not_open');
    await deploy('OBT');
    expect(await ops('startCampaign', staff)).toBe('unconfirmed');
    await waitlist.sweepWaitlist();
    expect(mails).toEqual([]); // 단계만 바꿔서는 아무것도 보내지 않는다
    await open(staff);
    expect(await ops('startCampaign', staff)).toBe('ok');
    expect((await db.select().from(t.jobs).where(o.eq(t.jobs.kind, 'send_campaign'))).map((j) => j.payload)).toEqual([{ campaignId: (await campaignRow()).id }]);
    await Promise.all([run(), run()]); // 작업 둘이 겹쳐도
    await run();
    expect([sentTo(a), sentTo(b), sentTo(gone)]).toEqual([1, 1, 0]);
    expect((await campaignRow()).status).toBe('done');
    expect((await deliveries()).map((d) => [d.status, d.attempts, !!d.message])).toEqual([['sent', 1, true], ['sent', 1, true]]);
    const m = mails.find((x) => x.to === a)!;
    expect(m.text).toContain('오픈 베타가 열렸어요'); expect(m.text).toContain('http://localhost:3000');
    // 신청한 화면의 언어 한 가지로만 간다
    expect(m.subject).toBe('[Lefa] 오픈 베타가 열렸어요'); expect(m.text).not.toContain('Open Beta is open');
    const en = mails.find((x) => x.to === b)!;
    expect(en.subject).toBe('The Lefa Open Beta is open'); expect(en.text).not.toContain('오픈 베타');
    // 개방 뒤에도 메일의 링크로 철회할 수 있다
    expect(await rpc('waitlist/cancel', { token: tokenIn(m) })).toEqual({ code: 'cancelled' });
    // done을 다시 시작해도 보낸 사람에게는 다시 가지 않는다
    expect(await ops('startCampaign', staff)).toBe('ok');
    await run();
    expect(mails.length).toBe(2);
  });

  it('T08: retries only refused mail, never unknown or cancelled, and never twice', async () => {
    const staff = await person('staff');
    const ok = mail(), refused = mail(), slow = mail(), leaver = mail(), crashed = mail();
    for (const [i, e] of [ok, refused, slow, leaver, crashed].entries()) { if (i === 4) await limits.resetLimits('waitlist-'); await join(e); }
    await open(staff);
    await ops('startCampaign', staff);
    // 다른 워커가 보내는 도중에 죽었다
    const d = (await deliveries()).find((x) => x.email === crashed)!;
    await db.update(t.mailDeliveries).set({ status: 'sending', attempts: 1, attemptedAt: new Date(Date.now() - 3_600_000) }).where(o.eq(t.mailDeliveries.id, d.id));
    // 줄을 선 뒤 보내기 전에 철회했다
    await db.update(t.waitlistSignups).set({ status: 'cancelled' }).where(o.eq(t.waitlistSignups.email, leaver));
    failWith = (m) => (m.to === refused ? Object.assign(new Error(`Mail API answered 422: ${m.to}`), { status: 422 })
      : m.to === slow ? Object.assign(new Error('timed out'), { name: 'TimeoutError' }) : null);
    await run();
    expect(await Promise.all([ok, refused, slow, leaver, crashed].map(statusOf))).toEqual(['sent', 'failed', 'unknown', 'skipped', 'unknown']);
    expect((await campaignRow()).status).toBe('done');

    failWith = null;
    expect(await ops('retryFailed', staff)).toBe('ok');
    await run(); await run();
    expect([ok, refused, slow, leaver, crashed].map(sentTo)).toEqual([1, 1, 0, 0, 0]);
    expect(await Promise.all([slow, crashed].map(statusOf))).toEqual(['unknown', 'unknown']);

    // 운영자가 제공자 기록을 보고 정한다
    const all = await deliveries();
    expect(await ops('resolveUnknown', staff, all.find((x) => x.email === crashed)!.id, 'sent')).toBe('ok');
    expect(await ops('resolveUnknown', staff, all.find((x) => x.email === slow)!.id, 'failed')).toBe('ok');
    expect(await ops('resolveUnknown', staff, all.find((x) => x.email === slow)!.id, 'sent')).toBe('NOT_FOUND');
    await ops('retryFailed', staff); await run();
    expect([ok, refused, slow, leaver, crashed].map(sentTo)).toEqual([1, 1, 1, 0, 0]);
  });

  it('T11: going back to CBT pauses the campaign, and only a new confirmation and resume continue it', async () => {
    const staff = await person('staff');
    const a = mail(), b = mail();
    for (const e of [a, b]) await join(e);
    await open(staff);
    await ops('startCampaign', staff);
    await deploy('CBT');
    await run();
    expect([mails.length, (await campaignRow()).status]).toEqual([0, 'paused']);
    await deploy('OBT');
    await run();
    expect(mails).toEqual([]);
    expect(await ops('resumeCampaign', staff)).toBe('unconfirmed'); // 예전 확인은 쓰지 않는다
    await open(staff);
    await run();
    expect(mails).toEqual([]); // 확인만으로는 이어 보내지 않는다
    expect(await ops('startCampaign', staff)).toBe('bad_state');
    expect(await ops('retryFailed', staff)).toBe('bad_state');
    expect(await ops('resumeCampaign', staff)).toBe('ok');
    await run();
    expect([sentTo(a), sentTo(b), (await campaignRow()).status]).toEqual([1, 1, 'done']);
  });

  it('leaves a gap between two mails', async () => {
    const staff = await person('staff');
    for (let i = 0; i < 3; i++) await join(mail());
    await open(staff);
    await ops('startCampaign', staff);
    const at: number[] = [];
    outbox.setMailTransport({ sendMail: async () => { at.push(Date.now()); } });
    config.CBT_CONFIG.sendGapMs = 120;
    try { await run(); } finally { config.CBT_CONFIG.sendGapMs = 0; }
    expect(at.length).toBe(3);
    for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeGreaterThanOrEqual(110);
  });

  it('does not start a campaign that has no way to send', async () => {
    const staff = await person('staff');
    await join(mail());
    await open(staff);
    outbox.setMailTransport(null);
    const not = async (env: Record<string, string>) => {
      for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
      expect([env, outbox.mailReady()]).toEqual([env, false]);
    };
    await not({ MAIL_PROVIDER: 'http', MAIL_HTTP_KEY: '', MAIL_FROM: 'Lefa <a@t.local>' });
    await not({ MAIL_PROVIDER: 'smtp', MAIL_USER: '', MAIL_PASSWORD: '' });
    await not({ MAIL_PROVIDER: 'smpt' });
    await not({ MAIL_PROVIDER: 'log', LEFA_ENV: 'production' }); // 로그에만 적고 sent로 남기지 않는다
    expect(await ops('startCampaign', staff)).toBe('no_mail');
    expect(await db.select().from(t.mailCampaigns)).toEqual([]);
    vi.stubEnv('MAIL_PROVIDER', 'http'); vi.stubEnv('MAIL_HTTP_KEY', 'k');
    expect(outbox.mailReady()).toBe(true);
    vi.stubEnv('MAIL_PROVIDER', 'log'); vi.stubEnv('LEFA_ENV', 'development');
    expect(await ops('startCampaign', staff)).toBe('ok');
  });

  it('pauses between two mails when asked, and the sweep pauses an idle campaign after a rollback', async () => {
    const staff = await person('staff');
    const a = mail(), b = mail();
    for (const e of [a, b]) await join(e);
    await open(staff);
    await ops('startCampaign', staff);
    let paused: Promise<unknown> | null = null;
    outbox.setMailTransport({ sendMail: async (m) => { mails.push(m as Mail); paused ??= campaign.pauseCampaign(null); await paused; } });
    await run();
    expect([mails.length, (await campaignRow()).status]).toEqual([1, 'paused']);
    expect((await deliveries()).map((d) => d.status).sort()).toEqual(['queued', 'sent']);
    await ops('resumeCampaign', staff);
    await deploy('CBT');
    await waitlist.sweepWaitlist();
    expect((await campaignRow()).status).toBe('paused');
  });
});

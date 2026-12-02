// 설명서 오류 신고 (10-07, lefa_test DB): 어느 버전의 어디인지가 남고 · 만든 사람이 상태를 바꾸고 · 신고한 사람이 본다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const pdf = (s: string) => new File([Buffer.from(`%PDF-1.4\n${s}\n%%EOF`)], 'instructions.pdf', { type: 'application/pdf' });
const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('instruction reports', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm'); let wire: typeof import('../src/wire');
  let pm: typeof import('../src/lib/published-media'); let limits: typeof import('../src/lib/limits');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  let owner: Who, anna: Who, ben: Who, staff: Who, project: string, v1: string, v2: string;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, as: Who | null, q: Record<string, string> = {}, p: Record<string, string> = {}) =>
    wire.decode<{ data?: any; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify(p), __path: path, ...q })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null, form?: FormData) => {
    if (form) form.set('__args', wire.encode(args));
    return wire.decode<{ data?: any; redirect?: string }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: form ?? wire.encode(args), headers: { 'x-lefa-rpc': '1', ...(form ? {} : { 'content-type': 'application/json' }) } })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const person = async (name: string, role: 'member' | 'staff' = 'member'): Promise<Who> => {
    const [u] = await db.insert(t.users).values({ email: `gr-${name}-${stamp}@t.local`, passwordHash: 'x', role }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: `GR ${name}`, handle: `gr-${name}-${stamp}` });
    const cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    return { id: u!.id, cookie };
  };
  const report = (as: Who | null, input: Record<string, unknown>) => rpc('guide', 'reportInstructions', [project, { version: 2, kind: 'wrong_part', ...input }], as);
  const notes = (userId: string, kind: string) => db.select().from(t.notifications).where(o.and(o.eq(t.notifications.userId, userId), o.eq(t.notifications.kind, kind as never)));

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-guide-reports-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire');
    pm = await import('../src/lib/published-media'); limits = await import('../src/lib/limits');
    owner = await person('owner'); anna = await person('anna'); ben = await person('ben'); staff = await person('staff', 'staff');
    const [pr] = await db.insert(t.projects).values({ ownerId: owner.id, title: `Report Crane ${stamp}`, slug: `gr-${stamp}`, kind: 'buildable', status: 'published', publishedAt: new Date(), permissions: { ...t.DEFAULT_PERMISSIONS, viewParts: 'followers' } }).returning();
    project = pr!.id;
    const mk = async (number: number) => (await db.insert(t.revisions).values({ projectId: project, number, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'a.ldr', status: 'ready', partCount: 10, capabilities: { view3d: false, partSelection: false, poses: false }, publishedAt: new Date() }).returning())[0]!.id;
    v1 = await mk(1); v2 = await mk(2);
    await db.update(t.projects).set({ currentRevisionId: v2 }).where(o.eq(t.projects.id, project));
    const f = new FormData(); f.append('__1:pdf', pdf('v2 pdf')); f.append('__1:revision', v2);
    await rpc('studio', 'uploadInstructions', [project, { __form: 1 }], owner, f);
    await pm.publishMedia(project);
    await limits.resetLimits('instr-report');
  });

  it('keeps where the problem is — the version plus the step or PDF page — and tells the creator', async () => {
    const r = await report(anna, { kind: 'wrong_color', step: 7, body: 'The roof is red in the picture, grey in the parts list' });
    expect(r.data).toMatchObject({ ok: true });
    const [row] = await db.select().from(t.instructionReports).where(o.eq(t.instructionReports.reporterId, anna.id));
    expect(row).toMatchObject({ projectId: project, revisionId: v2, kind: 'wrong_color', step: 7, pdfPage: null, status: 'open', body: 'The roof is red in the picture, grey in the parts list' });
    // PDF 쪽 번호는 그 버전의 PDF가 있을 때, 그때의 PDF와 함께
    expect((await report(anna, { kind: 'missing_step', pdfPage: 12 })).data).toMatchObject({ ok: true });
    const page = (await db.select().from(t.instructionReports).where(o.and(o.eq(t.instructionReports.reporterId, anna.id), o.eq(t.instructionReports.kind, 'missing_step'))))[0]!;
    expect(page.pdfPage).toBe(12); expect(page.pdfMediaId).not.toBeNull();
    expect((await report(anna, { version: 1, kind: 'unclear', pdfPage: 3 })).data.error).toMatch(/no PDF for this version/); // v1에는 PDF가 없다
    // 만든 사람에게 알림: 누가 · 어디가 · 무엇이
    const [n] = await notes(owner.id, 'instructions_report');
    expect(n).toMatchObject({ actorId: anna.id, targetKind: 'project', targetId: project, data: { guide: { reportKind: 'wrong_color', step: 7, revision: 2 } } });
    const list = (await load('notifications', '/notifications', owner)).data;
    const item = list.items.find((i: { kind: string; excerpt: string }) => i.kind === 'instructions_report' && /roof/.test(i.excerpt));
    expect(item).toMatchObject({ verb: 'reported a problem in the instructions of', subject: `Report Crane ${stamp}` });
    expect(item.excerpt).toBe('A wrong colour · v2 · step 7 · “The roof is red in the picture, grey in the parts list”');
    expect(item.href).toBe(`/studio/instruction-reports?r=${row!.id}`);
  });

  it('asks for something to act on, and refuses mistakes, duplicates and your own project', async () => {
    expect((await report(anna, { kind: 'wrong_part' })).data.error).toMatch(/Say where it is/);
    expect((await report(anna, { kind: 'other', step: 2 })).data.error).toMatch(/Tell the creator/);
    expect((await report(anna, { kind: 'nonsense', step: 2 })).data.error).toBe('Choose what’s wrong.');
    expect((await report(anna, { kind: 'wrong_part', step: 0 })).data.error).toMatch(/1 to 9999/);
    expect((await report(anna, { version: 9, kind: 'wrong_part', step: 2 })).data.error).toBe('That version isn’t available.');
    expect((await report(anna, { kind: 'wrong_color', step: 7 })).data.error).toMatch(/already reported/);
    expect((await report(owner, { kind: 'wrong_part', step: 2 })).data.error).toMatch(/your own project/);
    expect((await report(null, { kind: 'wrong_part', step: 2 })).data).toMatchObject({ needLogin: true });
  });

  it('is limited per person and per project, and a blocked person can’t report', async () => {
    await limits.resetLimits('instr-report');
    for (const step of [20, 21, 22]) expect((await report(ben, { kind: 'unclear', step })).data).toMatchObject({ ok: true });
    expect((await report(ben, { kind: 'unclear', step: 23 })).data.error).toMatch(/reporting a lot/); // 한 프로젝트에 하루 3건
    await db.insert(t.blocks).values({ blockerId: owner.id, blockedId: ben.id });
    expect((await report(ben, { kind: 'unclear', step: 24 })).data.error).toBe('This isn’t available.');
    await db.delete(t.blocks).where(o.eq(t.blocks.blockedId, ben.id));
    await limits.resetLimits('instr-report');
  });

  it('lets the creator move it open → acknowledged → fixed or declined, and the reporter sees each change', async () => {
    const [row] = await db.select().from(t.instructionReports).where(o.and(o.eq(t.instructionReports.reporterId, anna.id), o.eq(t.instructionReports.kind, 'wrong_color')));
    const set = (as: Who, status: string, note = '') => rpc('guide', 'setInstructionReportStatus', [row!.id, status, note], as);
    // 만든 사람만 · 닫힌 곳으로 곧바로 못 가는 길은 막는다
    expect((await set(anna, 'fixed')).data.error).toBe('This report is gone.');
    expect((await set(owner, 'wat')).data.error).toBe('Choose a status.');
    expect((await set(owner, 'acknowledged', 'Thanks, checking the parts list')).data).toMatchObject({ ok: true });
    const mine = (await load('project', `/projects/${project}`, anna, { tab: 'instructions' }, { id: project })).data.guide.reports;
    expect(mine.find((r: { id: string }) => r.id === row!.id)).toMatchObject({ status: 'acknowledged', creatorNote: 'Thanks, checking the parts list', step: 7, revision: 2 });
    expect((await notes(anna.id, 'instructions_report_update')).length).toBe(1);
    expect((await set(owner, 'open')).data.error).toMatch(/can’t go to/);
    expect((await set(owner, 'declined')).data).toMatchObject({ ok: true }); // 앞서 남긴 말이 있으니 거절해도 된다
    expect((await db.select().from(t.instructionReports).where(o.eq(t.instructionReports.id, row!.id)))[0]!.status).toBe('declined');
    expect((await set(owner, 'open')).data).toMatchObject({ ok: true }); // 닫힌 것은 다시 열 수 있다
    expect((await set(owner, 'fixed', 'Fixed in the next PDF')).data).toMatchObject({ ok: true });
    const updates = await notes(anna.id, 'instructions_report_update');
    expect(updates.map((u) => (u.data as { guide: { status: string } }).guide.status).sort()).toEqual(['acknowledged', 'declined', 'fixed', 'open'].sort());
    const shown = (await load('notifications', '/notifications', anna)).data.items.find((i: { verb: string }) => i.verb === 'fixed the problem you reported in');
    expect(shown).toMatchObject({ subject: `Report Crane ${stamp}`, href: `/projects/${project}?tab=instructions&v=2` });
    expect(shown.excerpt).toContain('Fixed in the next PDF');
  });

  it('refuses to decline without saying why', async () => {
    expect((await report(anna, { kind: 'unclear', step: 40 })).data).toMatchObject({ ok: true });
    const [row] = await db.select().from(t.instructionReports).where(o.and(o.eq(t.instructionReports.reporterId, anna.id), o.eq(t.instructionReports.step, 40)));
    expect((await rpc('guide', 'setInstructionReportStatus', [row!.id, 'declined', ''], owner)).data.error).toMatch(/Say why/);
    expect((await rpc('guide', 'setInstructionReportStatus', [row!.id, 'declined', 'That’s how the real set is built'], owner)).data).toMatchObject({ ok: true });
  });

  it('shows the creator their list with filters, and staff the whole list without being able to change it', async () => {
    const mine = (await load('studio-instruction-reports', '/studio/instruction-reports', owner)).data;
    expect(mine.counts).toMatchObject({ open: expect.any(Number), fixed: 1, declined: 1 });
    expect(mine.status).toBe('open');
    expect(mine.items.every((r: { status: string }) => r.status === 'open')).toBe(true);
    expect(mine.items[0]).toMatchObject({ projectId: project, reporter: { displayName: expect.stringContaining('GR') } });
    const fixed = (await load('studio-instruction-reports', '/studio/instruction-reports', owner, { status: 'fixed' })).data;
    expect(fixed.items.map((r: { step: number }) => r.step)).toEqual([7]);
    // 알림에서 온 주소(?r=)는 그 신고의 상태 탭으로
    expect((await load('studio-instruction-reports', '/studio/instruction-reports', owner, { r: fixed.items[0].id })).data).toMatchObject({ status: 'fixed', selected: { id: fixed.items[0].id } });
    // 남의 신고는 안 보인다
    expect((await load('studio-instruction-reports', '/studio/instruction-reports', anna)).data.items).toEqual([]);
    const ops = (await load('ops-reports', '/ops/reports', staff)).data.instructions;
    expect(ops.counts.all).toBeGreaterThanOrEqual(6);
    expect(ops.rows.find((r: { id: string }) => r.id === fixed.items[0].id)).toMatchObject({ projectTitle: `Report Crane ${stamp}`, status: 'fixed', revision: 2, step: 7, owner: { displayName: 'GR owner' } });
    expect((await load('ops-reports', '/ops/reports', staff, { ir: 'declined' })).data.instructions.rows.every((r: { status: string }) => r.status === 'declined')).toBe(true);
    expect(await load('ops-reports', '/ops/reports', owner)).toMatchObject({ notFound: true }); // 운영이 아니면 못 본다
  });
});

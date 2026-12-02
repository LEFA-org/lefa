// 설명서 버전 연결 (10-06, lefa_test DB): PDF는 버전마다 · 기본으로는 맞는 버전의 것만 · 내린 것은 안 나간다 · 올린 때의 버전으로 옮긴다
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const pdf = (s: string) => new File([Buffer.from(`%PDF-1.4\n${s}\n%%EOF`)], 'instructions.pdf', { type: 'application/pdf' });
const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('instructions PDFs per model version', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm'); let wire: typeof import('../src/wire');
  let pm: typeof import('../src/lib/published-media');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  let owner: Who, fan: Who, project: string, v1: string, v2: string;
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, path: string, as: Who | null, q: Record<string, string> = {}) =>
    wire.decode<{ data?: any; redirect?: string }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify({ id: project }), __path: path, ...q })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null, form?: FormData) => {
    if (form) form.set('__args', wire.encode(args));
    return wire.decode<{ data?: any; redirect?: string }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: form ?? wire.encode(args), headers: { 'x-lefa-rpc': '1', ...(form ? {} : { 'content-type': 'application/json' }) } })).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const upload = (text: string, revision: string | null, as = owner) => {
    const f = new FormData(); f.append('__1:pdf', pdf(text)); if (revision) f.append('__1:revision', revision);
    return rpc('studio', 'uploadInstructions', [project, { __form: 1 }], as, f);
  };
  const person = async (name: string): Promise<Who> => {
    const [u] = await db.insert(t.users).values({ email: `gp-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: `GP ${name}`, handle: `gp-${name}-${stamp}` });
    const cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    return { id: u!.id, cookie };
  };
  const rows = () => db.select().from(t.instructionPdfs).where(o.eq(t.instructionPdfs.projectId, project));
  const body = async (path: string, as: Who | null = fan) => { const r = await web(path, as); return { status: r.status, text: await r.text(), disposition: r.headers.get('content-disposition') }; };
  const instr = (q = '') => `/api/projects/${project}/instructions${q}`;

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-guide-pdfs-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; wire = await import('../src/wire'); pm = await import('../src/lib/published-media');
    owner = await person('owner'); fan = await person('fan');
    const [pr] = await db.insert(t.projects).values({ ownerId: owner.id, title: `Pdf Crane ${stamp}`, slug: `gp-${stamp}`, kind: 'buildable', status: 'published', publishedAt: new Date(),
      permissions: { ...t.DEFAULT_PERMISSIONS, viewParts: 'followers', allowDownloads: true } }).returning();
    project = pr!.id;
    const mk = async (number: number) => (await db.insert(t.revisions).values({ projectId: project, number, source: 'web_upload', sourceFileKey: 'x', sourceFileName: `crane-v${number}.ldr`, status: 'ready', partCount: 10,
      capabilities: { view3d: false, partSelection: false, poses: false }, publishedAt: new Date(Date.now() - (3 - number) * 86_400_000), createdAt: new Date(Date.now() - (3 - number) * 86_400_000) }).returning())[0]!.id;
    v1 = await mk(1); v2 = await mk(2);
    await db.update(t.projects).set({ currentRevisionId: v2 }).where(o.eq(t.projects.id, project));
    await pm.publishMedia(project);
  });

  it('attaches an uploaded PDF to the chosen version, the current one by default', async () => {
    expect((await upload('current model', null)).data).toMatchObject({ ok: true });
    expect((await rows()).map((r) => r.revisionId)).toEqual([v2]);
    expect((await upload('first model', v1)).data).toMatchObject({ ok: true });
    expect((await rows()).map((r) => r.revisionId).sort()).toEqual([v1, v2].sort());
    // 다른 프로젝트의 버전이거나 모르는 버전이면 거절 · 주인이 아니면 못 올린다
    expect((await upload('x', '00000000-0000-4000-8000-000000000000')).data).toMatchObject({ error: 'That version isn’t in this project.' });
    expect((await upload('x', null, fan)).data).toMatchObject({ error: 'Project not found.' });
    await pm.publishMedia(project); // Publish changes
  });

  it('hands out the PDF for the version being looked at, and never another one by default', async () => {
    const page = (await load('project', `/projects/${project}`, fan, { tab: 'instructions' })).data;
    expect(page.guide.pdf).toMatchObject({ forNumber: 2, currentNumber: 2, canDownload: true });
    expect(page.guide.pdf.pdfs.map((x: { number: number }) => x.number)).toEqual([2, 1]);
    expect(page.instructions.url).toBe(`/api/projects/${project}/instructions?v=2&download=1`);
    // 다른 버전을 보면 그 버전의 것
    expect((await load('project', `/projects/${project}`, fan, { tab: 'instructions', v: '1' })).data.instructions.url).toContain('?v=1');
    const cur = await body(instr()); expect(cur.text).toContain('current model');
    expect((await body(instr('?v=1'))).text).toContain('first model');
    expect((await body(instr('?v=7'))).status).toBe(404);
    expect(cur.disposition).toMatch(/^inline/); // download=1이 없으면 열어 보기
    expect((await body(instr('?v=2&download=1'))).disposition).toMatch(/^attachment; filename="Pdf-Crane-\d+-v2\.pdf"/);
    // 로그인하지 않아도 공개된 프로젝트의 PDF는 같은 규칙
    expect((await body(instr(), null)).text).toContain('current model');
  });

  it('does not offer an older version’s PDF as if it matched the current model', async () => {
    await rpc('studio', 'removeInstructions', [project, v2], owner); await pm.publishMedia(project);
    const page = (await load('project', `/projects/${project}`, fan, { tab: 'instructions' })).data;
    expect(page.instructions).toBeNull(); // 보여 줄 맞는 PDF가 없다
    expect(page.guide.pdf).toMatchObject({ match: null, forNumber: 2, currentNumber: 2 });
    expect(page.guide.pdf.pdfs.map((x: { number: number }) => x.number)).toEqual([1]); // 목록에는 있고 사람이 눌러야 열린다
    expect(page.tabs.map((x: string[]) => x[0])).toContain('instructions');
    const r = await body(instr());
    expect(r.status).toBe(404); expect(r.text).toContain('v2'); expect(r.text).toContain('v1'); expect(r.text).not.toContain('first model'); // 말없이 v1을 내주지 않는다
    expect((await body(instr('?v=1'))).text).toContain('first model');
    // Buildable도 현재 버전의 PDF로만 센다
    expect((await upload('current model', v2)).data).toMatchObject({ ok: true });
    await pm.publishMedia(project);
    expect((await body(instr())).text).toContain('current model');
  });

  it('keeps edits private until published, and retiring a version’s PDF takes it away at once', async () => {
    await upload('second draft of v2', v2);
    expect((await body(instr())).text).toContain('current model'); // 아직 공개 전
    expect(await pm.mediaChanges(project)).toMatchObject({ instructions: 'new' });
    await pm.publishMedia(project);
    expect((await body(instr())).text).toContain('second draft of v2');
    // 내리기: 바로 안 보이고 내려받기도 안 된다
    expect((await rpc('studio', 'retireInstructionsPdf', [project, v1, true], owner)).data).toMatchObject({ ok: true });
    expect((await body(instr('?v=1'))).status).toBe(404);
    expect((await load('project', `/projects/${project}`, fan, { tab: 'instructions' })).data.guide.pdf.pdfs.map((x: { number: number }) => x.number)).toEqual([2]);
    // 주인에게도 원본 키로 열리지만 방문자는 /files로도 못 연다
    const [row] = await rows().then((r) => r.filter((x) => x.revisionId === v1));
    const [m] = await db.select().from(t.media).where(o.eq(t.media.id, row!.publishedMediaId!));
    expect((await web(`/files/${m!.storageKey}`, fan)).status).toBe(404);
    expect((await web(`/files/${m!.storageKey}`, owner)).status).toBe(200);
    // 다시 내기 · 주인이 아니면 못 바꾼다
    expect((await rpc('studio', 'retireInstructionsPdf', [project, v1, false], fan)).data).toMatchObject({ error: 'Project not found.' });
    expect((await rpc('studio', 'retireInstructionsPdf', [project, v1, false], owner)).data).toMatchObject({ ok: true });
    expect((await body(instr('?v=1'))).text).toContain('first model');
  });

  it('follows the license: download is a file only when downloads are allowed, otherwise it opens in the browser', async () => {
    await db.update(t.projects).set({ permissions: { ...t.DEFAULT_PERMISSIONS, viewParts: 'followers', allowDownloads: false } }).where(o.eq(t.projects.id, project));
    expect((await body(instr('?v=2&download=1'))).disposition).toMatch(/^inline/);
    expect((await body(instr('?v=2&download=1'), owner)).disposition).toMatch(/^attachment/);
    const page = (await load('project', `/projects/${project}`, fan, { tab: 'instructions' })).data;
    expect(page.instructions.canDownload).toBe(false);
  });

  it('moves existing PDFs to the version that was current when they were uploaded', async () => {
    // 마이그레이션 0037의 backfill SQL을 그대로 돌린다: 올린 시각 이전의 가장 최근 버전, 없으면 가장 오래된 버전, 버전이 없으면 없음
    const sqlText = readFileSync(new URL('../../../packages/db/migrations/0037_parts_plan_build_guide.sql', import.meta.url), 'utf8');
    const backfill = sqlText.slice(sqlText.indexOf('INSERT INTO "instruction_pdfs"'));
    const day = 86_400_000, base = Date.now() - 30 * day;
    const [a] = await db.insert(t.projects).values({ ownerId: owner.id, title: 'Old A', slug: `gp-a-${stamp}`, permissions: t.DEFAULT_PERMISSIONS }).returning();
    const [b] = await db.insert(t.projects).values({ ownerId: owner.id, title: 'Old B', slug: `gp-b-${stamp}`, permissions: t.DEFAULT_PERMISSIONS }).returning();
    const [c] = await db.insert(t.projects).values({ ownerId: owner.id, title: 'Old C', slug: `gp-c-${stamp}`, permissions: t.DEFAULT_PERMISSIONS }).returning();
    const rev = async (p: string, n: number, at: number, status: 'ready' | 'failed' = 'ready') => (await db.insert(t.revisions).values({ projectId: p, number: n, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'a.ldr', status, createdAt: new Date(base + at * day) }).returning())[0]!.id;
    const doc = async (at: number) => (await db.insert(t.media).values({ ownerId: owner.id, kind: 'document', storageKey: `media/${owner.id}/gp-${randomBytes(6).toString('hex')}.pdf`, mime: 'application/pdf', bytes: 5, createdAt: new Date(base + at * day) }).returning())[0]!.id;
    // A: 버전 3개, PDF는 둘째 버전이 현재이던 때 — 올린 뒤에 만든(실패한) 셋째는 상관없다
    await rev(a!.id, 1, 1); const a2 = await rev(a!.id, 2, 5); await rev(a!.id, 3, 9, 'failed');
    const mediaA = await doc(6);
    // B: 버전은 PDF보다 나중에 생겼다 → 가장 오래된 버전. 고치는 쪽과 공개본이 다른 PDF면 각자 맞는 버전에
    const b1 = await rev(b!.id, 1, 12), b2 = await rev(b!.id, 2, 20);
    const mediaBwork = await doc(21), mediaBpub = await doc(3);
    // C: 모델이 없다 → 버전 없는 PDF
    const mediaC = await doc(4);
    await db.update(t.projects).set({ instructionsMediaId: mediaA, publishedInstructionsMediaId: mediaA }).where(o.eq(t.projects.id, a!.id));
    await db.update(t.projects).set({ instructionsMediaId: mediaBwork, publishedInstructionsMediaId: mediaBpub }).where(o.eq(t.projects.id, b!.id));
    await db.update(t.projects).set({ instructionsMediaId: mediaC }).where(o.eq(t.projects.id, c!.id));
    // 테스트 DB는 마이그레이션 때 이미 옛 PDF를 한 번 옮겼다 — 비우고 같은 SQL을 다시 돌린다 (이 테스트의 프로젝트만 본다)
    await db.execute(o.sql`delete from instruction_pdfs`);
    await db.execute(o.sql.raw(backfill));
    const of = async (p: string) => (await db.select().from(t.instructionPdfs).where(o.eq(t.instructionPdfs.projectId, p))).map((r) => ({ rev: r.revisionId, work: r.mediaId, pub: r.publishedMediaId })).sort((x, y) => String(x.rev).localeCompare(String(y.rev)));
    expect(await of(a!.id)).toEqual([{ rev: a2, work: mediaA, pub: mediaA }]);
    expect(await of(b!.id)).toEqual([{ rev: b2, work: mediaBwork, pub: null }, { rev: b1, work: null, pub: mediaBpub }].sort((x, y) => String(x.rev).localeCompare(String(y.rev))));
    expect(await of(c!.id)).toEqual([{ rev: null, work: mediaC, pub: null }]);
    // 되돌려 두기 (이 테스트의 옛 열이 다음 실행에서 다시 옮겨지지 않게)
    await db.update(t.projects).set({ instructionsMediaId: null, publishedInstructionsMediaId: null }).where(o.inArray(t.projects.id, [a!.id, b!.id, c!.id]));
  });
});

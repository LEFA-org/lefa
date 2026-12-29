// BOM 조회 (09-01, lefa_test DB): 부품 목록의 합계는 모델의 인스턴스 수와 같다 — 줄 · 단계 · 내려받는 CSV 모두.
// 일부러 빼는 것: ① 단계(steps)는 단계 번호가 있는 인스턴스만 센다(번호 없는 것은 어느 단계에도 들지 않는다) ② 부품 목록을 볼 수 없는 사람은 BOM을 아예 못 받는다(정책), 일부만 보여 주지 않는다
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('BOM totals match the model', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db');
  let bom: typeof import('../src/lib/queries/project')['bom'];
  const stamp = Date.now(); let storage = '';
  const M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  // 작은 모델: 3001 빨강 6(단계 1: 4 · 단계 2: 2) · 3001 파랑 2(단계 2) · 3023b 빨강 3(단계 없음) · 3004 색 정의가 없는 코드 999 한 개(단계 3) · 3001 본색(16) 둘(단계 3)
  const inst = (id: number, part: number, color: number, step: number | null) => ({ id: String(id), part, color, ...(step === null ? {} : { step }), transform: M });
  const instances = [
    ...[1, 2, 3, 4].map((i) => inst(i, 0, 4, 1)), ...[5, 6].map((i) => inst(i, 0, 4, 2)), ...[7, 8].map((i) => inst(i, 0, 1, 2)),
    ...[9, 10, 11].map((i) => inst(i, 1, 4, null)), inst(12, 2, 999, 3), ...[13, 14].map((i) => inst(i, 0, 16, 3)),
  ];
  const fixture = { parts: [{ designation: '3001', name: 'Brick 2 x 4', category: 'Brick' }, { designation: '3023b', name: 'Plate 1 x 2' }, { designation: '3004', name: 'Brick 1 x 2' }],
    colors: [{ code: 4, name: 'Red', rgb: '#C91A09' }, { code: 1, name: 'Blue', rgb: '#0055BF' }, { code: 16, name: 'Main Colour', rgb: '#FFFF80' }], instances };
  let project = ''; let draft = ''; let revision = ''; let owner = { id: '', cookie: '' }; let stranger = { id: '', cookie: '' }; let hiddenParts = '';

  const person = async (name: string) => {
    const [u] = await db.insert(t.users).values({ email: `bom-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: name, handle: `bom-${name}-${stamp}` });
    const cookie = randomBytes(24).toString('base64url');
    await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
    return { id: u!.id, cookie };
  };
  const project1 = async (slug: string, permissions: import('@lefa/db').ProjectPermissions, data: unknown, opts: { status?: 'published' | 'draft' } = {}) => {
    const [p] = await db.insert(t.projects).values({ ownerId: owner.id, slug: `${slug}-${stamp}`, title: `BOM ${slug}`, permissions, status: opts.status ?? 'published', publishedAt: new Date() }).returning();
    const key = `packages/${p!.id}/v1`; mkdirSync(join(storage, key), { recursive: true }); writeFileSync(join(storage, key, 'parts.json'), JSON.stringify(data));
    const [rv] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'm.io', status: 'ready', packageKey: key, partCount: instances.length, publishedAt: new Date() }).returning();
    await db.update(t.projects).set({ currentRevisionId: rv!.id }).where((await import('drizzle-orm')).eq(t.projects.id, p!.id));
    return { project: p!.id, revision: rv!.id };
  };
  const get = (path: string, as: { cookie: string } | null) => app.request(`http://lefa.local${path}`, as ? { headers: { cookie: `lefa_session=${as.cookie}` } } : {});

  beforeAll(async () => {
    storage = mkdtempSync(join(tmpdir(), 'lefa-bom-')); process.env.STORAGE_DIR = storage;
    t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default; ({ bom } = await import('../src/lib/queries/project'));
    owner = await person('owner'); stranger = await person('stranger');
    ({ project, revision } = await project1('open', { ...t.DEFAULT_PERMISSIONS, allowDownloads: true }, fixture));
    ({ project: hiddenParts } = await project1('hidden', { ...t.DEFAULT_PERMISSIONS, viewParts: 'nobody' }, fixture));
    ({ project: draft } = await project1('draft', t.DEFAULT_PERMISSIONS, fixture, { status: 'draft' }));
  });

  it('the total is the number of instances, and the lines add up to it, with every instance in exactly one line', async () => {
    const b = (await bom(revision))!;
    expect(b.total).toBe(instances.length);
    expect(b.lines.reduce((n, l) => n + l.count, 0)).toBe(instances.length);
    const ids = b.lines.flatMap((l) => l.ids); expect(ids).toHaveLength(instances.length); expect(new Set(ids)).toEqual(new Set(instances.map((i) => i.id)));
    expect(b.lines.every((l) => l.count === l.ids.length)).toBe(true);
    // 같은 부품 · 같은 색끼리 묶인다: 3001 빨강 6 · 3001 파랑 2 · 3001 본색 2 · 3023b 빨강 3 · 3004 색 999 한 개
    expect(b.lines.map((l) => [l.designation, l.color.code, l.count]).sort()).toEqual([['3001', 1, 2], ['3001', 16, 2], ['3001', 4, 6], ['3004', 999, 1], ['3023b', 4, 3]].sort());
  });
  it('“different parts” is one number everywhere: part number + colour — the viewer caption, the work page table and the Studio list agree', async () => {
    const { countKinds } = await import('../src/lib/parts/kinds'); const { partsEditor } = await import('../src/lib/queries/part-checks');
    const b = (await bom(revision))!;
    const distinctNumbers = new Set(fixture.instances.map((i) => i.part)).size; // 3 — the old viewer number (manifest.counts.unique_parts), which does not split colours
    expect(distinctNumbers).toBe(3);
    expect(countKinds(fixture)).toBe(5); // viewer caption (ModelStage)
    expect(b.lines.length).toBe(5); // work page table + Parts tab (project loader: specs.kinds, counts.parts)
    expect((await partsEditor(owner.id, project, revision))?.unique).toBe(5); // Studio Parts list
  });
  it('a colour the file doesn’t define is kept as its own line, named by its code — never merged into another colour or dropped', async () => {
    const line = (await bom(revision))!.lines.find((l) => l.color.code === 999)!;
    expect(line).toMatchObject({ designation: '3004', count: 1, color: { name: 'Colour 999', rgb: '#888888' } });
  });
  it('steps count only instances that have a step number: their sum is the number of stepped instances, and a step’s running total never skips', async () => {
    const b = (await bom(revision))!; const stepped = instances.filter((i) => 'step' in i).length;
    expect(b.steps.map((s) => [s.index, s.added.reduce((n, a) => n + a.count, 0), s.total])).toEqual([[1, 4, 4], [2, 4, 8], [3, 3, 11]]);
    expect(b.steps.at(-1)!.total).toBe(stepped); expect(stepped).toBe(instances.length - 3); // 단계 없는 3023b 셋은 어느 단계에도 없다
  });
  it('a revision that isn’t ready has no BOM (null), not an empty one', async () => {
    const o = await import('drizzle-orm');
    const [rv] = await db.insert(t.revisions).values({ projectId: project, number: 2, source: 'web_upload', sourceFileKey: 'x', sourceFileName: 'm.io', status: 'converting', packageKey: null }).returning();
    expect(await bom(rv!.id)).toBeNull();
    await db.delete(t.revisions).where(o.eq(t.revisions.id, rv!.id));
  });
  it('the downloaded BOM CSV has the same total, and what people can see follows the project’s parts policy', async () => {
    const cell = (l: string) => l.split(',').at(-1)!;
    const csv = async (p: string, as: { cookie: string } | null) => { const r = await get(`/api/projects/${p}/missing?all=1&format=csv`, as); return { status: r.status, text: await r.text() }; };
    const open = await csv(project, null); expect(open.status).toBe(200);
    const body = open.text.trim().split('\n'); expect(body[0]).toBe('Part,Name,Category,Color,Color name,Quantity');
    expect(body.slice(1).reduce((n, l) => n + Number(cell(l)), 0)).toBe(instances.length);
    // 부품 목록을 숨긴 프로젝트: 주인은 받고, 남은 일부도 못 받는다
    expect((await csv(hiddenParts, stranger)).status).toBe(403); expect((await csv(hiddenParts, null)).status).toBe(403);
    expect((await csv(hiddenParts, owner)).status).toBe(200);
    // 공개 전 초안: 남에게는 없다
    expect((await csv(draft, stranger)).status).toBe(403); expect((await csv(draft, owner)).status).toBe(200);
  });
});

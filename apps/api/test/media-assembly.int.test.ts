// 조립 템플릿 (조립 재설계 S2 · 플래그 MEDIA_ASSEMBLY_V1) — 통합 (DB, 실제 웹 경로): 꺼짐 = 새 프로젝트를 못 만든다(없는 템플릿과 같은 거절) · 옛 slug 프로젝트는 열리고 저장되고 ·
// 켜짐 = 만들어진다(스타일은 direction.motion.variant) · 저장 · 다시 열기 · 남의 것은 not_found · 편집기 로더가 플래그를 알려 준다 · 데이터 내려받기 · 계정 삭제
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { validateSnapshot, type ProjectSnapshot } from '../src/lib/media-scene';
import { sceneSequenceOf } from '../src/lib/media-scene/scene-sequence';

const url = process.env.DATABASE_URL_TEST;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15';
const must = (r: { ok: true; snapshot: ProjectSnapshot } | { ok: false; reason: string }) => { if (!r.ok) throw new Error(r.reason); return r.snapshot; };

/** 작은 탐사차 패키지: 몸통(서브모델 1) · 안테나(2) · 앞바퀴(3) · 손잡이(4), 단계 1~4 */
function rover() {
  const instances: { id: string; part: number; color: number; transform: number[]; step: number; submodel: number }[] = [];
  const vis: Record<string, number> = {};
  const add = (n: number, sub: number, color: number, step: number, p: (i: number) => [number, number, number], v: number) => {
    for (let i = 0; i < n; i++) { const id = String(instances.length); instances.push({ id, part: 0, color, step, submodel: sub, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...p(i), 1] }); vis[id] = v; }
  };
  add(40, 1, 71, 1, (i) => [-80 + (i % 8) * 20, 10 + Math.floor(i / 8) * 20, -40 + (i % 5) * 20], 0.5);
  add(6, 2, 4, 3, (i) => [0, 150 + i * 4, 0], 0.95);
  add(5, 3, 1, 2, (i) => [-90, 5, 50 + i * 3], 0.85);
  add(4, 4, 71, 4, (i) => [90, 70, -55 + i * 3], 0.8);
  const bounds = { min: [-100, 0, -60], max: [100, 180, 70] };
  return {
    bounds, instances, vis,
    parts: { colors: [{ code: 71, name: 'Light Bluish Grey', rgb: '#A0A5A9' }, { code: 4, name: 'Red', rgb: '#C91A09' }, { code: 1, name: 'Blue', rgb: '#0055BF' }],
      instances, parts: [{ designation: '3001', name: 'Brick 2 x 4', category: 'Brick' }], steps: [1, 2, 3, 4].map((n) => ({ id: n, index: n })),
      submodels: [{ id: 0, name: 'Rover.ldr' }, { id: 1, name: 'Rover - body' }, { id: 2, name: 'Rover - radio_antenna' }, { id: 3, name: 'Rover - front-wheel' }, { id: 4, name: 'Rover - handle' }] },
    analysis: { center_of_mass: [0, 60, 0], estimate: true, weight_g: 50, visibility: { directions: 64, instances: vis, method: 'rays-v1', ray_spacing_mm: 1.6 } },
  };
}

describe.skipIf(!url)('assembly template: the flag, creation, save and open', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let wire: typeof import('../src/wire'); let storage: typeof import('../src/lib/storage');
  type Who = { id: string; cookie: string };
  const stamp = Date.now();
  const who: Record<'a' | 'b', Who> = {} as never;
  let workId = '';
  const pkg = rover();
  const web = (path: string, as: Who | null, init: RequestInit = {}) => {
    const headers = new Headers(init.headers); if (as) headers.set('cookie', `lefa_session=${as.cookie}`);
    headers.set('user-agent', UA); headers.set('x-forwarded-for', `198.51.100.${(stamp + 29) % 200}`);
    return app.request(`http://lefa.local${path}`, { ...init, headers });
  };
  const load = async (name: string, id: string, as: Who | null) =>
    wire.decode<{ data?: any; notFound?: boolean }>(await (await web(`/api/load/${name}?${new URLSearchParams({ __p: JSON.stringify({ id }), __path: `/studio/media/projects/${id}/${name.endsWith('quick') ? 'quick' : 'edit'}` })}`, as)).text()); // eslint-disable-line @typescript-eslint/no-explicit-any
  const rpc = async (mod: string, fn: string, args: unknown[], as: Who | null) =>
    wire.decode<{ data?: any }>(await (await web(`/api/rpc/${mod}/${fn}`, as, { method: 'POST', body: wire.encode(args), headers: { 'x-lefa-rpc': '1', 'content-type': 'application/json' } })).text()).data; // eslint-disable-line @typescript-eslint/no-explicit-any
  const save = (id: string, s: unknown, base: number, as: Who = who.a) => rpc('media-project-save', 'saveMediaProjectSnapshot', [id, s, base], as);
  const create = async (template: string | undefined, as: Who = who.a) =>
    (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, aspect: '9:16', duration: 20, title: `Assembly ${template ?? 'default'}`, ...(template ? { template } : {}) }], as)) as { id?: string; error?: string };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-assembly-'));
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `asmint-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Asm ${name}`, handle: `asmint_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `Rover ${stamp}`, slug: `asmrover-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
    const key = `packages/${p!.id}/1`;
    const dir = storage.storagePath(key); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'parts.json'), JSON.stringify(pkg.parts));
    writeFileSync(join(dir, 'analysis.json'), JSON.stringify(pkg.analysis));
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ model: { bounds: pkg.bounds } }));
    const [r] = await db.insert(t.revisions).values({ projectId: p!.id, number: 1, source: 'web_upload', sourceFileKey: `sources/${p!.id}/1/x.ldr`, sourceFileName: 'x.ldr', status: 'ready',
      packageKey: key, partCount: pkg.instances.length, capabilities: { view3d: true, partSelection: true, poses: false, steps: true } }).returning();
    await db.update(t.projects).set({ currentRevisionId: r!.id }).where(o.eq(t.projects.id, p!.id));
    workId = p!.id;
  });

  const flag = (on: boolean) => { if (on) process.env.MEDIA_ASSEMBLY_V1 = '1'; else delete process.env.MEDIA_ASSEMBLY_V1; };
  const snap = async (id: string, as: Who = who.a) => (await load('studio-media-project-edit', id, as)).data.snapshot as ProjectSnapshot;

  it('flag off (default): a new project cannot use the assembly template; the old templates still work', async () => {
    flag(false);
    for (const template of ['assembly', 'Assembly', 'assembly ']) expect(await create(template), template).toMatchObject({ error: 'That template isn’t available.' });
    const { id } = await create('exploded_assembly'); expect(id).toBeTruthy();
    expect((await snap(id!)).templateSlug).toBe('exploded-assembly');
    expect((await load('studio-media-project-edit', id!, who.a)).data.assemblyV1).toBe(false);
  });

  it('flag on: the assembly template makes a valid Hook · Assembly · Reveal project with no saved style; the editor loader says the flag is on', async () => {
    flag(true);
    for (const template of ['assembly']) {
      const { id } = await create(template); expect(id, template).toBeTruthy();
      const [row] = await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id!));
      expect(row!.template).toBe('assembly'); expect(row!.mode).toBe('quick');
      const s = await snap(id!);
      expect(s.templateSlug).toBe('assembly'); expect(validateSnapshot(s).ok).toBe(true);
      expect(s.scenes.map((x) => x.name)).toEqual(['Hook', 'Assembly', 'Reveal']); expect(s.direction?.motion?.variant).toBeUndefined();
      expect(s.scenes[1]!.animationTracks.some((x) => x.kind === 'assemble' && x.targetIds.length > 0)).toBe(true); // 조립 장면에 조립 트랙이 있다
      expect((await load('studio-media-project-edit', id!, who.a)).data.assemblyV1).toBe(true);
    }
    // 이 목록은 편집기 안에서 쓰는 기본 길이와 상관없이 모델이 길이를 정한다 (요청의 20초는 Auto에서 쓰지 않는다)
    const { id } = await create('assembly'); expect((await snap(id!)).durationFrames).toBeGreaterThan(0);
  });

  it('a project saved with the exploded style comes back with it; the other person gets not_found; switching the flag off afterwards still opens and saves it', async () => {
    flag(true);
    const { id } = await create('assembly');
    const g = await snap(id!);
    const { previewTemplateSwitchStyled } = await import('../src/lib/media-scene/style');
    const { modelInfoOf } = await import('../src/lib/media-scene');
    const info = modelInfoOf(pkg.bounds as never, pkg.instances, { colors: pkg.parts.colors, parts: pkg.parts.parts, submodels: pkg.parts.submodels, visibility: pkg.vis });
    const e = previewTemplateSwitchStyled(g, 'assembly', { model: info, hasBuildSteps: true, variant: 'exploded' }).snapshot;
    expect(await save(id!, e, 1)).toEqual({ ok: true, revision: 2 });
    const back = await snap(id!); expect(back.direction?.motion?.variant).toBe('exploded'); expect(sceneSequenceOf(back.scenes[1]!)?.kind).toBe('exploded');
    expect(await save(id!, e, 2, who.b)).toMatchObject({ ok: false, code: 'not_found' });
    expect((await load('studio-media-project-edit', id!, who.b)).notFound).toBe(true);
    expect(await save(id!, { ...e, direction: { frontYawDeg: null, motion: { variant: 'Not A Name!' } } }, 2)).toMatchObject({ ok: false, code: 'invalid' });
    // 플래그를 끈 뒤에도 (열기 · 저장은 막지 않는다)
    flag(false);
    const again = await snap(id!); expect(again.templateSlug).toBe('assembly'); expect(again.direction?.motion?.variant).toBe('exploded');
    expect(await save(id!, again, 2)).toEqual({ ok: true, revision: 3 });
  });

  it('the assembly speed is saved in the scene sequence settings, comes back after reopening and changes the saved video length', async () => {
    flag(true);
    const { id } = await create('assembly');
    const g = await snap(id!);
    const { setAsmSpeed, asmPaceView } = await import('../src/lib/media-scene/assembly-speed');
    const { modelInfoOf } = await import('../src/lib/media-scene');
    const info = modelInfoOf(pkg.bounds as never, pkg.instances, { colors: pkg.parts.colors, parts: pkg.parts.parts, submodels: pkg.parts.submodels, visibility: pkg.vis });
    const fast = must(setAsmSpeed(g, 2, { model: info, hasBuildSteps: true }));
    expect(fast.durationFrames).toBeLessThan(g.durationFrames);
    expect(await save(id!, fast, 1)).toEqual({ ok: true, revision: 2 });
    const back = await snap(id!);
    expect(back.scenes[1]!.sequence?.settings).toEqual({ speed: 2 }); expect(back.durationFrames).toBe(fast.durationFrames); expect(asmPaceView(back)).toMatchObject({ mode: 'auto', value: 2 });
    expect(await save(id!, fast, 2, who.b)).toMatchObject({ ok: false, code: 'not_found' });
  });

  it('projects made from the old 3D templates keep opening and saving whatever the flag says', async () => {
    flag(false);
    const ids: string[] = []; const revOf = new Map<string, number>();
    for (const template of ['cinematic_reveal', 'exploded_assembly', 'dynamic_assembly', 'hero_reveal', 'assembly_preview']) { const { id } = await create(template); expect(id, template).toBeTruthy(); ids.push(id!); }
    for (const on of [true, false]) {
      flag(on);
      for (const id of ids) {
        const s = await snap(id); expect(validateSnapshot(s).ok, `${s.templateSlug} flag=${on}`).toBe(true);
        const r = await save(id, s, revOf.get(id) ?? 1); expect(r, `${s.templateSlug} flag=${on}`).toMatchObject({ ok: true }); revOf.set(id, (r as { revision: number }).revision);
      }
    }
  });

  it('the data download carries the project snapshot with the style; account deletion removes the project', async () => {
    flag(true);
    const { id } = await create('assembly');
    const s = await snap(id!);
    expect(await save(id!, s, 1)).toEqual({ ok: true, revision: 2 });
    const ex = await import('../src/lib/data-export');
    const req = await ex.requestExport(who.a.id); await ex.buildExport(req.id);
    const files = unzipSync(new Uint8Array(readFileSync(storage.storagePath(`exports/${who.a.id}/${req.id}.zip`))));
    const data = JSON.parse(strFromU8(files['lefa-data.json']!));
    expect(data.mediaProjects.find((x: { id: string }) => x.id === id).snapshot.templateSlug).toBe('assembly');
    const { deleteAccount } = await import('../src/lib/account-delete');
    expect(await deleteAccount(who.a.id)).toMatchObject({ ok: true });
    expect(await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id!))).toHaveLength(0);
  });
});

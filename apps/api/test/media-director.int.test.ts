// 디렉터 템플릿 (영상 연출 3.2) — 통합 (lefa_test DB, 실제 웹 경로): 새 템플릿 넷으로 프로젝트를 만들면 처음 모습이 모델 패키지(parts.json · analysis.json)에서
// 디테일을 골라 샷 계획(direction.shots · poi)을 담는다 · 목적이 다른 템플릿은 거절 · 남의 것은 not_found · 계획이 저장 · 다시 열기를 지난다 ·
// 데이터 내려받기에 들어 있고 계정 삭제가 지운다
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { detailSlots, modelFacts, modelInfoOf, swapSpot, validateSnapshot, type ProjectSnapshot } from '../src/lib/media-scene';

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

describe.skipIf(!url)('director templates make real projects', () => {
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
    (await rpc('media-projects', 'createMediaProject', [{ source: 'work', workId, aspect: '9:16', duration: 20, title: `Director ${template ?? 'default'}`, ...(template ? { template } : {}) }], as)) as { id?: string; error?: string };

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-director-'));
    process.env.MEDIA_LAB_V2 = '1';
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    wire = await import('../src/wire'); storage = await import('../src/lib/storage');
    for (const name of ['a', 'b'] as const) {
      const [u] = await db.insert(t.users).values({ email: `director-${name}-${stamp}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Director ${name}`, handle: `director_${name}_${stamp}`.slice(0, 30) });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      who[name] = { id: u!.id, cookie };
    }
    const [p] = await db.insert(t.projects).values({ ownerId: who.a.id, title: `Rover ${stamp}`, slug: `rover-${stamp}`, status: 'published', visibility: 'public', permissions: t.DEFAULT_PERMISSIONS, publishedAt: new Date() }).returning();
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

  it('each director template makes a project whose first snapshot plans named details from the model package', async () => {
    // 템플릿 통합 B: 옛 Detail Shorts · Gallery Walk 주소로 만들면 모델 투어 (작은 모델 — Auto는 Compact · 클로즈업 둘)
    for (const [template, slug, details] of [['hero_reveal', 'hero-reveal', 2], ['detail_shorts', 'hero-reveal', 2], ['gallery_walk', 'hero-reveal', 2], ['assembly_preview', 'assembly-preview', 0]] as const) {
      const { id } = await create(template); expect(id, template).toBeTruthy();
      const [row] = await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id!));
      expect(row!.template).toBe(slug.replace(/-/g, '_')); expect(row!.mode).toBe('quick');
      const s = (await load('studio-media-project-quick', id!, who.a)).data.snapshot as ProjectSnapshot;
      expect(s.templateSlug).toBe(slug);
      expect(validateSnapshot(s).ok).toBe(true);
      expect(s.durationFrames).toBe(20 * 30);
      expect(s.direction?.shots?.map((x) => x.sceneId)).toEqual(s.scenes.map((x) => x.id));
      const focus = s.scenes.filter((x) => x.cameraTrack.preset === 'focus');
      expect(focus, template).toHaveLength(details);
      if (details) {
        expect(focus.slice(0, 2).map((x) => x.name).sort()).toEqual(['Front wheel', 'Radio antenna']);
        expect(focus[0]!.cameraTrack.options.focus!.targetIds[0]).toMatch(/^submodel:[2-4]$/);
        expect(detailSlots(s).every((x) => x.on && x.chosen)).toBe(true);
      } else {
        // 실제 단계만 — 숨기기 · 쌓기 대상은 파일의 단계
        const targets = new Set(s.scenes.flatMap((x) => x.animationTracks.flatMap((a) => a.targetIds)));
        expect([...targets].every((x) => /^step:[1-4]$/.test(x))).toBe(true);
      }
    }
  });

  it('refuses an unknown template; no template means Cinematic Assembly for a work with a 3D model', async () => {
    expect(await create('nope')).toMatchObject({ error: 'That template isn’t available.' });
    expect(await create('showcase')).toMatchObject({ error: 'That template isn’t available.' }); // a purpose is not a template
    const { id } = await create(undefined);
    const [row] = await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id!));
    expect(row!.template).toBe('cinematic_assembly'); // 모델이 있는 작품의 기본 템플릿 (사진만인 프로젝트는 Cinematic Reveal — media-projects.int)
    expect(((await load('studio-media-project-quick', id!, who.a)).data.snapshot as ProjectSnapshot).direction).toBeUndefined();
  });

  it('the plan round-trips through save and load; other people get not_found', async () => {
    const { id } = await create('hero_reveal');
    const s = (await load('studio-media-project-quick', id!, who.a)).data.snapshot as ProjectSnapshot;
    const facts = modelFacts(modelInfoOf(pkg.bounds as never, pkg.instances, { colors: pkg.parts.colors, parts: pkg.parts.parts, submodels: pkg.parts.submodels, visibility: pkg.vis }))!;
    const slot = detailSlots(s)[1]!;
    const other = facts.groups.find((g) => !detailSlots(s).some((x) => x.chosen?.targetIds[0] === g.targetIds[0]))!;
    const next = must(swapSpot(s, slot.spot, other.key, facts));
    expect(await save(id!, next, 1)).toEqual({ ok: true, revision: 2 });
    const back = (await load('studio-media-project-edit', id!, who.a)).data.snapshot as ProjectSnapshot;
    expect(back.direction).toEqual(next.direction);
    expect(back.direction!.poi![1]).toEqual({ targetIds: ['submodel:4'], name: 'Handle' });
    expect(back.scenes.find((x) => x.id === slot.sceneId)!.cameraTrack.options.focus!.targetIds).toEqual(['submodel:4']);
    expect(await save(id!, { ...next, direction: { ...next.direction!, shots: [{ id: 'broken' }] } }, 2)).toMatchObject({ ok: false, code: 'invalid' });
    expect(await save(id!, next, 2, who.b)).toMatchObject({ ok: false, code: 'not_found' });
    expect((await load('studio-media-project-quick', id!, who.b)).notFound).toBe(true);
    expect((await load('studio-media-project-edit', id!, who.b)).notFound).toBe(true);
  });

  it('the data download carries the shot plan inside the project snapshot; account deletion removes the project', async () => {
    const { id } = await create('detail_shorts');
    const s = (await load('studio-media-project-edit', id!, who.a)).data.snapshot as ProjectSnapshot;
    expect(await save(id!, s, 1)).toEqual({ ok: true, revision: 2 });
    const ex = await import('../src/lib/data-export');
    const req = await ex.requestExport(who.a.id); await ex.buildExport(req.id);
    const files = unzipSync(new Uint8Array(readFileSync(storage.storagePath(`exports/${who.a.id}/${req.id}.zip`))));
    const data = JSON.parse(strFromU8(files['lefa-data.json']!));
    const mine = data.mediaProjects.find((x: { id: string }) => x.id === id).snapshot;
    expect(mine.direction.shots).toEqual(s.direction!.shots);
    expect(mine.direction.poi).toEqual(s.direction!.poi);
    const { deleteAccount } = await import('../src/lib/account-delete');
    expect(await deleteAccount(who.a.id)).toMatchObject({ ok: true });
    expect(await db.select().from(t.mediaProjects).where(o.eq(t.mediaProjects.id, id!))).toHaveLength(0);
  });
});

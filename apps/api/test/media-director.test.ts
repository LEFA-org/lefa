// 디렉터 (영상 연출 3.2 — media-scene/director): 사실 · 디테일 점수 · 샷 계획 · 장면 컴파일 · focus 카메라 · 디테일 켜기/끄기/바꾸기 (순수, DB 없음).
// 실제 모델: 시드의 Gingerbread House(apps/worker/seed/samples)를 litor-pack으로 변환해 그 parts.json · analysis.json으로 잰다 (변환기 · LDraw 라이브러리가 있을 때)
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DIRECTION_CONFIG, DIRECTOR_CONFIG } from '../src/lib/media-direction-config';
import { placedHull } from './media-scene-fixture';
import {
  DIRECTOR_RECIPES, MEDIA_ASPECTS, RECIPES, applyTemplate, boxInView, buildProjectFromTemplate, cameraAt, checkSnapshot, clipPlanes, commit, createHistory, detailSlots, evaluate,
  fillOf, groupKey, migrateSnapshot, modelFacts, modelInfoOf, pickSpots, planShots, projectBox, safeZoneRect, sceneCameraKeys, setFrontYaw, setSpotOn, sortedScenes, spotName,
  swapSpot, textModelOverlaps, undo, validShot, validateSnapshot, type Bounds, type DirectorPurpose, type ModelFacts, type ModelInfo, type ModelInstanceInfo, type ProjectSnapshot,
} from '../src/lib/media-scene';

const must = (r: { ok: true; snapshot: ProjectSnapshot } | { ok: false; reason: string }) => { if (!r.ok) throw new Error(r.reason); return r.snapshot; };
const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];

/**
 * 합성 모델 (mm): 가운데 큰 몸통(서브모델 1, 회색 40개) · 위쪽 빨간 안테나(서브모델 2, 6개) · 왼쪽 앞 파란 바퀴(서브모델 3, 5개) · 몸통 안 노란 엔진(서브모델 4, 5개 — 안 보인다) ·
 * 오른쪽 뒤 회색 손잡이(서브모델 5, 4개).
 * 모두 조립 단계가 있다 (1~4)
 */
function synthetic(o: { steps?: boolean; visibility?: boolean } = {}): ModelInfo {
  const steps = o.steps ?? true; const list: ModelInstanceInfo[] = []; const vis: Record<string, number> = {};
  const add = (n: number, sub: number, color: number, step: number, p: (i: number) => [number, number, number], v: number) => {
    for (let i = 0; i < n; i++) { const id = String(list.length); list.push({ id, submodel: sub, color, part: 0, step: steps ? step : null, transform: at(...p(i)) }); vis[id] = v; }
  };
  add(40, 1, 71, 1, (i) => [-80 + (i % 8) * 20, 10 + Math.floor(i / 8) * 20, -40 + (i % 5) * 20], 0.5);
  add(6, 2, 4, 3, (i) => [0, 150 + i * 4, 0], 0.95);
  add(5, 3, 1, 2, (i) => [-90, 5, 50 + i * 3], 0.85);
  add(5, 4, 14, 4, (i) => [0, 40, i * 3], 0);
  add(4, 5, 71, 2, (i) => [90, 70, -55 + i * 3], 0.8);
  return modelInfoOf({ min: [-100, 0, -60], max: [100, 180, 70] }, list, {
    colors: [{ code: 71, name: 'Light Bluish Grey', rgb: '#A0A5A9' }, { code: 4, name: 'Red', rgb: '#C91A09' }, { code: 1, name: 'Blue', rgb: '#0055BF' }, { code: 14, name: 'Yellow', rgb: '#F2CD37' }],
    parts: [{ designation: '3001', name: 'Brick 2 x 4' }],
    submodels: [{ id: 0, name: 'Rover.ldr' }, { id: 1, name: 'Rover - body' }, { id: 2, name: 'Rover - radio_antenna' }, { id: 3, name: 'Rover - front-wheel' }, { id: 4, name: 'Rover - engine' }, { id: 5, name: 'Rover - handle' }],
    ...(o.visibility === false ? {} : { visibility: vis }),
  });
}

/** 장면이 담는 것의 상자 (디테일 = focus 묶음, 아니면 모델) */
const framed = (sc: ProjectSnapshot['scenes'][number], b: Bounds) => (sc.cameraTrack.preset === 'focus' ? sc.cameraTrack.options.focus!.box : b);

describe('director facts and detail spots', () => {
  it('scores submodels: outer, high and contrasting groups come first; the hidden engine and the body are not details', () => {
    const f = modelFacts(synthetic())!;
    expect(f.source).toBe('submodel');
    expect(f.hasSteps).toBe(true);
    expect(f.steps).toEqual([1, 2, 3, 4]);
    const keys = f.groups.map((g) => g.key);
    expect(keys).not.toContain('submodel:1'); // 몸통: 모델의 40% 넘게
    expect(keys.slice(0, 2).sort()).toEqual(['submodel:2', 'submodel:3']);
    expect(keys).not.toContain('submodel:4'); // 안 보이는 엔진 (가시성 0)
    expect(keys).toContain('submodel:5');
    // 가시성을 모르면 가운데에서 떨어진 정도로 — 그때는 엔진도 후보지만 맨 뒤
    const blind = modelFacts(synthetic({ visibility: false }))!.groups.map((g) => g.key);
    expect(blind.at(-1)).toBe('submodel:4');
    const antenna = f.groups.find((g) => g.key === 'submodel:2')!;
    expect(antenna.name).toBe('Radio antenna');
    expect(antenna.scores.height).toBeGreaterThan(0.6);
    expect(antenna.scores.contrast).toBeGreaterThan(0.3);
    expect(f.groups.every((g) => g.score >= 0 && g.score <= 1)).toBe(true);
    // 상자는 부품 원점 + 여유
    expect(antenna.box.min[1]).toBeLessThan(150); expect(antenna.box.max[1]).toBeGreaterThan(170);
  });

  it('picks the top spots far apart, never the same place twice', () => {
    const f = modelFacts(synthetic())!;
    const two = pickSpots(f, 2);
    expect(two.map((g) => g.key).sort()).toEqual(['submodel:2', 'submodel:3']);
    const sep = Math.hypot(...[0, 1, 2].map((k) => two[0]!.center[k]! - two[1]!.center[k]!));
    expect(sep).toBeGreaterThanOrEqual(DIRECTOR_CONFIG.minSeparation * Math.hypot(200, 180, 130));
    const close: ModelFacts = { ...f, groups: [f.groups[0]!, { ...f.groups[0]!, key: 'copy', targetIds: ['copy'] }] };
    expect(pickSpots(close, 2)).toHaveLength(1);
    expect(pickSpots(null, 3)).toEqual([]);
  });

  it('falls back to build steps split by place, then to none', () => {
    // 서브모델이 하나뿐(전체)이면 조립 단계 — 한 단계가 두 곳에 놓으면 곳마다 묶음
    const list: ModelInstanceInfo[] = [];
    for (let i = 0; i < 4; i++) list.push({ id: `a${i}`, submodel: 0, step: 1, color: 1, transform: at(-80 + i * 2, 5, 0) });
    for (let i = 0; i < 4; i++) list.push({ id: `b${i}`, submodel: 0, step: 1, color: 1, transform: at(80 + i * 2, 5, 0) });
    for (let i = 0; i < 12; i++) list.push({ id: `c${i}`, submodel: 0, step: 2, color: 2, transform: at(-60 + i * 10, 40, 0) });
    const f = modelFacts(modelInfoOf({ min: [-90, 0, -20], max: [90, 60, 20] }, list))!;
    expect(f.source).toBe('step');
    expect(f.groups.map((g) => g.targetIds).sort()).toEqual([['a0', 'a1', 'a2', 'a3'], ['b0', 'b1', 'b2', 'b3']]);
    expect(f.groups.every((g) => g.name === null)).toBe(true);
    const none = modelFacts(modelInfoOf({ min: [0, 0, 0], max: [10, 10, 10] }, [{ id: '1', transform: at(5, 5, 5) }]))!;
    expect(none).toMatchObject({ source: 'none', groups: [], hasSteps: false });
    expect(modelFacts(null)).toBeNull();
  });

  it('cleans submodel names and leaves the rest unnamed', () => {
    const all = ['10267 - main.ldr', '10267 - christmas-tree', '10267 - toy_train', 'Lorry'];
    expect(spotName('10267 - christmas-tree', all)).toBe('Christmas tree');
    expect(spotName('10267 - toy_train', all)).toBe('Toy train');
    expect(spotName('10267 - main.ldr', all)).toBeNull();
    expect(spotName('Black Lion - Steps 28-53', ['Black Lion - Steps 28-53', 'Red Lion'])).toBe('Black Lion - Steps 28-53');
    expect(spotName('')).toBeNull();
  });
});

describe('shot plans', () => {
  const facts = modelFacts(synthetic())!;
  const purposes: DirectorPurpose[] = ['showcase', 'details', 'architecture', 'build', 'function'];

  it('every plan covers the whole length with cuts, and every shot has an intent and a verification list', () => {
    for (const p of purposes) for (const seconds of [10, 15, 18, 22, 25, 30]) for (const f of [facts, null]) {
      const plan = planShots(f, p, null, '9:16', seconds, { fps: 30 });
      expect(plan.shots[0]!.startFrame).toBe(0);
      plan.shots.forEach((s, i) => {
        if (i) expect(s.startFrame).toBe(plan.shots[i - 1]!.endFrame);
        expect(s.endFrame - s.startFrame).toBeGreaterThanOrEqual(30);
        expect(s.intent).toBeTruthy(); expect(s.verification.length).toBeGreaterThan(0);
        expect(s.transitionOut).toBe('cut');
        expect(validShot(s)).toBe(true);
        if (s.framing === 'detail') { expect(s.overlay).toEqual([]); expect(s.camera.motion).toBe('focus'); }
        // 턴테이블 컷(조립 미리보기)은 컷마다 정한 각도가 아니라 초당 각도 × (컷 길이 − 1프레임) — 영상 내내 같은 빠르기 (./turntable)
        if (s.camera.turntable) expect(s.camera.yawDeltaDeg).toBeCloseTo((DIRECTION_CONFIG.turntable.degPerSecond * (s.endFrame - s.startFrame - 1)) / 30, 6);
        else if (s.camera.motion !== 'dolly') expect(Math.abs(s.camera.yawDeltaDeg)).toBeLessThanOrEqual(35);
      });
      expect(plan.shots.at(-1)!.endFrame).toBe(seconds * 30);
      expect(plan.durationFrames).toBe(seconds * 30);
    }
  });

  it('follows the document recipes at their own length', () => {
    const a = planShots(facts, 'showcase', null, '9:16', 18, { fps: 30 });
    expect(a.recipe).toBe('hero-reveal');
    expect(a.shots.map((s) => [s.intent, s.startFrame / 30, s.endFrame / 30])).toEqual([
      ['hero_hook', 0, 2], ['silhouette', 2, 5], ['detail', 5, 8], ['detail', 8, 11], ['return', 11, 15], ['ending', 15, 18],
    ]);
    expect(a.shots[0]!.overlay).toEqual([]); // 첫 프레임부터 작품 (글자 없이)
    expect(a.shots[5]!.overlay.map((o) => o.binding)).toEqual(['title', 'creator']);
    const d = planShots(facts, 'details', null, '9:16', 15, { fps: 30 });
    expect(d.shots.map((s) => [s.intent, s.startFrame / 30, s.endFrame / 30])).toEqual([['detail', 0, 2], ['detail', 2, 5], ['detail', 5, 8], ['return', 8, 12], ['ending', 12, 15]]);
    // 디테일이 둘뿐인 모델 — 셋째 칸은 빠지고 남은 컷이 같은 비율로 늘어난다
    const two = planShots({ ...facts, groups: facts.groups.slice(0, 2) }, 'details', null, '9:16', 15, { fps: 30 });
    expect(two.shots.map((s) => s.intent)).toEqual(['detail', 'detail', 'return', 'ending']);
    expect(two.spots[2]).toBeNull();
    const e = planShots(facts, 'architecture', 'architectural_gallery', '16:9', 25, { fps: 30 });
    expect(e.shots.map((s) => s.intent)).toEqual(['silhouette', 'elevation', 'detail', 'opposite', 'detail', 'wide', 'ending']);
    expect(e.style).toBe('architectural_gallery');
    for (const r of DIRECTOR_RECIPES) expect(RECIPES[r].beats.reduce((n, b) => n + b.seconds, 0)).toBe(RECIPES[r].seconds);
  });

  it('drops the detail shots when there is nothing to pick and says so', () => {
    for (const p of ['showcase', 'details', 'architecture'] as const) {
      const plan = planShots(null, p, null, '9:16', 18, { fps: 30 });
      expect(plan.shots.some((s) => s.framing === 'detail')).toBe(false);
      expect(plan.notes).toContain('no-detail-spots');
    }
    expect(planShots(null, 'showcase', null, '9:16', 18, { fps: 30 }).shots.map((s) => s.intent)).toEqual(['hero_hook', 'silhouette', 'return', 'ending']);
  });

  it('offers the assembly recipe only with real build steps; function demo falls back to Hero Reveal', () => {
    const noSteps = modelFacts(synthetic({ steps: false }))!;
    const c = planShots(noSteps, 'build', null, '9:16', 22, { fps: 30 });
    expect(c.recipe).toBe('hero-reveal'); expect(c.notes).toContain('build-steps-needed');
    expect(c.shots.some((s) => s.build)).toBe(false);
    const built = buildProjectFromTemplate('assembly-preview', { aspect: '9:16', hasModel: true, model: synthetic({ steps: false }) });
    expect(built.snapshot.templateSlug).toBe('hero-reveal');
    expect(built.notes).toContain('build-steps-needed');
    expect(built.snapshot.scenes.flatMap((sc) => sc.animationTracks)).toEqual([]);
    const yes = buildProjectFromTemplate('assembly-preview', { aspect: '9:16', hasModel: true, model: synthetic() });
    expect(yes.snapshot.templateSlug).toBe('assembly-preview');
    // 숨기기 · 쌓기는 파일에 있는 단계만, 순서대로 (지어내지 않는다)
    const targets = yes.snapshot.scenes.flatMap((sc) => sc.animationTracks.flatMap((a) => a.targetIds));
    expect(new Set(targets)).toEqual(new Set(['step:1', 'step:2', 'step:3', 'step:4']));
    expect(yes.snapshot.scenes.flatMap((sc) => sc.animationTracks).filter((a) => a.kind === 'assemble').every((a) => a.order === 'build-step')).toBe(true);
    const f = planShots(facts, 'function', null, '9:16', 18, { fps: 30 });
    expect(f.recipe).toBe('hero-reveal'); expect(f.notes).toContain('function-demo-unavailable');
  });
});

describe('compiled projects', () => {
  const model = synthetic();
  const ctx = { models: { model } };

  it('validate at every aspect with no safe-zone warnings, no text over the model, and details framed and never clipped', () => {
    for (const slug of DIRECTOR_RECIPES) for (const aspect of MEDIA_ASPECTS) {
      const { snapshot: s } = buildProjectFromTemplate(slug, { aspect, hasModel: true, model, title: 'Rover', creator: 'mira', partCount: 56, dimensions: { length: 20, width: 13, height: 18, unit: 'cm' } });
      const v = validateSnapshot(s); expect(v.ok, `${slug} ${aspect}`).toBe(true);
      expect(checkSnapshot(s).filter((i) => i.code === 'safe-zone'), `${slug} ${aspect}`).toEqual([]);
      expect(textModelOverlaps(s, model.bounds), `${slug} ${aspect}`).toEqual([]);
      expect(s.direction?.shots?.length).toBe(s.scenes.length);
      const safe = safeZoneRect(aspect);
      for (const sc of sortedScenes(s.scenes)) {
        const box = framed(sc, model.bounds);
        for (const lf of [0, Math.floor(sc.durationFrames / 2), sc.durationFrames - 1]) {
          const fs = evaluate(s, sc.startFrame + lf, ctx)!;
          const near = clipPlanes(fs.camera!, model.bounds).near;
          // 조립 컷(턴테이블 · build-step)은 지금까지 놓인 부품에 맞춘다 (build-follow) — 그 부품이 화면 안이고 안전영역을 넘지 않는다. 채우는 비율의 아래 끝은 완성 모델 기준이라 여기서는 보지 않는다
          const placed = placedHull(s, sc, lf, model); if (placed === 'nothing') continue;
          expect(boxInView(fs.camera!, placed ?? box, aspect, near).inView, `${slug} ${aspect} ${sc.name} ${lf}`).toBe(true);
          const fill = fillOf(projectBox(fs.camera!, placed ?? box, aspect)!, safe);
          if (!placed) expect(fill, `${slug} ${aspect} ${sc.name}`).toBeGreaterThanOrEqual(DIRECTION_CONFIG.fill.min - 0.01);
          expect(fill).toBeLessThanOrEqual(DIRECTION_CONFIG.fill.max + 0.01);
          // 카메라는 모델 상자 밖 (디테일도 모델 속으로 들어가지 않는다)
          expect(fs.camera!.position.every((p, k) => p > model.bounds.min[k]! && p < model.bounds.max[k]!), `${slug} ${aspect} ${sc.name}`).toBe(false);
        }
        if (sc.cameraTrack.preset === 'focus') {
          // 디테일 컷에는 글자가 없다
          const fs = evaluate(s, sc.startFrame + 5, ctx)!;
          expect(fs.overlays.filter((o) => o.kind === 'text')).toEqual([]);
        }
      }
    }
  });

  it('the focus camera turns 15–35° and pushes in 5–12% around the detail', () => {
    const s = buildProjectFromTemplate('hero-reveal', { aspect: '16:9', hasModel: true, model }).snapshot;
    const sc = s.scenes.find((x) => x.cameraTrack.preset === 'focus')!;
    const keys = sceneCameraKeys(s, sc, model.bounds);
    const first = cameraAt(keys, 0)!, last = cameraAt(keys, sc.durationFrames - 1)!;
    const az = (p: typeof first) => (Math.atan2(p.position[0] - p.target[0], p.position[2] - p.target[2]) * 180) / Math.PI;
    const turn = Math.abs(((az(last) - az(first) + 540) % 360) - 180);
    expect(turn).toBeGreaterThanOrEqual(15 - 0.5); expect(turn).toBeLessThanOrEqual(35 + 0.5);
    const dist = (p: typeof first) => Math.hypot(...[0, 1, 2].map((k) => p.position[k]! - p.target[k]!));
    const push = dist(first) / dist(last) - 1;
    expect(push).toBeGreaterThanOrEqual(0.05 - 0.01); expect(push).toBeLessThanOrEqual(0.12 + 0.01);
  });

  it('photos only: the same rhythm as photo scenes, no details', () => {
    const { snapshot: s, notes } = buildProjectFromTemplate('hero-reveal', { aspect: '9:16', hasModel: false, photos: ['p1', 'p2'] });
    expect(validateSnapshot(s).ok).toBe(true);
    expect(s.scenes.every((x) => x.kind === 'media')).toBe(true);
    expect(notes).toContain('photo-scenes-instead-of-model');
  });
});

describe('detail spots in Quick Create', () => {
  const model = synthetic(); const facts = modelFacts(model)!;
  const project = () => buildProjectFromTemplate('hero-reveal', { aspect: '9:16', hasModel: true, model, title: 'Rover', creator: 'mira' }).snapshot;
  const starts = (s: ProjectSnapshot) => new Map(s.scenes.map((x) => [x.id, x.startFrame]));

  it('turning a detail off gives its time to the scene before it; turning it on puts it back; undo is one step', () => {
    const s = project(); const slots = detailSlots(s);
    expect(slots.map((x) => [x.spot, x.on])).toEqual([[0, true], [1, true]]);
    const off = must(setSpotOn(s, 0, false, facts));
    expect(off.durationFrames).toBe(s.durationFrames);
    expect(off.scenes).toHaveLength(s.scenes.length - 1);
    expect(off.tracks).toBe(s.tracks); // 글자 시간은 그대로
    const before = starts(s), after = starts(off);
    for (const [id, f] of after) if (id !== 'scene-2') expect(f).toBe(before.get(id)); // 앞 장면(실루엣)만 길어진다
    expect(off.scenes.find((x) => x.id === 'scene-2')!.durationFrames).toBe(180);
    expect(detailSlots(off)[0]!.on).toBe(false);
    expect(validateSnapshot(off).ok).toBe(true);
    const on = must(setSpotOn(off, 0, true, facts));
    expect(on.scenes.map((x) => [x.name, x.durationFrames])).toEqual(s.scenes.map((x) => [x.name, x.durationFrames]));
    expect(validateSnapshot(on).ok).toBe(true);
    let h = createHistory(s, 1); h = commit(h, off); h = undo(h); expect(h.present).toBe(s);
    expect(must(setSpotOn(s, 0, true, facts))).toBe(s);
    expect(setSpotOn(s, 7, false, facts)).toMatchObject({ ok: false, reason: 'not-found' });
  });

  it('swapping a detail rebuilds only that scene and keeps the rest', () => {
    const s = project(); const slot = detailSlots(s)[1]!;
    const other = facts.groups.find((g) => g.key !== groupKey(slot.chosen!.targetIds) && g.key !== groupKey(detailSlots(s)[0]!.chosen!.targetIds))!;
    const x = must(swapSpot(s, 1, other.key, facts));
    const sc = x.scenes.find((y) => y.id === slot.sceneId)!;
    expect(sc.cameraTrack.options.focus!.targetIds).toEqual(other.targetIds);
    expect(sc.name).toBe(other.name);
    expect(x.direction!.poi![1]).toEqual({ targetIds: other.targetIds, name: other.name });
    for (const y of x.scenes) if (y.id !== slot.sceneId) expect(y).toBe(s.scenes.find((z) => z.id === y.id));
    expect(validateSnapshot(x).ok).toBe(true);
    expect(swapSpot(s, 1, 'nope', facts)).toMatchObject({ ok: false });
  });

  it('switching templates keeps the chosen front and replaces the plan; old snapshots stay valid', () => {
    const s = must(setFrontYaw(project(), 90));
    expect(s.direction).toMatchObject({ frontYawDeg: 90, shots: expect.any(Array), poi: expect.any(Array) });
    const classic = applyTemplate(s, 'cinematic-reveal', 'keep-content', { model }).snapshot;
    expect(classic.direction).toEqual({ frontYawDeg: 90 });
    const back = applyTemplate(classic, 'hero-reveal', 'keep-content', { model, tour: { closeFirst: true } }).snapshot; // 모델 투어 "Start with a close-up" (예전 Detail Shorts)
    expect(back.direction?.frontYawDeg).toBe(90); expect(back.direction?.shots?.[0]?.intent).toBe('detail');
    // 연출 필드가 없는 예전 스냅샷 · 계획만 없는 것 · 잘못된 계획
    const old = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true }).snapshot;
    expect(old.direction).toBeUndefined();
    expect(migrateSnapshot(old)).toBe(old);
    expect(validateSnapshot({ ...old, direction: { frontYawDeg: null } }).ok).toBe(true);
    expect(validateSnapshot({ ...s, direction: { ...s.direction!, shots: [{ id: 'x' }] } }).ok).toBe(false);
    expect(validateSnapshot({ ...s, direction: { ...s.direction!, poi: [{ targetIds: [], name: null }] } }).ok).toBe(false);
    const bad = { ...s, scenes: s.scenes.map((x) => (x.cameraTrack.preset === 'focus' ? { ...x, cameraTrack: { ...x.cameraTrack, options: { ...x.cameraTrack.options, focus: { targetIds: ['a'], box: { min: [1, 1, 1], max: [0, 0, 0] }, yawDeg: null } } } } : x)) };
    expect(validateSnapshot(bad).ok).toBe(false);
  });
});

// ── 시드의 Gingerbread House (실제 parts.json · analysis.json) ──
const repo = resolve(import.meta.dirname, '../../..');
const bin = process.env.LITOR_PACK_BIN ?? resolve(repo, '../litor/target/release/litor-pack');
const ldraw = process.env.LDRAW_DIR ?? join(homedir(), 'ldraw');
const mpd = join(repo, 'apps/worker/seed/samples/gingerbread-house-10267.mpd');
describe.skipIf(!existsSync(bin) || !existsSync(ldraw))('the seeded Gingerbread House', () => {
  let info: ModelInfo | null = null;
  const gingerbread = () => {
    if (info) return info;
    const out = mkdtempSync(join(tmpdir(), 'lefa-gb-'));
    execFileSync(bin, [mpd, '-o', out, '--ldraw', ldraw], { stdio: 'ignore' });
    const read = (f: string) => JSON.parse(readFileSync(join(out, f), 'utf8'));
    const parts = read('parts.json');
    info = modelInfoOf(read('manifest.json').model.bounds, parts.instances, { colors: parts.colors, parts: parts.parts, submodels: parts.submodels, visibility: read('analysis.json').visibility?.instances ?? null });
    return info;
  };

  it('picks named, visible, separate details from its submodels', { timeout: 60_000 }, () => {
    const f = modelFacts(gingerbread())!;
    expect(f.source).toBe('submodel'); expect(f.hasSteps).toBe(true);
    const spots = pickSpots(f, 3);
    expect(spots).toHaveLength(3);
    expect(spots.every((g) => !!g.name && g.scores.outer >= DIRECTOR_CONFIG.candidate.minVisibility)).toBe(true);
    expect(spots.map((g) => g.key)).not.toContain('submodel:1'); // 집 전체는 디테일이 아니다
    expect(spots.slice(0, 2).map((g) => g.name)).toEqual(['Lorry', 'Train']);
  });

  it('builds every director template at every aspect: valid, no safe-zone warnings, no text over the model, details framed', { timeout: 60_000 }, () => {
    const m = gingerbread(); const ctx = { models: { model: m } };
    for (const slug of DIRECTOR_RECIPES) for (const aspect of MEDIA_ASPECTS) {
      const s = buildProjectFromTemplate(slug, { aspect, hasModel: true, model: m, title: 'Gingerbread House', creator: 'Orion Pobursky', partCount: 1461 }).snapshot;
      expect(validateSnapshot(s).ok, `${slug} ${aspect}`).toBe(true);
      expect(checkSnapshot(s).filter((i) => i.code === 'safe-zone')).toEqual([]);
      expect(textModelOverlaps(s, m.bounds)).toEqual([]);
      const safe = safeZoneRect(aspect);
      for (const sc of s.scenes) {
        const box = framed(sc, m.bounds);
        for (const lf of [0, sc.durationFrames - 1]) {
          const fs = evaluate(s, sc.startFrame + lf, ctx)!;
          const placed = placedHull(s, sc, lf, m); if (placed === 'nothing') continue; // 조립 컷은 놓인 부품에 맞춘다 (build-follow)
          expect(boxInView(fs.camera!, placed ?? box, aspect, fs.camera!.near).inView, `${slug} ${aspect} ${sc.name}`).toBe(true);
          if (!placed) expect(fillOf(projectBox(fs.camera!, box, aspect)!, safe)).toBeGreaterThanOrEqual(DIRECTION_CONFIG.fill.min - 0.01);
        }
      }
    }
  });
});

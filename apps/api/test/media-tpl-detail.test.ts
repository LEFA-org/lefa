// Media Lab 템플릿 개편 S12 (순수): Detail Edit — 9초 · 컷 8개 · 컷 경계가 박자 격자 위 · 0.5초 최소 장면 · 전환은 Whip Pan(push) 하나 · 끝 프레임이 첫 프레임으로 이어짐(이음새) ·
// 글자 줄은 기본 숨김 · 위에서 내려오는 카메라(Descent) · Mood · Feel · 사진만 프로젝트 · 최소 장면 길이 0.5초 전역 변경의 영향
import { describe, expect, it } from 'vitest';
import { DETAIL_CONFIG, DETAIL_SLUG } from '../src/lib/media-detail-config';
import { LOOP_CONFIG } from '../src/lib/media-loop-config';
import {
  MEDIA_TEMPLATES, SCENE_LIMITS, applyTemplate, audioEvents, beatGridFrames, buildProjectFromTemplate, cameraAt, detailPlan, evaluate, findTemplate, listedTemplates,
  editMinSceneFrames, modelInfoOf, projectBox, sceneCameraKeys, sfxSettingOf, sortedScenes, templateMetaOf, validateSnapshot, withDetailCamera,
  type ModelInfo, type ModelInstanceInfo, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { applyAtmosphere, applyFeel } from '../src/lib/media-scene/look-motion';
import { loopSeam } from '../src/lib/media-scene/loop';
import { runQualityCheck } from '../src/lib/media-scene/quality';
import { previewTemplateSwitchStyled } from '../src/lib/media-scene/style';

const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
/** 합성 모델 (mm): 가로로 긴 몸통 · 위 탑 · 앞 바퀴 · 옆 손잡이 (media-tpl-cinematic과 같은 모양) */
function synthetic(o: { submodels?: boolean; few?: boolean } = {}): ModelInfo {
  const list: ModelInstanceInfo[] = [];
  const add = (n: number, sub: number, p: (i: number) => [number, number, number]) => { for (let i = 0; i < n; i++) list.push({ id: String(list.length), submodel: o.submodels === false ? null : sub, color: 71, part: 0, step: o.submodels === false ? null : 1, transform: at(...p(i)) }); };
  if (o.few) { add(3, 1, (i) => [-100 + i * 100, 10, 0]); return modelInfoOf({ min: [-110, 0, -20], max: [110, 40, 20] }, list); }
  add(96, 1, (i) => [-140 + (i % 12) * 25, 10 + Math.floor(i / 48) * 20, -40 + (Math.floor(i / 12) % 4) * 25]);
  add(12, 2, (i) => [0, 60 + i * 8, 0]);
  add(8, 3, (i) => [-150 + (i % 2) * 300, 5, 70 + (i % 4) * 2]);
  add(6, 5, (i) => [150, 70, -55 + i * 4]);
  return modelInfoOf({ min: [-150, 0, -60], max: [160, 160, 80] }, list, o.submodels === false ? {} : { submodels: [{ id: 1, name: 'body' }, { id: 2, name: 'tower' }, { id: 3, name: 'wheel' }, { id: 5, name: 'handle' }] });
}
const MODELS: Record<string, ModelInfo> = { 'with submodels': synthetic(), 'no submodels or steps': synthetic({ submodels: false }), 'few parts': synthetic({ few: true }) };
const ASPECTS = ['9:16', '4:5', '1:1', '16:9'] as const;
const FPS = [24, 25, 30, 60] as const;
type Opts = { model?: ModelInfo | null; aspect?: (typeof ASPECTS)[number]; fps?: number; atmosphere?: string; feel?: string; title?: string | null };
const build = (o: Opts = {}): { snapshot: ProjectSnapshot; ctx: { models: Record<string, ModelInfo> } } => {
  const model = o.model === undefined ? MODELS['with submodels']! : o.model;
  return { snapshot: buildProjectFromTemplate(DETAIL_SLUG, { aspect: o.aspect ?? '9:16', ...(o.fps ? { fps: o.fps } : {}), hasModel: true, modelAssetId: 'm', title: o.title === undefined ? 'Gingerbread House' : o.title ?? undefined, creator: 'Orion', partCount: 122, ...(model ? { model } : {}) }).snapshot, ctx: { models: model ? { m: model } : {} } };
};
const ROLES = ['Hook', 'Detail', 'Side pass', 'Descent', 'Reveal', 'Loop back'];

describe('Detail Edit: the template', () => {
  it('is a 9 s showcase with six summarized cuts, no variants, Midnight · Balanced by default, sound on, and skips the rhythm and ending checks', () => {
    const t = findTemplate(DETAIL_SLUG)!; const meta = templateMetaOf(t);
    expect(t.name).toBe('Detail Edit'); expect(t.durationS).toBe(9); expect(t.durationS).toBe(DETAIL_CONFIG.seconds.total);
    expect(t.scenes.map((x) => x.name)).toEqual(['Hook', 'Close-up cuts', 'Side pass', 'Descent', 'Reveal', 'Loop back']);
    expect(t.scenes.reduce((a, x) => a + x.seconds, 0)).toBeCloseTo(9, 6);
    expect(meta.variants).toEqual([]); expect(meta.defaults).toEqual({ atmosphere: 'midnight', feel: 'balanced' });
    expect(meta.skipChecks).toEqual(['rhythm', 'ending']); expect(meta.outroDefault).toBe('on'); expect(meta.loop).toBe(false); // 엔딩 크레딧은 전역 기본(켬) — 루프 템플릿이 아니다
    expect(t.needs.filter((n) => !n.optional).map((n) => n.kind)).toEqual(['model']);
    expect(t.listed).toBe('v3'); expect(t.purpose).toBe('showcase');
  });

  it('is on the list only when the V3 switch is on; with it off the list is exactly the old one', () => {
    expect(listedTemplates({ v3: true }).map((x) => x.slug)).toContain(DETAIL_SLUG);
    const off = listedTemplates({ v3: false }).map((x) => x.slug);
    expect(off).not.toContain(DETAIL_SLUG); expect(off).toEqual(MEDIA_TEMPLATES.filter((x) => x.listed !== 'v3' && x.listed !== 'asm').map((x) => x.slug));
  });

  it('builds without model info (the gallery card) and with photos only it makes photo scenes like the other 3D templates', () => {
    const noInfo = build({ model: null }).snapshot;
    expect(validateSnapshot(noInfo).ok).toBe(true); expect(noInfo.templateSlug).toBe(DETAIL_SLUG); expect(sortedScenes(noInfo.scenes)).toHaveLength(8);
    const none = buildProjectFromTemplate(DETAIL_SLUG, { aspect: '9:16', hasModel: false, photos: ['p1', 'p2'], title: 'x' }).snapshot;
    expect(none.templateSlug).toBe(DETAIL_SLUG); expect(validateSnapshot(none).ok).toBe(true); expect(none.scenes.every((sc) => sc.kind === 'media')).toBe(true);
  });
});

describe('Detail Edit: scenes, length and the beat grid', () => {
  for (const [name, model] of Object.entries(MODELS)) for (const aspect of ASPECTS) {
    it(`${name} · ${aspect}: 9 s, validates, eight cuts in order, and no cut is below the 0.5 s minimum`, () => {
      const { snapshot: s } = build({ model, aspect });
      expect(validateSnapshot(JSON.parse(JSON.stringify(s))).ok).toBe(true);
      expect(s.durationFrames).toBe(9 * s.fps); expect(s.templateSlug).toBe(DETAIL_SLUG);
      const sc = sortedScenes(s.scenes);
      expect(sc.map((x) => (x.name.startsWith('Detail') || !ROLES.includes(x.name) ? 'Detail' : x.name))).toEqual(['Hook', 'Detail', 'Detail', 'Detail', 'Side pass', 'Descent', 'Reveal', 'Loop back']);
      expect(sc.reduce((a, x) => a + x.durationFrames, 0)).toBe(s.durationFrames);
      sc.reduce((end, x) => { expect(x.startFrame).toBe(end); return end + x.durationFrames; }, 0);
      expect(sc.length, 'cuts').toBeGreaterThanOrEqual(5); // 서브모델 · 단계가 없는 모델에서도 컷이 5개 이상 (계약서)
      for (const x of sc) { expect(x.durationFrames).toBeGreaterThanOrEqual(editMinSceneFrames(s.fps)); expect(x.durationFrames / s.fps).toBeGreaterThanOrEqual(SCENE_LIMITS.minSceneSeconds - 1e-9); }
      expect(sc.every((x) => x.kind === 'model' && x.animationTracks.length === 0)).toBe(true); // 모델은 가만히 — 카메라만 움직인다
    });
  }

  it('puts every cut boundary on the beat grid (120 BPM, two steps a beat = 0.25 s) at every frame rate, and the lengths are the planned ones at 30 fps', () => {
    for (const fps of FPS) {
      const grid = beatGridFrames(fps); expect(grid).toBeCloseTo(fps * 0.25, 9);
      const plan = detailPlan(9 * fps, fps); let end = 0;
      for (const p of plan.slice(0, -1)) { end += p.frames; expect(Math.abs(end / grid - Math.round(end / grid)) * grid, `fps ${fps} end ${end}`).toBeLessThan(0.5 + 1e-9); } // 반올림 오차(프레임 한 칸 미만)
      expect(plan.reduce((a, p) => a + p.frames, 0)).toBe(9 * fps);
    }
    // 30fps에서 0.25초 = 7.5프레임이라 컷 경계가 반 프레임 반올림된다 — 계획한 길이에서 한 프레임 안
    const planned = [['hook', 0.5], ['detail', 0.75], ['detail', 0.75], ['detail', 0.75], ['side', 1.5], ['descent', 1.5], ['reveal', 2.25], ['link', 1]] as const;
    const got = detailPlan(270, 30);
    expect(got.map((p) => p.role)).toEqual(planned.map((p) => p[0]));
    got.forEach((p, i) => expect(Math.abs(p.frames - planned[i]![1] * 30), p.role).toBeLessThanOrEqual(1));
    expect(detailPlan(216, 24).map((p) => p.frames)).toEqual([12, 18, 18, 18, 36, 36, 54, 24]); // 24fps는 격자가 정수(6프레임)라 딱 맞는다
    // 박자를 바꾸면 컷 경계가 따라간다 (설정 하나)
    expect(detailPlan(270, 30, 3, beatGridFrames(30, 90, 2)).map((p) => p.frames)).not.toEqual(detailPlan(270, 30).map((p) => p.frames));
  });

  it('keeps every cut at or above the minimum even when the grid is coarse or the video is short', () => {
    for (const total of [60, 90, 150, 270, 600]) for (const grid of [3, 7.5, 15, 45]) {
      const plan = detailPlan(total, 30, 3, grid); expect(plan.reduce((a, p) => a + p.frames, 0), `${total}/${grid}`).toBe(total);
      if (total >= plan.length * 15) for (const p of plan) expect(p.frames, `${total}/${grid} ${p.role}`).toBeGreaterThanOrEqual(15);
    }
    expect(detailPlan(270, 30, 0).filter((p) => p.role === 'detail')).toHaveLength(0);
  });

  it('uses one transition only: Whip Pan (push, always the same way) into every cut but the first and the last, and a plain cut into Loop back', () => {
    for (const fps of FPS) {
      const sc = sortedScenes(build({ fps }).snapshot.scenes);
      const kinds = sc.map((x) => (x.transition as { kind?: string }).kind ?? x.transition.type);
      expect(kinds).toEqual(['cut', 'push', 'push', 'push', 'push', 'push', 'push', 'cut']);
      for (const x of sc.slice(1, -1)) { expect((x.transition as { dir?: string }).dir).toBe('left'); expect(x.transition.durationFrames).toBeGreaterThan(0); expect(x.transition.durationFrames * 2).toBeLessThanOrEqual(Math.min(x.durationFrames, sc[sc.indexOf(x) - 1]!.durationFrames)); }
    }
  });

  it('is always eight cuts even when no close-up candidate exists (the cut falls back to moving in on the whole model)', () => {
    const none = modelInfoOf({ min: [-10, 0, -10], max: [10, 10, 10] }, [{ id: '0', submodel: null, color: 71, part: 0, step: null, transform: at(0, 5, 0) }]);
    const s = build({ model: none }).snapshot; expect(validateSnapshot(s).ok).toBe(true); expect(sortedScenes(s.scenes)).toHaveLength(8);
  });
});

describe('Detail Edit: the loop seam', () => {
  for (const [name, model] of Object.entries(MODELS)) for (const aspect of ASPECTS) {
    it(`${name} · ${aspect}: the last frame leads into the first like any other frame step`, () => {
      const { snapshot: s, ctx } = build({ model, aspect });
      const seam = loopSeam(s, ctx)!;
      expect(seam.ok, `ratio ${seam.ratio.toFixed(2)} (max ${LOOP_CONFIG.seamMaxRatio})`).toBe(true);
    });
  }

  it('Hook and Loop back are baked at the same distance and height and turn the same way at the same speed, so the next frame after the last is one ordinary step from the first', () => {
    const { snapshot: s } = build(); const sc = sortedScenes(s.scenes); const hook = sc[0]!; const link = sc[sc.length - 1]!;
    const az = (p: { position: number[]; target: number[] }) => { const v = [0, 1, 2].map((k) => p.position[k]! - p.target[k]!); return (Math.atan2(v[0]!, v[2]!) * 180) / Math.PI; };
    const dist = (p: { position: number[]; target: number[] }) => Math.hypot(...[0, 1, 2].map((k) => p.position[k]! - p.target[k]!));
    const h = (f: number) => cameraAt(hook.cameraTrack.keyframes, f)!; const l = (f: number) => cameraAt(link.cameraTrack.keyframes, f)!;
    expect(hook.cameraTrack.keyframes).toHaveLength(hook.durationFrames); expect(link.cameraTrack.keyframes).toHaveLength(link.durationFrames);
    const step = DETAIL_CONFIG.loopDegPerSec / s.fps;
    expect(az(h(0)) - az(h(1))).toBeCloseTo(step, 4); expect(az(l(0)) - az(l(1))).toBeCloseTo(step, 4); // 같은 쪽 · 같은 속도
    expect(az(l(link.durationFrames - 1)) - az(h(0))).toBeCloseTo(step, 4); // 마지막 프레임 → 첫 프레임 = 한 칸
    expect(dist(l(link.durationFrames - 1))).toBeCloseTo(dist(h(0)), 4);
    expect(cameraAt(hook.cameraTrack.keyframes, hook.durationFrames - 1)!.fov).toBe(cameraAt(link.cameraTrack.keyframes, 0)!.fov);
  });

  it('keeps the Hook and Loop back loop-shaped even when Feel is changed (they are baked, so Feel does not scale their turn)', () => {
    const { snapshot: s, ctx } = build(); const bold = applyFeel(s, 'bold'); expect(bold.ok).toBe(true); if (!bold.ok) return;
    expect(loopSeam(bold.snapshot, ctx)!.ok).toBe(true);
  });
});

describe('Detail Edit: text is hidden by default', () => {
  it('has the work name, creator and part count only on hidden text lines inside the Reveal, and no link line anywhere', () => {
    const { snapshot: s } = build(); const reveal = sortedScenes(s.scenes).find((x) => x.name === 'Reveal')!;
    const textTracks = s.tracks.filter((t) => t.type === 'text');
    expect(textTracks.length).toBeGreaterThan(0); expect(textTracks.every((t) => t.hidden)).toBe(true);
    const clips = textTracks.flatMap((t) => t.clips);
    expect(clips.map((c) => c.text!.binding).sort()).toEqual(['creator', 'part-count', 'title']);
    for (const c of clips) { expect(c.startFrame).toBeGreaterThanOrEqual(reveal.startFrame); expect(c.startFrame + c.durationFrames).toBeLessThanOrEqual(reveal.startFrame + reveal.durationFrames); }
    expect(s.tracks.some((t) => t.id === 'track-text-cta' || t.clips.some((c) => c.text?.binding === 'work-link'))).toBe(false);
  });

  it('the quality check has nothing to say about text (no text rule fires; the ending and rhythm checks are off for this template)', () => {
    const { snapshot: s } = build();
    const r = runQualityCheck({ snapshot: s, aspect: '9:16', bounds: MODELS['with submodels']!.bounds });
    expect(r.items.filter((i) => i.rule.startsWith('text_') || i.rule === 'title_long' || i.rule === 'ending' || i.rule === 'rhythm')).toEqual([]);
    // 숨긴 줄을 켜도 Reveal 안이라 글자 점검에 걸리지 않는다 (제목 · 만든 이 · 부품 수)
    const shown: ProjectSnapshot = { ...s, tracks: s.tracks.map((t) => (t.type === 'text' ? { ...t, hidden: false } : t)) };
    const r2 = runQualityCheck({ snapshot: shown, aspect: '9:16', bounds: MODELS['with submodels']!.bounds });
    expect(r2.items.filter((i) => i.rule === 'ending' || i.rule === 'rhythm')).toEqual([]);
  });
});

describe('Detail Edit: camera', () => {
  for (const [name, model] of Object.entries(MODELS)) for (const aspect of ASPECTS) {
    it(`${name} · ${aspect}: the model stays in the picture in every cut (full shots show all of it, close-ups keep their target in view)`, () => {
      const { snapshot: s, ctx } = build({ model, aspect });
      for (const sc of sortedScenes(s.scenes)) {
        const focus = sc.cameraTrack.options.focus;
        for (const k of [0, Math.floor(sc.durationFrames / 2), sc.durationFrames - 1]) {
          const cam = evaluate(s, sc.startFrame + k, ctx)!.camera!;
          const box = projectBox(cam, focus?.box ?? model.bounds, aspect);
          expect(box, `${sc.name} frame ${k}: behind the camera`).not.toBeNull();
          expect(box!.x + box!.w / 2, `${sc.name} ${k} centre x`).toBeGreaterThan(0); expect(box!.x + box!.w / 2).toBeLessThan(1);
          expect(box!.y + box!.h / 2, `${sc.name} ${k} centre y`).toBeGreaterThan(0); expect(box!.y + box!.h / 2).toBeLessThan(1);
          if (!focus) { expect(box!.w, `${sc.name} ${k} cropped on the sides`).toBeLessThanOrEqual(1.02); expect(box!.h, `${sc.name} ${k} cropped`).toBeLessThanOrEqual(1.02); }
        }
      }
    });
  }

  it('Descent drops from almost straight above to the Reveal’s view and ends exactly on the Reveal’s first pose', () => {
    for (const aspect of ASPECTS) {
      const { snapshot: s } = build({ aspect }); const sc = sortedScenes(s.scenes); const i = sc.findIndex((x) => x.name === 'Descent');
      const d = sc[i]!; const bounds = MODELS['with submodels']!.bounds;
      expect(d.cameraTrack.keyframes.length).toBeGreaterThan(3);
      const elOf = (p: { position: number[]; target: number[] }) => { const v = [0, 1, 2].map((k) => p.position[k]! - p.target[k]!); return (Math.asin(v[1]! / Math.hypot(...v)) * 180) / Math.PI; };
      const first = cameraAt(d.cameraTrack.keyframes, 0)!; const end = cameraAt(d.cameraTrack.keyframes, d.durationFrames - 1)!;
      expect(elOf(first)).toBeGreaterThan(65); expect(elOf(end)).toBeLessThan(25);
      const elevations = Array.from({ length: d.durationFrames }, (_, f) => elOf(cameraAt(d.cameraTrack.keyframes, f)!));
      for (let f = 1; f < elevations.length; f++) expect(elevations[f]!, `frame ${f}`).toBeLessThanOrEqual(elevations[f - 1]! + 0.5); // 내려오기만 한다
      const next = cameraAt(sceneCameraKeys(s, sc[i + 1]!, bounds), 0)!;
      for (let k = 0; k < 3; k++) { expect(end.position[k]!).toBeCloseTo(next.position[k]!, 6); expect(end.target[k]!).toBeCloseTo(next.target[k]!, 6); }
    }
  });

  it('keeps every cut a preset when there is no model information (no baked keys)', () => {
    const s = build({ model: null }).snapshot; const sc = sortedScenes(s.scenes);
    expect(sc.every((x) => x.cameraTrack.keyframes.length === 0)).toBe(true); expect(withDetailCamera(s, null)).toBe(s);
  });
});

describe('Detail Edit: Mood, Feel and sound', () => {
  it('starts with the Midnight look on every cut and the same light everywhere (no light jump)', () => {
    const { snapshot: s } = build(); const lights = sortedScenes(s.scenes).map((x) => JSON.stringify(x.environment));
    expect(new Set(lights).size).toBe(1); expect(s.direction).toBeUndefined();
    const r = runQualityCheck({ snapshot: s, aspect: '9:16', bounds: MODELS['with submodels']!.bounds });
    expect(r.items.filter((i) => i.rule === 'lighting_jump' || i.rule === 'model_clipped')).toEqual([]);
  });

  it('Mood repaints the background and light of every cut (Pure · Motorsport) and is stored; going back to the default restores Midnight', () => {
    const { snapshot: s } = build();
    const bg = (x: ProjectSnapshot) => new Set(sortedScenes(x.scenes).map((c) => c.environment.background));
    const pure = applyAtmosphere(s, 'pure'); const race = applyAtmosphere(s, 'motorsport');
    expect(pure.ok && race.ok).toBe(true); if (!pure.ok || !race.ok) return;
    expect([...bg(pure.snapshot)]).toEqual(['studio_light']); expect(pure.snapshot.direction?.atmosphere).toBe('pure');
    expect([...bg(race.snapshot)]).toEqual(['brick_red']); expect(new Set(sortedScenes(race.snapshot.scenes).map((c) => c.environment.lighting.preset))).toEqual(new Set(['dramatic']));
    const back = applyAtmosphere(pure.snapshot, null); expect(back.ok && [...bg(back.snapshot)]).toEqual(['studio_dark']);
  });

  it('Feel scales the turn of the preset cuts (Calm smaller, Bold bigger), leaves the baked Descent alone, and stays valid', () => {
    const { snapshot: s } = build(); const turn = (x: ProjectSnapshot, name: string) => Math.abs(sortedScenes(x.scenes).find((c) => c.name === name)!.cameraTrack.options.turnDeg);
    const calm = applyFeel(s, 'calm'); const bold = applyFeel(s, 'bold'); expect(calm.ok && bold.ok).toBe(true); if (!calm.ok || !bold.ok) return;
    expect(turn(calm.snapshot, 'Side pass')).toBeLessThan(turn(s, 'Side pass')); expect(turn(bold.snapshot, 'Side pass')).toBeGreaterThan(turn(s, 'Side pass'));
    expect(sortedScenes(bold.snapshot.scenes).find((c) => c.name === 'Descent')!.cameraTrack.keyframes).toEqual(sortedScenes(s.scenes).find((c) => c.name === 'Descent')!.cameraTrack.keyframes);
    expect(validateSnapshot(calm.snapshot).ok && validateSnapshot(bold.snapshot).ok).toBe(true);
  });

  it('starts with sound off (owner decision 2026-12-18); when it is turned on there is a whoosh on each Whip Pan and no impact', () => {
    const { snapshot: off, ctx } = build();
    expect(sfxSettingOf(off).on).toBe(false);
    expect(audioEvents(off, ctx)).toEqual([]);
    const s = { ...off, direction: { ...(off.direction ?? { frontYawDeg: null }), sfx: { on: true, volume: 0.5 } } };
    const ev = audioEvents(s, ctx); expect(ev.filter((e) => e.kind === 'whoosh').length).toBeGreaterThanOrEqual(1); expect(ev.some((e) => e.kind === 'impact')).toBe(false);
    expect(audioEvents({ ...s, direction: { ...(s.direction ?? { frontYawDeg: null }), sfx: { on: false, volume: 0.5 } } }, ctx)).toEqual([]);
  });
});

describe('Detail Edit: switching templates and the global 0.5 s minimum', () => {
  it('rebuilds to a fixed 9 s from any other template and back, keeping a person’s music and work info, and stays valid', () => {
    const { snapshot: s } = build();
    const toTour = previewTemplateSwitchStyled(s, 'hero-reveal', { model: MODELS['with submodels']! }).snapshot;
    expect(validateSnapshot(toTour).ok).toBe(true);
    const back = applyTemplate(toTour, DETAIL_SLUG, 'keep-content', { model: MODELS['with submodels']! }).snapshot;
    expect(validateSnapshot(back).ok).toBe(true); expect(back.templateSlug).toBe(DETAIL_SLUG); expect(back.durationFrames).toBe(9 * back.fps);
    expect(back.work.title).toBe('Gingerbread House'); expect(sortedScenes(back.scenes)).toHaveLength(8);
    for (const t of back.tracks.filter((x) => x.type === 'text')) expect(t.hidden).toBe(true);
  });

  it('the global minimum scene length is 0.5 s: a 0.5 s scene validates and a shorter one is rejected', () => {
    expect(SCENE_LIMITS.minSceneSeconds).toBe(0.5);
    const { snapshot: s } = build({ fps: 30 });
    const sc = sortedScenes(s.scenes);
    // 두 장면을 0.5초(15프레임)로 줄이고 그만큼 마지막 장면을 늘린다
    const cut = (len: number): ProjectSnapshot => {
      let start = 0; const scenes = sc.map((x, i) => { const d = i === 0 ? len : i === sc.length - 1 ? x.durationFrames + (sc[0]!.durationFrames - len) : x.durationFrames; const out = { ...x, startFrame: start, durationFrames: d }; start += d; return out; });
      return { ...s, scenes, tracks: s.tracks.map((t) => (t.type === 'text' ? { ...t, clips: [] } : t)) };
    };
    expect(validateSnapshot(cut(15)).ok).toBe(true); expect(validateSnapshot(cut(14)).ok).toBe(false);
  });
});

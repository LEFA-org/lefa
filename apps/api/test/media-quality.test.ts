// 품질 점검과 자동 고침 (계획 3.4 · 문서 8장 — media-scene/quality): 규칙마다 통과 · 실패 스냅샷, 점수 계산, 고친 스냅샷은 검증을 통과하고 그 항목이 사라진다,
// "Fix all"은 되돌리기 한 단계, 표본 프레임의 픽셀 판단, 화면 문구는 ko · ja에 있다 (순수, DB 없음)
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { CHECK_CONFIG } from '../src/lib/media-direction-config';
import {
  MEDIA_ASPECTS, MEDIA_TEMPLATES, buildProjectFromTemplate, commit, createClip, createHistory, createScene, createTrack, emptySnapshot, layoutScenes, sortedScenes, undo, validateSnapshot,
  withSilhouette, type Bounds, type Clip, type ProjectSnapshot, type Scene,
} from '../src/lib/media-scene';
import {
  BACKGROUND_STOPS, CATEGORY_LABEL, QUALITY_RULES, applyQualityFix, contrastRatio, fixAllQuality, isBlankPixels, isCallToAction, modelEdges, qualityScore, readingSeconds, runQualityCheck,
  sampleFramePlan, unverifiedClaims, type QualityInput, type QualityItem, type QualityRule,
} from '../src/lib/media-scene/quality';
import { runExportChecks, checkInput } from '../src/lib/media-export';
import { skippedChecksOf } from '../src/lib/media-scene/templates';

const B: Bounds = { min: [-156, 0, -105.5], max: [156, 243, 105.5] };
const seen: QualityItem[] = [];
const check = (s: ProjectSnapshot, more: Partial<QualityInput> = {}) => { const r = runQualityCheck({ snapshot: s, aspect: s.aspect, bounds: B, ...more }); seen.push(...r.items); return r; };
const rules = (s: ProjectSnapshot, more: Partial<QualityInput> = {}) => check(s, more).items.map((x) => x.rule);
const ids = (s: ProjectSnapshot, more: Partial<QualityInput> = {}) => check(s, more).items.map((x) => x.id);
const valid = (s: ProjectSnapshot) => { const v = validateSnapshot(s); if (!v.ok) throw new Error(JSON.stringify(v.issues.slice(0, 3))); return v.snapshot; };
const fixed = (s: ProjectSnapshot, it: QualityItem, aspect = s.aspect) => { const r = applyQualityFix(s, it.fix!, { aspect, bounds: B }); if (!r.ok) throw new Error(r.reason); return valid(r.snapshot); };
const build = (slug: (typeof MEDIA_TEMPLATES)[number]['slug'] = 'cinematic-reveal', aspect: (typeof MEDIA_ASPECTS)[number] = '9:16', o: Record<string, unknown> = {}) =>
  buildProjectFromTemplate(slug, { aspect, hasModel: true, hasBuildSteps: true, title: 'Gingerbread House', creator: 'Orion Pobursky', partCount: 1234, durationS: 20, cta: 'Instructions on Lefa', ...o }).snapshot;
/** 트랙의 클립 하나를 바꾼다 */
const patchClip = (s: ProjectSnapshot, id: string, p: Partial<Clip>): ProjectSnapshot => ({ ...s, tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === id ? { ...c, ...p } : c)) })) });
const patchScene = (s: ProjectSnapshot, i: number, p: Partial<Scene>): ProjectSnapshot => { const id = sortedScenes(s.scenes)[i]!.id; return { ...s, scenes: s.scenes.map((x) => (x.id === id ? { ...x, ...p } : x)) }; };
const title1 = (s: ProjectSnapshot) => s.tracks.find((t) => t.id === 'track-text-title')!.clips[0]!;
/** 모델 장면 하나 (옛 경계구 프레이밍) + 글자 트랙 */
function oneScene(aspect: (typeof MEDIA_ASPECTS)[number], clips: Clip[], seconds = 5): ProjectSnapshot {
  const s = emptySnapshot({ aspect, seconds, work: { title: 'Gingerbread House', partCount: 61 } });
  return { ...s, assets: [{ id: 'model', kind: 'model' }], scenes: s.scenes.map((sc) => ({ ...sc, assetRefs: ['model'] })), tracks: [createTrack({ id: 'tt', type: 'text', name: 'Title', clips })] };
}
const text = (id: string, p: Partial<Clip>): Clip => createClip({ id, type: 'text', startFrame: 0, durationFrames: 120, box: { x: 0.1, y: 0.05, w: 0.5, h: 0.08 },
  text: { binding: 'custom', content: 'Hello' }, textStyle: { size: 48, weight: 700, color: '#ffffff', align: 'left' }, ...p });

describe('fresh template projects', () => {
  it('a new project has no rework items at any aspect and scores at least the pass mark of the checkable points', () => {
    for (const t of MEDIA_TEMPLATES) for (const aspect of MEDIA_ASPECTS) {
      const r = check(build(t.slug, aspect));
      expect(r.items.filter((x) => x.severity === 'rework'), `${t.slug} ${aspect}`).toEqual([]);
      // 점검을 건너뛰는 템플릿(checks.skip — Exploded View의 리듬, Infinite Loop의 엔딩 · 리듬)은 그 묶음이 점수에서 빠진다
      if (skippedChecksOf(t.slug).length) expect(r.score.possible, `${t.slug} ${aspect}`).toBeLessThan(100); else expect(r.score.possible).toBe(100);
      expect(r.score.points).toBeGreaterThanOrEqual(CHECK_CONFIG.passMark);
      expect(r.notChecked).toEqual(['blank_frame']);
    }
  });
  it('the same input gives the same report (computed, never stored)', () => {
    const s = build(); expect(check(s)).toEqual(check(s));
  });
});

describe('rules', () => {
  it('model clipped: a hand-keyed camera inside the shot is rework; "move the camera back" fixes it and the snapshot validates', () => {
    const s = build('cinematic-reveal', '16:9'); const sc = sortedScenes(s.scenes)[1]!;
    const close = { position: [0, 120, 260] as [number, number, number], target: [0, 120, 0] as [number, number, number], fov: 35 };
    const bad = patchScene(s, 1, { cameraTrack: { ...sc.cameraTrack, keyframes: [{ targetId: 'camera', property: 'pose', frame: 0, value: close, easing: 'linear' }] } });
    const it1 = check(bad).items.find((x) => x.rule === 'model_clipped')!;
    expect(it1).toMatchObject({ id: `model_clipped:${sc.id}`, severity: 'rework', fix: { kind: 'fit_model', sceneId: sc.id }, params: { n: 2 } });
    const good = fixed(bad, it1);
    expect(rules(good)).not.toContain('model_clipped');
    // 키프레임은 같은 곳을 보며 멀어졌다
    const k = sortedScenes(good.scenes)[1]!.cameraTrack.keyframes[0]!.value as typeof close;
    expect(k.target).toEqual(close.target); expect(k.position[2]).toBeGreaterThan(close.position[2]);
    // 상자를 모르면 확인 못 함 (점수에서 빠진다)
    const r = check(bad, { bounds: null });
    expect(r.notChecked).toEqual(expect.arrayContaining(['model_clipped', 'blank_frame']));
    expect(r.score.categories.find((c) => c.id === 'visibility')!.checked).toBe(false);
    expect(r.score.possible).toBe(75);
  });

  it('model clipped with a parts outline (32 × 32 baseplate): a fresh project is quiet at every aspect, a too-close camera still warns, and "Fix" really moves it', () => {
    const at = (x: number, y: number, z: number) => ({ transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] });
    const PB = withSilhouette({ min: [-128, 0, -128], max: [128, 100, 128] }, [at(0, 2, 0), ...Array.from({ length: 40 }, (_, k) => at(-60 + (k % 8) * 17, 10 + Math.floor(k / 8) * 18, -50 + Math.floor(k / 8) * 25))]);
    expect(PB.hull).toBeDefined();
    for (const slug of ['cinematic-reveal', 'hero-reveal'] as const) for (const aspect of MEDIA_ASPECTS) {
      expect(rules(build(slug, aspect), { bounds: PB, aspect }), `${slug} ${aspect}`).not.toContain('model_clipped');
    }
    const s = build('cinematic-reveal', '16:9'); const sc = sortedScenes(s.scenes)[1]!;
    const close = { position: [0, 50, 200] as [number, number, number], target: [0, 50, 0] as [number, number, number], fov: 35 };
    const bad = patchScene(s, 1, { cameraTrack: { ...sc.cameraTrack, keyframes: [{ targetId: 'camera', property: 'pose', frame: 0, value: close, easing: 'linear' }] } });
    const it1 = check(bad, { bounds: PB }).items.find((x) => x.rule === 'model_clipped')!;
    expect(it1).toBeDefined();
    const r = applyQualityFix(bad, it1.fix!, { aspect: '16:9', bounds: PB });
    if (!r.ok) throw new Error(r.reason);
    expect(r.snapshot).not.toBe(bad);
    expect(check(valid(r.snapshot), { bounds: PB }).items.map((x) => x.rule)).not.toContain('model_clipped');
  });

  it('model clipped from real pixels: a sampled frame whose model touches the edge in a full-model shot', () => {
    const s = build(); const sc = sortedScenes(s.scenes)[0]!;
    const r = check(s, { samples: [{ frame: 10, sceneId: sc.id, blank: false, edges: ['left'] }] });
    expect(r.items.find((x) => x.rule === 'model_clipped')).toMatchObject({ severity: 'rework', frame: 10 });
    expect(rules(s, { samples: [{ frame: 10, sceneId: sc.id, blank: false, edges: [] }] })).not.toContain('model_clipped');
    // 조립 중인 프레임(부품이 화면 밖에서 들어온다)은 연출이라 잘림으로 보지 않는다
    const build2 = sortedScenes(s.scenes)[1]!; const a = build2.animationTracks[0]!;
    expect(a.kind).toBe('assemble');
    expect(rules(s, { samples: [{ frame: build2.startFrame + a.startFrame + 5, sceneId: build2.id, blank: false, edges: ['top'] }] })).not.toContain('model_clipped');
  });

  it('text outside the safe zone is rework (same edges as “Before you export”); the clamp fix clears it, also in another aspect', () => {
    const s = oneScene('9:16', [text('t1', { box: { x: 0.02, y: 0.9, w: 0.5, h: 0.05 } })]);
    const it1 = check(s).items.find((x) => x.rule === 'text_safe_zone')!;
    expect(it1).toMatchObject({ id: 'text_safe_zone:t1', title: '{label} is outside the safe zone', params: { label: 'Title' }, fix: { kind: 'clamp_text' } });
    // 내보내기 전 확인도 같은 글자를 같은 선으로 본다
    expect(runExportChecks(checkInput(s, { aspect: '9:16', requested: { format: 'mp4', quality: '1080p', fps: 30 }, assets: [], model: null, rightsConfirmed: false, capability: null, usage: null })).items.some((x) => x.id === 'safe_zone:t1')).toBe(true);
    expect(rules(fixed(s, it1))).not.toContain('text_safe_zone');
    const ok = oneScene('9:16', [text('t1', { box: { x: 0.1, y: 0.2, w: 0.5, h: 0.05 } })]);
    expect(rules(ok)).not.toContain('text_safe_zone');
    // 16:9로 내보낼 때: 그 비율의 자리(boxes['16:9'])만 고친다
    const wide = patchClip(s, 't1', { boxes: { '16:9': { x: 0.9, y: 0.9, w: 0.3, h: 0.1 } } });
    const w = check(wide, { aspect: '16:9' }).items.find((x) => x.rule === 'text_safe_zone')!;
    const g = fixed(wide, w, '16:9');
    expect(check(g, { aspect: '16:9' }).items.map((x) => x.rule)).not.toContain('text_safe_zone');
    expect(g.tracks[0]!.clips[0]!.box).toEqual(wide.tracks[0]!.clips[0]!.box);
  });

  it('text over the model is not flagged — text may sit on top of it. No rule, no fix; its contrast is not judged (the picture behind it is the model)', () => {
    expect((QUALITY_RULES as readonly string[]).includes('text_over_model')).toBe(false);
    // 모델 한가운데에 흰 글자 (밝은 스튜디오라면 배경 위에서는 읽기 어렵다고 알릴 자리)
    const over = oneScene('16:9', [text('t1', { box: { x: 0.3, y: 0.42, w: 0.4, h: 0.12 }, text: { binding: 'title', content: '' }, textStyle: { size: 72, weight: 700, color: '#ffffff', align: 'center' } })]);
    const lit = patchScene(over, 0, { environment: { ...over.scenes[0]!.environment, background: 'studio_light' } });
    const r = check(lit);
    expect(r.items.filter((x) => String(x.rule) === 'text_over_model' || x.fix?.kind === ('clear_model' as never))).toEqual([]);
    expect(r.items.filter((x) => x.severity === 'rework')).toEqual([]);
    expect(r.items.some((x) => x.rule === 'text_contrast' && x.targetId === 't1')).toBe(false);
    expect(r.notChecked).not.toContain('text_over_model' as never);
    // 모델 옆(위)에 두면 배경 위의 글자라 대비를 잰다 — 같은 흰 글자가 밝은 스튜디오에서는 알린다
    const beside = patchClip(lit, 't1', { box: { x: 0.1, y: 0.02, w: 0.3, h: 0.05 } });
    expect(rules(beside)).toContain('text_contrast');
  });

  it('text size: a headline under 64 px and other text under 32 px are advice; raising the headline keeps it in the safe zone', () => {
    const s = build(); const t = title1(s);
    const small = patchClip(s, t.id, { textStyle: { ...t.textStyle!, size: 40 } });
    const it1 = check(small).items.find((x) => x.rule === 'text_size')!;
    expect(it1).toMatchObject({ severity: 'advice', params: { min: 64, size: 40, label: 'Title' }, fix: { kind: 'raise_text_size', size: 64 } });
    expect(it1.detail).toBe('Headlines need at least {min} px at 1080 px. This one is {size} px.');
    const g = fixed(small, it1);
    expect(rules(g)).not.toContain('text_size');
    expect(rules(g)).not.toContain('text_safe_zone');
    expect(title1(g).textStyle!.size).toBe(64);
    const sub = s.tracks.find((x) => x.id === 'track-text-sub')!.clips[0]!;
    const tiny = patchClip(s, sub.id, { textStyle: { ...sub.textStyle!, size: 24 } });
    expect(check(tiny).items.find((x) => x.rule === 'text_size')).toMatchObject({ params: { min: 32, size: 24 } });
    expect(rules(s)).not.toContain('text_size');
  });

  it('reading time: a title shown shorter than its words need is advice; lengthening within the scene clears it', () => {
    expect(readingSeconds('Gingerbread House')).toBeCloseTo(0.5 + 2 / 3, 5);
    expect(readingSeconds('진저브레드 하우스')).toBeCloseTo(0.5 + 8 / 6, 5);
    const s = oneScene('9:16', [text('t1', { durationFrames: 15, text: { binding: 'custom', content: 'A gingerbread house with a sugar roof' } })]);
    const it1 = check(s).items.find((x) => x.rule === 'text_reading_time')!;
    expect(it1).toMatchObject({ severity: 'advice', params: { have: 0.5, need: 2.8 }, fix: { kind: 'lengthen_text', clipId: 't1', endFrame: 85 } }); // 0.5 + 7 낱말 / 3 = 2.83 s → 85 프레임
    const g = fixed(s, it1);
    expect(rules(g)).not.toContain('text_reading_time');
    expect(g.tracks[0]!.clips[0]!.durationFrames).toBe(85);
    // 장면 끝까지 늘려도 모자라면 고침이 없다
    const short = oneScene('9:16', [text('t1', { startFrame: 140, durationFrames: 10, text: { binding: 'custom', content: 'A gingerbread house with a sugar roof' } })]);
    expect(check(short).items.find((x) => x.rule === 'text_reading_time')!.fix).toBeUndefined();
    expect(rules(oneScene('9:16', [text('t1', { durationFrames: 90 })]))).not.toContain('text_reading_time');
  });

  it('contrast: white on a light studio is advice, ink passes, a transparent background or a photo is not judged', () => {
    const on = (bg: Scene['environment']['background'], color: string, size = 36) => {
      const s = oneScene('9:16', [text('t1', { textStyle: { size, weight: 500, color, align: 'left' } })]);
      return patchScene(s, 0, { environment: { ...s.scenes[0]!.environment, background: bg } });
    };
    const it1 = check(on('studio_light', '#ffffff')).items.find((x) => x.rule === 'text_contrast')!;
    expect(it1).toMatchObject({ severity: 'advice', params: { min: 4.5 } });
    expect(Number(it1.params.ratio)).toBeLessThan(1.5);
    expect(rules(on('studio_light', '#161616'))).not.toContain('text_contrast');
    expect(rules(on('studio_dark', '#ffffff'))).not.toContain('text_contrast');
    expect(rules(on('transparent', '#ffffff'))).not.toContain('text_contrast');
    // 큰 글자는 3:1이면 된다 (Brick red 위 흰 글자는 4.5를 조금 넘는다)
    expect(contrastRatio('#ffffff', '#cf3a2c')!).toBeGreaterThan(4.5);
    expect(contrastRatio('#777777', '#ffffff')!).toBeCloseTo(4.48, 2);
  });

  it('ending: a 1 s last scene is advice and the fix lengthens it to 2 s; two calls to action in the ending are advice', () => {
    const s = build(); const last = sortedScenes(s.scenes).at(-1)!;
    const bad = layoutScenes({ ...s, scenes: s.scenes.map((x) => (x.id === last.id ? { ...x, durationFrames: 30 } : x)), tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.startFrame < last.startFrame) })) });
    const it1 = check(valid(bad)).items.find((x) => x.id === 'ending:length')!;
    expect(it1).toMatchObject({ severity: 'advice', params: { have: 1, min: 2 }, fix: { kind: 'lengthen_scene', sceneId: last.id, durationFrames: 60 } });
    const g = fixed(bad, it1);
    expect(ids(g)).not.toContain('ending:length');
    expect(sortedScenes(g.scenes).at(-1)!.durationFrames).toBe(60);
    const two = oneScene('9:16', [text('t1', { text: { binding: 'custom', content: 'View the model on lefa.pics' } }), text('t2', { startFrame: 0, box: { x: 0.1, y: 0.3, w: 0.5, h: 0.08 }, text: { binding: 'custom', content: 'Follow @mira' } })].map((c, i) => (i ? { ...c } : c)));
    const twoTracks = { ...two, tracks: [createTrack({ id: 'ta', type: 'text', name: 'CTA', clips: [two.tracks[0]!.clips[0]!] }), createTrack({ id: 'tb', type: 'text', name: 'Handle', clips: [two.tracks[0]!.clips[1]!] })] };
    expect(check(twoTracks).items.find((x) => x.id === 'ending:cta')).toMatchObject({ params: { n: 2 } });
    expect(ids(oneScene('9:16', [text('t1', { text: { binding: 'custom', content: 'View the model on lefa.pics' } })]))).not.toContain('ending:cta');
    expect(isCallToAction('Instructions on Lefa')).toBe(false);
    expect(isCallToAction('Link in bio')).toBe(true);
  });

  it('rhythm: a scene with text under 2 s, or a scene without text over 4 s (not the last), is advice', () => {
    // 쇼케이스의 조립 장면은 실제 단계가 있으면 "N% built"가 보여 정보 장면이다 (편집기 D5 결정 8) — 그 글자를 끄면 글자 없는 10초 장면
    const s = build();
    expect(check(s).items.filter((x) => x.rule === 'rhythm')).toEqual([]);
    const off = { ...s, tracks: s.tracks.filter((t) => !t.clips.some((c) => c.text?.binding === 'build-progress')) };
    // 글자 없이도 조립하는 장면은 쌓이는 모습이 볼거리라 권하지 않는다 (보여주기용 조립 — 템플릿 통합 S2). 조립을 뺀 같은 길이의 장면은 권한다
    expect(check(off).items.filter((x) => x.rule === 'rhythm')).toEqual([]);
    expect(check(build('cinematic-reveal', '9:16', { hasBuildSteps: false })).items.filter((x) => x.rule === 'rhythm')).toEqual([]);
    const still = { ...off, scenes: off.scenes.map((sc, i) => (i === 1 ? { ...sc, animationTracks: [] } : sc)) };
    expect(check(still).items.filter((x) => x.rule === 'rhythm').map((x) => x.title)).toEqual(['Scene {n} runs long without text']);
    const quick = oneScene('9:16', [text('t1', { durationFrames: 45 })], 1.5);
    expect(check(quick).items.find((x) => x.rule === 'rhythm')).toMatchObject({ title: 'Scene {n} is short for its text', params: { n: 1, min: 2, have: 1.5 } });
    expect(rules(build('instructions-promo-light'))).not.toContain('rhythm');
  });

  it('lighting jump: a dark scene cut into a light one is advice; matching backgrounds pass', () => {
    const s = build('cinematic-reveal');
    expect(rules(s)).not.toContain('lighting_jump');
    const bad = patchScene(s, 1, { environment: { ...sortedScenes(s.scenes)[1]!.environment, background: 'studio_light' } });
    expect(check(bad).items.filter((x) => x.rule === 'lighting_jump').map((x) => x.params)).toEqual([{ n: 2, from: 1 }, { n: 3, from: 2 }]);
    const bright = patchScene(s, 2, { environment: { ...sortedScenes(s.scenes)[2]!.environment, lighting: { preset: 'studio-3-point', intensity: 2.5, azimuthDeg: 35 } } });
    expect(check(bright).items.filter((x) => x.rule === 'lighting_jump').map((x) => x.params.n)).toEqual([3]);
  });

  it('unverified numbers in custom text are advice; numbers that match the work’s details and bound text are fine', () => {
    const work = { title: null, creator: null, partCount: 61, dimensions: { length: 31, width: 21, height: 24, unit: 'cm' as const } };
    expect(unverifiedClaims('61 parts · 31 cm long', work)).toEqual([]);
    expect(unverifiedClaims('1,200 pieces, 10k sold!', work)).toEqual(['1,200 pieces', '10k']);
    expect(unverifiedClaims('5 star reviews', work)).toEqual(['5 star']);
    expect(unverifiedClaims('부품 1200개', work)).toEqual(['1200개']);
    const s = oneScene('9:16', [text('t1', { text: { binding: 'custom', content: 'Over 1,000 sold' } })]);
    expect(check(s).items.find((x) => x.rule === 'unverified_claim')).toMatchObject({ severity: 'advice', params: { claim: '1,000 sold', label: 'Title' } });
    expect(rules(oneScene('9:16', [text('t1', { text: { binding: 'part-count', content: '' } })]))).not.toContain('unverified_claim');
  });

  it('music rights: an audible music clip without the confirmation is advice (the export list still asks for it)', () => {
    const s = build('cinematic-reveal', '9:16', { musicAssetId: 'song' });
    expect(check(s).items.find((x) => x.rule === 'music_rights')).toMatchObject({ severity: 'advice' });
    expect(rules(s, { rightsConfirmed: true })).not.toContain('music_rights');
    expect(rules(build())).not.toContain('music_rights');
  });

  it('blank frame: a sampled frame of one colour is rework; without samples it is “not checked”', () => {
    const s = build(); const sc = sortedScenes(s.scenes)[1]!;
    const r = check(s, { samples: [{ frame: 200, sceneId: sc.id, blank: true, edges: null }, { frame: 210, sceneId: sc.id, blank: true, edges: null }] });
    expect(r.items.filter((x) => x.rule === 'blank_frame')).toEqual([expect.objectContaining({ id: `blank_frame:${sc.id}`, severity: 'rework', params: { n: 2, time: 6.7 } })]);
    expect(r.checked).toContain('blank_frame');
    expect(rules(s, { samples: [{ frame: 200, sceneId: sc.id, blank: false, edges: [] }] })).not.toContain('blank_frame');
    expect(check(s).notChecked).toContain('blank_frame');
  });
});

describe('frames sampled in the browser', () => {
  it('plans the middle of every scene plus the start, middle and end of the shortest, at most six, skipping video scenes', () => {
    const s = build(); const sc = sortedScenes(s.scenes);
    const plan = sampleFramePlan(s);
    const shortest = sc.reduce((a, b) => (b.durationFrames < a.durationFrames ? b : a));
    expect(plan.map((p) => p.frame)).toEqual(expect.arrayContaining([shortest.startFrame, shortest.startFrame + shortest.durationFrames - 1]));
    for (const x of sc) expect(plan.some((p) => p.sceneId === x.id)).toBe(true);
    expect(plan.length).toBeLessThanOrEqual(6);
    expect(plan.map((p) => p.frame)).toEqual([...plan.map((p) => p.frame)].sort((a, b) => a - b));
    // 장면이 많으면 고르게 6장
    const many = layoutScenes({ ...s, scenes: Array.from({ length: 10 }, (_, i) => createScene({ id: `s${i}`, order: i, durationFrames: 60 + i })) });
    expect(sampleFramePlan(many).length).toBe(6);
    expect(sampleFramePlan(s, 6, (x) => x.id === sc[0]!.id).every((p) => p.sceneId !== sc[0]!.id)).toBe(true);
  });

  it('a frame is blank when every pixel has the same colour (fully transparent counts as one colour), and model pixels on the border are clipping', () => {
    const px = (w: number, h: number, f: (x: number, y: number) => [number, number, number, number]) => {
      const a = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a.set(f(x, y), (y * w + x) * 4); return a;
    };
    expect(isBlankPixels(px(8, 6, () => [241, 232, 214, 255]))).toBe(true);
    expect(isBlankPixels(px(8, 6, (x) => [0, 0, x * 10, 0]))).toBe(true);
    expect(isBlankPixels(px(8, 6, (x, y) => (x === 4 && y === 3 ? [20, 20, 20, 255] : [241, 232, 214, 255])))).toBe(false);
    expect(isBlankPixels(px(8, 6, (x) => [241, 232, 214 + (x % 2) * 3, 255]))).toBe(true); // 디더링 정도의 차이
    expect(modelEdges(px(8, 6, () => [0, 0, 0, 0]), 8, 6)).toBeNull();
    expect(modelEdges(px(8, 6, (x, y) => (x > 2 && x < 6 && y > 1 && y < 4 ? [9, 9, 9, 255] : [0, 0, 0, 0])), 8, 6)).toEqual([]);
    expect(modelEdges(px(8, 6, (x, y) => (x < 3 && y > 2 ? [9, 9, 9, 255] : [0, 0, 0, 0])), 8, 6)).toEqual(['bottom', 'left']);
  });

  it('the soft floor shadow touching the border is not a cut-off model (E2E sample Voltron · Sample Car), but a model that really leaves the frame still is', () => {
    const px = (w: number, h: number, f: (x: number, y: number) => [number, number, number, number]) => {
      const a = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a.set(f(x, y), (y * w + x) * 4); return a;
    };
    const shadow = Math.round(255 * 0.22); // 뷰어 바닥의 ShadowMaterial 불투명도
    // 모델은 가운데, 그림자는 왼쪽 가장자리까지 번진다 (실제 표본에서 알파 56 · 5 ~ 56)
    const withShadow = (x: number, y: number): [number, number, number, number] => (x > 3 && x < 6 && y > 1 && y < 4 ? [9, 9, 9, 255] : y === 4 && x < 4 ? [20, 20, 24, shadow] : [0, 0, 0, 0]);
    expect(modelEdges(px(8, 6, withShadow), 8, 6)).toEqual([]);
    expect(modelEdges(px(8, 6, withShadow), 8, 6, 24)).toEqual(['left']); // 예전 기준(24)은 이 그림자를 모델로 읽었다
    // Litor 투명 색(앞유리 · 캐노피)은 알파 128 — 가장자리에 닿으면 모델이 잘린 것이다 (기준이 128이면 보간으로 127이 되어 놓친다)
    expect(modelEdges(px(8, 6, (x, y) => (x === 0 && y > 1 && y < 4 ? [200, 220, 240, 128] : [0, 0, 0, 0])), 8, 6)).toEqual(['left']);
    expect(modelEdges(px(8, 6, (x, y) => (x === 0 && y > 1 && y < 4 ? [200, 220, 240, 127] : [0, 0, 0, 0])), 8, 6)).toEqual(['left']);
    // 160px로 줄이며 절반쯤 걸친 가장자리 한 줄 (알파 100 안팎)도 모델이다. 그림자 최대(56)는 아니다
    expect(modelEdges(px(8, 6, (x, y) => (x === 0 && y > 1 && y < 4 ? [9, 9, 9, 100] : [0, 0, 0, 0])), 8, 6)).toEqual(['left']);
    expect(CHECK_CONFIG.sample.alphaMin).toBeGreaterThan(shadow); expect(CHECK_CONFIG.sample.alphaMin).toBeLessThan(128);
    // 그림자만 있고 모델이 없는 프레임은 "모델 없음"
    expect(modelEdges(px(8, 6, (_x, y) => (y === 4 ? [20, 20, 24, shadow] : [0, 0, 0, 0])), 8, 6)).toBeNull();
  });
});

describe('score', () => {
  const all: QualityRule[] = ['model_clipped', 'blank_frame', 'text_safe_zone', 'text_size', 'text_reading_time', 'text_contrast', 'ending', 'rhythm', 'lighting_jump', 'unverified_claim', 'music_rights'];
  it('uses the document’s weights, counts only what was checked, gives half for advice and none for rework', () => {
    expect(Object.values(CHECK_CONFIG.weights).reduce((a, b) => a + b, 0)).toBe(100);
    expect(qualityScore([], all)).toMatchObject({ points: 100, possible: 100 });
    // 모델 칸(25)을 하나도 못 보면 85가 아니라 75 — 칸이 빠진다
    const noVisual = all.filter((r) => !['model_clipped', 'blank_frame'].includes(r));
    expect(qualityScore([], noVisual)).toMatchObject({ points: 75, possible: 75 });
    // 휴대폰 가독성(15)을 빼면 85 — "72 of 85"의 모양
    const noMobile = all.filter((r) => r !== 'text_safe_zone' && r !== 'text_size');
    expect(qualityScore([], noMobile).possible).toBe(85);
    // 모델 칸: 규칙 둘 중 하나가 rework → 25 × 1/2, 편집 칸 rhythm 권고 → 15 × 0.5
    const s = qualityScore([{ rule: 'model_clipped', severity: 'rework' }, { rule: 'rhythm', severity: 'advice' }, { rule: 'rhythm', severity: 'advice' }], all);
    expect(s.categories.find((c) => c.id === 'visibility')!.points).toBeCloseTo(25 * (1 / 2), 6);
    expect(s.categories.find((c) => c.id === 'editing')!.points).toBe(7.5);
    expect(s.points).toBe(Math.round(100 - 12.5 - 7.5));
    // 음악 권리는 점수에 넣지 않는다
    expect(qualityScore([{ rule: 'music_rights', severity: 'advice' }], all).points).toBe(100);
  });
  it('the score never changes what blocks an export', () => {
    const s = oneScene('9:16', [text('t1', { box: { x: 0.02, y: 0.9, w: 0.5, h: 0.05 }, durationFrames: 10, textStyle: { size: 20, weight: 700, color: '#eeeeee', align: 'left' } })]);
    // 안전영역 밖 글자는 권하는 것(advice — 슬라이스 TM: 안내일 뿐)이고 점수만 깎인다
    const q = check(s); expect(q.score.points).toBeLessThan(100); expect(q.items.find((x) => x.rule === 'text_safe_zone')?.severity).toBe('advice');
    const r = runExportChecks(checkInput(s, { aspect: '9:16', requested: { format: 'png', quality: '1080p', fps: 30 }, assets: [{ id: 'model', kind: 'model', name: 'Car', status: 'ready' }], model: null, rightsConfirmed: false, capability: null, usage: null }));
    expect(r.canStart).toBe(true);
  });
});

describe('fix all', () => {
  it('fixes what it can in one snapshot = one undo step, the result validates, and the fixed items are gone', () => {
    const s = build(); const t = title1(s);
    const sub = s.tracks.find((x) => x.id === 'track-text-sub')!.clips[0]!;
    const broken = patchClip(patchClip(s, t.id, { textStyle: { ...t.textStyle!, size: 40 }, durationFrames: 10 }), sub.id, { box: { ...sub.box!, y: 0.95 } });
    const before = check(broken).items.filter((x) => x.fix).map((x) => x.id);
    expect(before).toEqual(expect.arrayContaining([`text_size:${t.id}`, `text_reading_time:${t.id}`, `text_safe_zone:${sub.id}`]));
    const r = fixAllQuality({ snapshot: broken, aspect: broken.aspect, bounds: B });
    const after = check(valid(r.snapshot));
    for (const id of before) expect(after.items.map((x) => x.id)).not.toContain(id);
    expect(after.score.points).toBeGreaterThan(check(broken).score.points);
    let h = createHistory(broken); h = commit(h, r.snapshot);
    expect(h.past.length).toBe(1);
    expect(undo(h).present).toBe(broken);
    // 고칠 것이 없으면 그대로
    expect(fixAllQuality({ snapshot: s, aspect: s.aspect, bounds: B }).snapshot).toBe(s);
  });
});

describe('copy', () => {
  it('every title, detail and category name has Korean and Japanese', () => {
    const keys = new Set([...seen.flatMap((x) => [x.title, x.detail]), ...Object.values(CATEGORY_LABEL)]);
    const missing = [...keys].flatMap((k) => (['ko', 'ja'] as const).filter((l) => !CATALOGS[l][k]).map((l) => `${l}: ${k}`));
    expect(missing).toEqual([]);
    expect(keys.size).toBeGreaterThan(25);
  });
  it('background colours match the web’s background presets', () => {
    const web = readFileSync(new URL('../../web/src/lib/media/labels.ts', import.meta.url), 'utf8');
    for (const [bg, stops] of Object.entries(BACKGROUND_STOPS)) if (bg !== 'transparent') for (const h of stops) expect(web).toContain(h);
  });
});

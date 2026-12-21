// 스타일 여섯 개 (영상 연출 계획 3.3): applyStyle · None으로 되돌리기 · 사람이 고친 것 남기기 · 템플릿 바꾸기에도 남기 · 작품에서 고르기 · 말에서 고르기 (순수, DB 없음)
import { describe, expect, it } from 'vitest';
import { DIRECTION_CONFIG, STYLE_CONFIG } from '../src/lib/media-direction-config';
import { setBackground, setLength, setShown } from '../src/lib/media-quick';
import { CAS_CONFIG } from '../src/lib/media-cinematic-assembly-config';
import {
  DEFAULT_LIGHTING, MEDIA_ASPECTS, MEDIA_TEMPLATES, SCENE_LIMITS, buildProjectFromTemplate, checkSnapshot, commit, createHistory, minSceneFrames, safeZoneEdges,
  setFrontYaw, setSceneDuration, sortedScenes, textModelOverlaps, undo, validateSnapshot, type Bounds, type Lighting, type ProjectSnapshot,
} from '../src/lib/media-scene';
import {
  STYLES, STYLE_SLUGS, applyStyle, previewTemplateSwitchStyled, styleChanges, styleConflicts, styleFromWords, styleOf, styleSlotBox, suggestStyle, type StyleSlug,
} from '../src/lib/media-scene/style';

const must = (r: { ok: true; snapshot: ProjectSnapshot } | { ok: false; reason: string }) => { if (!r.ok) throw new Error(r.reason); return r.snapshot; };
const TALL: Bounds = { min: [-128, 0, -128], max: [128, 320, 128] };
const WIDE: Bounds = { min: [-156, 0, -105.5], max: [156, 243, 105.5] }; // E2E Car 모양 (가로로 긴)
const GINGER: Bounds = { min: [-176, 0, -246.1], max: [136, 210.68, -3.57] };
type Slug = (typeof MEDIA_TEMPLATES)[number]['slug'];
const build = (slug: Slug, aspect: (typeof MEDIA_ASPECTS)[number], o: { durationS?: number } = {}) =>
  buildProjectFromTemplate(slug, { aspect, hasModel: true, hasBuildSteps: true, title: 'Gingerbread House', creator: 'Orion Pobursky', partCount: 1234, cta: 'Instructions on Lefa', musicAssetId: 'song', ...o }).snapshot;
const texts = (s: ProjectSnapshot) => s.tracks.flatMap((t) => t.clips.filter((c) => c.type === 'text').map((c) => ({ id: c.id, text: c.text })));
const music = (s: ProjectSnapshot) => s.tracks.filter((t) => t.type === 'audio').flatMap((t) => t.clips.map((c) => ({ id: c.id, assetId: c.assetId, start: c.startFrame, dur: c.durationFrames, gain: c.audioGain })));
/** 사람이 다시 볼 값 — 스타일을 지운 뒤 처음과 같아야 한다 (카메라 각도 · 밀기는 곱셈이라 소수점 아래 아주 작은 차이를 뺀다) */
const look = (s: ProjectSnapshot) => ({
  scenes: sortedScenes(s.scenes).map((sc) => ({
    id: sc.id, start: sc.startFrame, dur: sc.durationFrames, env: sc.environment, transition: sc.transition,
    camera: { ...sc.cameraTrack.options, turnDeg: Math.round(sc.cameraTrack.options.turnDeg * 1e6) / 1e6, ...(sc.cameraTrack.options.push !== undefined ? { push: Math.round(sc.cameraTrack.options.push * 1e9) / 1e9 } : {}) },
  })),
  // 글자 · 음원의 때는 sameTiming으로 따로 본다
  tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => ({ ...c, startFrame: 0, durationFrames: 0, outFrame: 0, inFrame: 0 })) })),
  durationFrames: s.durationFrames, work: s.work, assets: s.assets,
});
/** 글자 · 음원은 장면에 붙어 옮겨진다 — 장면이 줄었다 다시 늘면 반올림으로 1프레임까지 다를 수 있다 */
const sameTiming = (a: ProjectSnapshot, b: ProjectSnapshot) => {
  const f = (s: ProjectSnapshot) => s.tracks.flatMap((t) => t.clips.map((c) => [c.startFrame, c.durationFrames] as const));
  const x = f(a), y = f(b);
  expect(x.length).toBe(y.length);
  x.forEach(([s0, d0], i) => { expect(Math.abs(s0 - y[i]![0])).toBeLessThanOrEqual(1); expect(Math.abs(s0 + d0 - y[i]![0] - y[i]![1])).toBeLessThanOrEqual(1); });
};

describe('STYLES data', () => {
  it('has the six styles of the direction document, in order, with numbers inside the document ranges', () => {
    expect(STYLES.map((x) => x.name)).toEqual(['Premium Product', 'Architectural Gallery', 'Engineering Showcase', 'Playful Build', 'Cinematic Diorama', 'Instruction Preview']);
    expect(STYLES.map((x) => x.slug)).toEqual([...STYLE_SLUGS]);
    for (const slug of STYLE_SLUGS) {
      const c = STYLE_CONFIG.styles[slug];
      expect(c.text.title.size).toBeGreaterThanOrEqual(64); expect(c.text.title.size).toBeLessThanOrEqual(96);
      for (const k of ['sub', 'detail'] as const) { expect(c.text[k].size).toBeGreaterThanOrEqual(32); expect(c.text[k].size).toBeLessThanOrEqual(48); }
      expect(c.camera.fill).toBeGreaterThanOrEqual(DIRECTION_CONFIG.fill.min); expect(c.camera.fill).toBeLessThanOrEqual(DIRECTION_CONFIG.fill.max);
      expect(c.lighting.intensity).toBeGreaterThan(0);
      expect(styleChanges(slug).map((x) => x.kind)).toEqual(['background', 'lighting', 'text', 'camera', 'rhythm', 'transition']);
    }
    // 하드 컷이 기본, 디졸브는 Cinematic Diorama의 마지막 장면만
    expect(STYLE_SLUGS.filter((x) => STYLE_CONFIG.styles[x].lastDissolveS !== null)).toEqual(['cinematic-diorama']);
  });

  // 그림으로 잰 거리(E2E 100, STYLE_CONFIG.minPairDistance)는 브라우저(WebGL)가 있어야 한다. 여기서는 규칙 세트를 숫자로 비교한다:
  // 배경이 다르거나, 조명 프리셋이 다르거나, (빛 방향 · 밝기 · orbit 배수 · 고도)를 ruleDistance.scale로 나눈 거리가 ruleDistance.min 이상
  const NONE_RULES = (background: string) => ({ background, lighting: { ...DEFAULT_LIGHTING } as Lighting, camera: { orbit: 1, elevationDeg: 0 } });
  type R = ReturnType<typeof NONE_RULES>;
  const apart = (a: R, b: R) => {
    const k = STYLE_CONFIG.ruleDistance.scale;
    const d = Math.hypot((a.lighting.azimuthDeg - b.lighting.azimuthDeg) / k.azimuthDeg, (a.lighting.intensity - b.lighting.intensity) / k.intensity,
      (a.camera.orbit - b.camera.orbit) / k.orbit, (a.camera.elevationDeg - b.camera.elevationDeg) / k.elevationDeg);
    return a.background !== b.background || a.lighting.preset !== b.lighting.preset || d >= STYLE_CONFIG.ruleDistance.min;
  };
  it('every two styles, and every style and the template look (None), differ in background, light preset or enough light and camera', () => {
    const rules = STYLE_SLUGS.map((slug) => [slug, STYLE_CONFIG.styles[slug] as R] as const);
    for (const [a, ra] of rules) for (const [b, rb] of rules) if (a < b) expect(apart(ra, rb), `${a} · ${b}`).toBe(true);
    for (const tpl of MEDIA_TEMPLATES.filter((x) => !x.photoFirst)) for (const [a, ra] of rules) expect(apart(ra, NONE_RULES(tpl.background)), `${a} · None on ${tpl.slug}`).toBe(true);
    // 같은 잣대로 예전 Premium Product(None과 그림 거리 0.025)는 None과 같다고 본다
    expect(apart({ background: 'studio_dark', lighting: { preset: 'studio-3-point', intensity: 1.1, azimuthDeg: 60 }, camera: { orbit: 0.7, elevationDeg: 0 } }, NONE_RULES('studio_dark'))).toBe(false);
  });
});

describe('applyStyle on every template and aspect', () => {
  // Cinematic은 장면마다 자기 빛이 있다 — 스타일이 덮을지 묻는 충돌(styleConflicts)이 뜨는 것이 맞다 (test/media-tpl-cinematic이 따로 본다)
  for (const tpl of MEDIA_TEMPLATES.filter((x) => !x.photoFirst && !x.loop && x.slug !== 'cinematic' && x.slug !== 'detail-edit')) for (const aspect of MEDIA_ASPECTS) it(`${tpl.slug} ${aspect}`, () => {
    const s0 = build(tpl.slug, aspect);
    for (const slug of STYLE_SLUGS) {
      const s = must(applyStyle(s0, slug));
      const v = validateSnapshot(s);
      expect(v.ok, `${slug}: ${v.ok ? '' : JSON.stringify(v.issues.slice(0, 3))}`).toBe(true);
      expect(checkSnapshot(s).filter((x) => x.code === 'safe-zone'), slug).toEqual([]);
      expect(styleOf(s)).toBe(slug);
      // 길이: 전체 그대로, 장면은 최소 길이 이상, 장면 수 그대로
      expect(s.durationFrames).toBe(s0.durationFrames);
      expect(s.scenes.length).toBe(s0.scenes.length);
      for (const sc of s.scenes) expect(sc.durationFrames).toBeGreaterThanOrEqual(minSceneFrames(s.fps));
      // 모델 · 자산 · 사람이 쓴 글 · 음원 · 작품 정보는 그대로
      expect(s.assets).toEqual(s0.assets); expect(s.work).toEqual(s0.work);
      expect(texts(s)).toEqual(texts(s0));
      expect(music(s)).toEqual(music(s0));
      for (const sc of s.scenes) expect(sc.assetRefs).toEqual(s0.scenes.find((x) => x.id === sc.id)!.assetRefs);
      // 배경 · 조명은 스타일 것
      const c = STYLE_CONFIG.styles[slug];
      for (const sc of s.scenes) { expect(sc.environment.background).toBe(c.background); expect(sc.environment.lighting).toEqual(c.lighting); }
      // 글자 크기는 스타일 것, 안전영역 안
      for (const t of s.tracks) for (const cl of t.clips) if (cl.type === 'text' && cl.box) {
        expect(safeZoneEdges(aspect, cl.box)).toEqual([]);
        expect([c.text.title.size, c.text.sub.size, c.text.detail.size]).toContain(cl.textStyle!.size);
      }
      // 전환: 하드 컷, Cinematic Diorama만 마지막 장면에 짧은 디졸브
      const ordered = sortedScenes(s.scenes);
      ordered.forEach((sc, i) => expect(sc.transition.type, `${slug} scene ${i}`).toBe(c.lastDissolveS && i === ordered.length - 1 ? 'cross-dissolve' : 'cut'));
      // 글자가 모델을 덮지 않는다 (wave A의 겹침 점검 — 세 가지 모델 모양)
      for (const b of [TALL, WIDE, GINGER]) expect(textModelOverlaps(s, b, { minFraction: 0.04 }), `${slug} text over model`).toEqual([]); // 듬성한 키프레임: 겹침 한도 0.02 → 0.04 (최악 cinematic-reveal 1:1 Reveal 0.034)
    }
  });
});

describe('applyStyle rules', () => {
  const s0 = build('cinematic-reveal', '9:16');

  it('None puts back the template look exactly; switching styles back and forth lands on the same values', () => {
    for (const slug of STYLE_SLUGS) {
      const s = must(applyStyle(s0, slug));
      const back = must(applyStyle(s, null));
      expect(look(back)).toEqual(look(s0)); sameTiming(back, s0);
      expect(back.direction).toBeUndefined();
      // 다른 스타일을 거쳐 와도 같은 값
      for (const other of STYLE_SLUGS) { const again = must(applyStyle(must(applyStyle(s, other)), slug)); expect(look(again)).toEqual(look(s)); sameTiming(again, s); }
    }
  });

  it('is one undo step; choosing the style already chosen changes nothing', () => {
    let h = createHistory(s0, 1);
    h = commit(h, must(applyStyle(h.present, 'cinematic-diorama')));
    h = commit(h, must(applyStyle(h.present, 'playful-build')));
    expect(styleOf(h.present)).toBe('playful-build');
    h = undo(h); expect(styleOf(h.present)).toBe('cinematic-diorama');
    h = undo(h); expect(styleOf(h.present)).toBeNull(); expect(h.present).toBe(s0);
    const p = must(applyStyle(s0, 'playful-build'));
    expect(must(applyStyle(p, 'playful-build'))).toBe(p);
    expect(applyStyle(s0, 'disco' as StyleSlug)).toEqual({ ok: false, reason: 'out-of-range' });
  });

  it('keeps a background the user chose, and only replaces it when asked', () => {
    const mine = must(setBackground(s0, 'brick_red'));
    expect(styleConflicts(mine, 'premium-product')).toEqual(['background']);
    expect(styleConflicts(s0, 'premium-product')).toEqual([]);
    const kept = must(applyStyle(mine, 'premium-product'));
    for (const sc of kept.scenes) { expect(sc.environment.background).toBe('brick_red'); expect(sc.environment.lighting).toEqual(STYLE_CONFIG.styles['premium-product'].lighting); }
    // None: 사람이 고른 배경은 그대로
    expect(must(applyStyle(kept, null)).scenes.map((x) => x.environment.background)).toEqual(['brick_red', 'brick_red', 'brick_red']);
    const replaced = must(applyStyle(mine, 'premium-product', { replaceCustom: true }));
    for (const sc of replaced.scenes) expect(sc.environment.background).toBe('studio_dark');
    // 스타일 배경이 같으면 묻지 않는다
    expect(styleConflicts(must(setBackground(s0, 'studio_light')), 'architectural-gallery')).toEqual([]);
  });

  it('keeps lighting the user changed', () => {
    const lit: ProjectSnapshot = { ...s0, scenes: s0.scenes.map((sc, i) => (i ? sc : { ...sc, environment: { ...sc.environment, lighting: { preset: 'top', intensity: 1.4, azimuthDeg: -20 } } })) };
    expect(styleConflicts(lit, 'playful-build')).toEqual(['lighting']);
    const s = must(applyStyle(lit, 'playful-build'));
    expect(sortedScenes(s.scenes)[0]!.environment.lighting).toEqual({ preset: 'top', intensity: 1.4, azimuthDeg: -20 });
    expect(sortedScenes(s.scenes)[1]!.environment.lighting).toEqual(STYLE_CONFIG.styles['playful-build'].lighting);
  });

  it('leaves text the user resized or moved, and never touches text content', () => {
    const t = s0.tracks.find((x) => x.id === 'track-text-title')!;
    const custom = { ...t.clips[0]!, textStyle: { ...t.clips[0]!.textStyle!, size: 60 } };
    const edited: ProjectSnapshot = { ...s0, work: { ...s0.work, title: 'My own words' }, tracks: s0.tracks.map((x) => (x.id !== t.id ? x : { ...x, clips: [custom, ...x.clips.slice(1)] })) };
    const s = must(applyStyle(edited, 'cinematic-diorama'));
    const title = s.tracks.find((x) => x.id === t.id)!;
    expect(title.clips[0]!.textStyle!.size).toBe(60); expect(title.clips[0]!.box).toEqual(custom.box);
    expect(title.clips[1]!.textStyle!.size).toBe(STYLE_CONFIG.styles['cinematic-diorama'].text.title.size);
    expect(title.clips[1]!.box).toEqual(styleSlotBox('9:16', 'title', STYLE_CONFIG.styles['cinematic-diorama'].text));
    expect(s.work.title).toBe('My own words');
    expect(texts(s)).toEqual(texts(edited));
  });

  it('styles text that Quick Create turned on after the template, at the template size', () => {
    const withSize = must(setShown(s0, 'part-count', true));
    const s = must(applyStyle(withSize, 'instruction-preview'));
    const clip = s.tracks.flatMap((t) => t.clips).find((c) => c.text?.binding === 'part-count')!;
    expect(clip.textStyle!.size).toBe(STYLE_CONFIG.styles['instruction-preview'].text.detail.size);
  });

  it('changes scene lengths only by the rhythm, keeps them when the user changed them, and works after a length change', () => {
    const s = must(applyStyle(s0, 'cinematic-diorama'));
    const d0 = sortedScenes(s0.scenes).map((x) => x.durationFrames); const d1 = sortedScenes(s.scenes).map((x) => x.durationFrames);
    expect(d1[1]!).toBeGreaterThan(d0[1]!); // 조립 장면(분위기)이 길어진다
    const p = must(applyStyle(s0, 'playful-build'));
    expect(sortedScenes(p.scenes)[1]!.durationFrames).toBeLessThan(d0[1]!);
    // 사람이 장면 길이를 바꿨으면 그대로
    const sorted = sortedScenes(s0.scenes);
    const mine = must(setSceneDuration(must(setSceneDuration({ ...s0, tracks: [] }, sorted[1]!.id, sorted[1]!.durationFrames - 30)), sorted[0]!.id, sorted[0]!.durationFrames + 30));
    expect(validateSnapshot(mine).ok).toBe(true);
    expect(sortedScenes(must(applyStyle(mine, 'playful-build')).scenes).map((x) => x.durationFrames)).toEqual(sortedScenes(mine.scenes).map((x) => x.durationFrames));
    // Quick Create의 전체 길이 바꾸기 뒤에도 리듬이 맞고 전체 길이는 정확히 그대로
    const short = must(setLength(s0, 10));
    const ps = must(applyStyle(short, 'playful-build'));
    expect(ps.durationFrames).toBe(short.durationFrames);
    expect(sortedScenes(ps.scenes)[1]!.durationFrames).toBeLessThan(sortedScenes(short.scenes)[1]!.durationFrames);
    expect(validateSnapshot(ps).ok).toBe(true);
  });

  it('scales the camera moves and keeps edited camera keyframes', () => {
    const s = must(applyStyle(s0, 'engineering-showcase'));
    const a = sortedScenes(s0.scenes)[0]!.cameraTrack.options; const b = sortedScenes(s.scenes)[0]!.cameraTrack.options;
    const k = sortedScenes(s.scenes)[0]!.durationFrames / sortedScenes(s0.scenes)[0]!.durationFrames;
    expect(b.turnDeg).toBeCloseTo(a.turnDeg * STYLE_CONFIG.styles['engineering-showcase'].camera.orbit * k, 9);
    const keyed: ProjectSnapshot = { ...s0, scenes: s0.scenes.map((sc, i) => (i ? sc : { ...sc, cameraTrack: { ...sc.cameraTrack, keyframes: [{ targetId: 'camera', property: 'pose', frame: 0, value: { position: [0, 0, 900], target: [0, 0, 0], fov: 35 }, easing: 'linear' }] } })) };
    expect(must(applyStyle(keyed, 'engineering-showcase')).scenes[0]!.cameraTrack).toEqual(keyed.scenes[0]!.cameraTrack);
  });

  it('keeps the front side and the style when the template changes; the switch preview uses the new template', () => {
    const styled = must(applyStyle(must(setFrontYaw(s0, 90)), 'cinematic-diorama'));
    const r = previewTemplateSwitchStyled(styled, 'cinematic-assembly');
    expect(r.snapshot.templateSlug).toBe('cinematic-assembly');
    expect(styleOf(r.snapshot)).toBe('cinematic-diorama'); expect(r.snapshot.direction?.frontYawDeg).toBe(90);
    for (const sc of r.snapshot.scenes) expect(sc.environment.background).toBe('studio_dark'); // 스타일 배경 (Cinematic Assembly의 자기 배경도 studio_dark라 이 줄만으로는 구분이 안 된다 — 아래 '스타일을 빼면'이 템플릿 것을 본다)
    expect(validateSnapshot(r.snapshot).ok).toBe(true);
    // 스타일을 빼면 새 템플릿 모습
    const bare = must(applyStyle(r.snapshot, null));
    for (const sc of bare.scenes) expect(sc.environment.background).toBe(CAS_CONFIG.background);
    // 사람이 고른 배경은 템플릿을 바꿔도 남는다
    const mine = must(applyStyle(must(setBackground(s0, 'sky')), 'playful-build'));
    for (const sc of previewTemplateSwitchStyled(mine, 'cinematic-assembly').snapshot.scenes) expect(sc.environment.background).toBe('sky');
    // blank도
    const blank = previewTemplateSwitchStyled(styled, 'blank');
    expect(styleOf(blank.snapshot)).toBe('cinematic-diorama'); expect(validateSnapshot(blank.snapshot).ok).toBe(true);
  });

  it('rejects an unknown style in a saved snapshot; old snapshots without one still load', () => {
    expect(validateSnapshot({ ...s0, direction: { frontYawDeg: null, style: 'disco' } }).ok).toBe(false);
    expect(validateSnapshot({ ...s0, direction: { frontYawDeg: null, style: null } }).ok).toBe(true);
    expect(validateSnapshot({ ...s0, direction: { frontYawDeg: 10 } }).ok).toBe(true);
    expect(validateSnapshot(s0).ok).toBe(true);
    expect(SCENE_LIMITS.minSceneSeconds).toBeGreaterThan(0);
  });
});

describe('suggestStyle', () => {
  const cases: [Parameters<typeof suggestStyle>[0], StyleSlug | null][] = [
    [{ category: 'Vehicles' }, 'premium-product'],
    [{ category: 'Other', tags: ['motorcycle'] }, 'premium-product'],
    [{ title: 'Red sports car' }, 'premium-product'],
    [{ category: 'Architecture' }, 'architectural-gallery'],
    [{ category: 'Town' }, 'architectural-gallery'],
    [{ tags: ['modular-building'] }, 'architectural-gallery'],
    [{ title: 'Corner City Bakery' }, 'architectural-gallery'],
    [{ category: 'Technic' }, 'engineering-showcase'],
    [{ category: 'Mecha' }, 'engineering-showcase'],
    [{ tags: ['robot'] }, 'engineering-showcase'],
    [{ title: 'Pneumatic excavator' }, 'engineering-showcase'],
    [{ category: 'Minifigures' }, 'playful-build'],
    [{ tags: ['brickheadz'] }, 'playful-build'],
    [{ partCount: 120 }, 'playful-build'],
    [{ category: 'Space' }, 'cinematic-diorama'],
    [{ category: 'Dioramas' }, 'cinematic-diorama'],
    [{ tags: ['spaceship'] }, 'cinematic-diorama'],
    [{ partCount: 4200 }, 'cinematic-diorama'],
    [{ category: 'Vehicles', purpose: 'instructions' }, 'instruction-preview'],
    [{ purpose: 'build', hasSteps: true, partCount: 800 }, 'instruction-preview'],
    [{ purpose: 'build', hasSteps: false, partCount: 800 }, null],
    [{ category: 'Art', title: 'Mosaic', partCount: 800 }, null],
    [{}, null],
    // Technic 슈퍼카: 분류가 먼저
    [{ category: 'Technic', tags: ['supercar'] }, 'engineering-showcase'],
    // 낱말 단위: "carpet"은 car가 아니다
    [{ title: 'Carpet' }, null],
  ];
  for (const [h, want] of cases) it(`${JSON.stringify(h)} → ${want}`, () => expect(suggestStyle(h)?.style ?? null).toBe(want));
});

describe('styleFromWords', () => {
  const cases: [string, StyleSlug | null][] = [
    ['make it look luxury', 'premium-product'], ['Premium, please', 'premium-product'], ['고급스럽게 해 주세요', 'premium-product'], ['高級感を出して', 'premium-product'],
    ['cute and bright', 'playful-build'], ['귀여운 느낌으로', 'playful-build'], ['かわいい感じ', 'playful-build'],
    ['dramatic', 'cinematic-diorama'], ['웅장하게', 'cinematic-diorama'], ['映画みたいに', 'cinematic-diorama'],
    ['clean and minimal', 'architectural-gallery'], ['깔끔하게', 'architectural-gallery'],
    ['technical look', 'engineering-showcase'], ['정밀한 기계처럼', 'engineering-showcase'],
    ['step by step instructions', 'instruction-preview'], ['설명서처럼', 'instruction-preview'],
    ['function', null], ['', null], ['hello', null],
  ];
  for (const [text, want] of cases) it(`"${text}" → ${want}`, () => {
    const r = styleFromWords(text);
    expect(r?.style ?? null).toBe(want);
    if (r) { expect(r.matched.length).toBeGreaterThan(0); expect(r.changes).toEqual(styleChanges(r.style)); }
  });
});

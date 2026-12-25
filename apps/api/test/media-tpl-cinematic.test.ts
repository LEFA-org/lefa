// Media Lab 템플릿 개편 S9 (순수): Cinematic — 18초 · 조립 장면 없음 · Mood별 값 · 카메라가 모델을 화면 안에 · 조명 키가 컷을 넘지 않음(점검 lighting_jump) ·
// 효과음 · 후처리 기본값 · 사진만 프로젝트 · 템플릿을 바꿔도 Mood의 후처리가 남지 않음 · 플래그 꺼짐(옛 목록) 동등성
import { describe, expect, it } from 'vitest';
import { CINEMATIC_CONFIG, CINEMATIC_MOODS, CINEMATIC_MOOD_SPECS } from '../src/lib/media-cinematic-config';
import {
  MEDIA_TEMPLATES, applyTemplate, audioEvents, buildProjectFromTemplate, cinematicPlan, cinematicSpots, evaluate, findTemplate, lightingAt, listedTemplates, modelInfoOf, projectBox,
  sfxSettingOf, sortedScenes, templateMetaOf, validateSnapshot, type ModelInfo, type ModelInstanceInfo, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { runQualityCheck } from '../src/lib/media-scene/quality';
import { applyCinematicMood, applyStyle, previewTemplateSwitchStyled, styleConflicts } from '../src/lib/media-scene/style';
import { STYLE_SLUGS } from '../src/lib/media-direction-config';

const at = (x: number, y: number, z: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
/** 합성 모델 (mm): 가로로 긴 몸통(서브모델 1) · 위 탑(2) · 앞 바퀴(3) · 옆 손잡이(5). submodels:false = 서브모델 · 단계가 없는 모양, few = 부품 몇 개뿐 */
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
type Opts = { atmosphere?: string; model?: ModelInfo | null; aspect?: (typeof ASPECTS)[number]; durationS?: number };
const build = (o: Opts = {}): { snapshot: ProjectSnapshot; ctx: { models: Record<string, ModelInfo> } } => {
  const model = o.model === undefined ? MODELS['with submodels']! : o.model;
  return { snapshot: buildProjectFromTemplate('cinematic', { aspect: o.aspect ?? '9:16', hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', creator: 'Orion', partCount: 122, ...(model ? { model } : {}), ...(o.atmosphere ? { atmosphere: o.atmosphere } : {}), ...(o.durationS ? { durationS: o.durationS } : {}) }).snapshot, ctx: { models: model ? { m: model } : {} } };
};

describe('Cinematic: the template', () => {
  it('is an 18 s showcase with seven summarized cuts, no variants, Midnight by default and sound on', () => {
    const t = findTemplate('cinematic')!; const meta = templateMetaOf(t);
    expect(t.durationS).toBe(CINEMATIC_CONFIG.seconds.total); expect(t.durationS).toBe(18);
    expect(t.scenes.map((x) => x.name)).toEqual(['First glimpse', 'Macro', 'Silhouette', 'Tracking', 'Close-up cuts', 'Hero reveal', 'Signature']);
    expect(meta.variants).toEqual([]); expect(meta.defaults.atmosphere).toBe('midnight'); expect(meta.defaults.sfx).toBe(true);
    expect(t.needs.filter((n) => !n.optional).map((n) => n.kind)).toEqual(['model']);
    expect(t.listed).toBe('v3'); expect(t.purpose).toBe('showcase');
    expect(CINEMATIC_MOODS).toEqual(['midnight', 'pure', 'motorsport']); // Golden Hour · Industrial은 첫 공개 밖
  });

  it('is on the list only when the V3 switch is on; with it off the list is exactly the old one; the old Cinematic Reveal is untouched', () => {
    expect(listedTemplates({ v3: true }).map((x) => x.slug)).toContain('cinematic');
    const off = listedTemplates({ v3: false }).map((x) => x.slug);
    expect(off).not.toContain('cinematic'); expect(off).toContain('cinematic-reveal');
    expect(off).toEqual(MEDIA_TEMPLATES.filter((x) => x.listed !== 'v3' && x.listed !== 'asm').map((x) => x.slug));
  });

  it('builds without model info (the gallery card) and with photos only it makes photo scenes like the other 3D templates (the gallery does not offer it there)', () => {
    const noInfo = build({ model: null }).snapshot;
    expect(validateSnapshot(noInfo).ok).toBe(true); expect(noInfo.templateSlug).toBe('cinematic');
    const none = buildProjectFromTemplate('cinematic', { aspect: '9:16', hasModel: false, photos: ['p1', 'p2'], title: 'x' }).snapshot;
    expect(none.templateSlug).toBe('cinematic'); expect(validateSnapshot(none).ok).toBe(true);
    expect(none.scenes.every((sc) => sc.kind === 'media')).toBe(true);
  });
});

describe('Cinematic: scenes and length', () => {
  for (const [name, model] of Object.entries(MODELS)) for (const aspect of ASPECTS) {
    it(`${name} · ${aspect}: 18 s, validates, ends with the Signature, and has no assembly scene`, () => {
      const { snapshot: s } = build({ model, aspect });
      expect(validateSnapshot(JSON.parse(JSON.stringify(s))).ok).toBe(true);
      expect(s.durationFrames).toBe(18 * s.fps); expect(s.templateSlug).toBe('cinematic');
      const sc = sortedScenes(s.scenes); const names = sc.map((x) => x.name);
      expect(names.slice(0, 4)).toEqual(['First glimpse', 'Macro', 'Silhouette', 'Tracking']); expect(names.slice(-2)).toEqual(['Hero reveal', 'Signature']);
      expect(sc.reduce((a, x) => a + x.durationFrames, 0)).toBe(s.durationFrames);
      sc.reduce((end, x) => { expect(x.startFrame).toBe(end); return end + x.durationFrames; }, 0);
      expect(sc.every((x) => x.kind === 'model' && x.animationTracks.every((a) => a.kind !== 'assemble'))).toBe(true); // 모델은 가만히 — 카메라와 빛만 움직인다
      expect(sc.length - 6, 'detail cuts').toBeGreaterThanOrEqual(0); expect(sc.length - 6).toBeLessThanOrEqual(CINEMATIC_CONFIG.maxDetails);
    });
  }

  it('finds close-ups from submodels when there are some and from where parts sit when there are none (and the few-part model still builds)', () => {
    expect(cinematicSpots(MODELS['with submodels']!).length).toBeGreaterThanOrEqual(2);
    const flat = cinematicSpots(MODELS['no submodels or steps']!); expect(flat.length).toBeGreaterThanOrEqual(2);
    const ids = new Set(MODELS['no submodels or steps']!.instances.map((i) => i.id)); expect(flat.every((g) => g.targetIds.every((id) => ids.has(id)))).toBe(true);
    expect(cinematicSpots(null)).toEqual([]);
    expect(sortedScenes(build({ model: MODELS['few parts']! }).snapshot.scenes).length).toBeGreaterThanOrEqual(6);
  });

  it('keeps the length when the length changes: a 10 s and a 30 s project still sum exactly, with the ending at its target length and no cut below the minimum', () => {
    for (const durationS of [10, 20, 30]) {
      const s = build({ durationS }).snapshot; const sc = sortedScenes(s.scenes);
      expect(s.durationFrames).toBe(durationS * s.fps); expect(sc.reduce((a, x) => a + x.durationFrames, 0)).toBe(s.durationFrames);
      expect(Math.min(...sc.map((x) => x.durationFrames))).toBeGreaterThanOrEqual(Math.round(s.fps)); // 최소 장면 길이 1초
      expect(sc[sc.length - 1]!.durationFrames / s.fps).toBeGreaterThanOrEqual(2.4);
    }
    expect(cinematicPlan(90, 30, 3).length).toBeLessThan(cinematicPlan(540, 30, 3).length); // 아주 짧으면 디테일 컷부터 뺀다
  });

  it('the hero reveal comes in with the flash transition and the other cuts are plain cuts apart from the tracking push', () => {
    const sc = sortedScenes(build().snapshot.scenes);
    expect(sc[0]!.transition.type).toBe('cut');
    const kinds = sc.map((x) => (x.transition as { kind?: string }).kind ?? x.transition.type);
    expect(kinds[sc.findIndex((x) => x.name === 'Hero reveal')]).toBe('flash'); expect(kinds[3]).toBe('push');
    expect(kinds.filter((k) => k === 'flash')).toHaveLength(1);
  });
});

describe('Cinematic: Mood', () => {
  const sig = (atmosphere?: string) => { const s = build({ atmosphere }).snapshot; return { s, scenes: sortedScenes(s.scenes) }; };

  it('changes the background, light strength, post and camera speed per Mood, and Midnight is the default', () => {
    const a = sig(), m = sig('midnight'), p = sig('pure'), r = sig('motorsport');
    expect(a.s.direction).toBeUndefined(); expect(a.s.post).toEqual(m.s.post); expect(a.scenes[0]!.environment).toEqual(m.scenes[0]!.environment);
    expect(m.scenes[0]!.environment.background).toBe('studio_dark'); expect(p.scenes[0]!.environment.background).toBe('studio_light');
    expect(p.s.direction?.atmosphere).toBe('pure'); expect(r.s.direction?.atmosphere).toBe('motorsport');
    // 빛: Motorsport가 가장 세고 Pure는 부드러운 프리셋
    const hero = (x: ReturnType<typeof sig>) => x.scenes.find((s) => s.name === 'Hero reveal')!.environment.lighting;
    expect(hero(r).intensity).toBeGreaterThan(hero(m).intensity); expect(hero(p).preset).toBe('soft'); expect(hero(m).preset).toBe('studio-3-point');
    // 카메라: Motorsport가 더 많이 돈다
    const turn = (x: ReturnType<typeof sig>) => Math.abs(x.scenes.find((s) => s.name === 'Tracking')!.cameraTrack.options.turnDeg ?? 0);
    expect(turn(r)).toBeGreaterThan(turn(m)); expect(turn(m)).toBeGreaterThan(turn(p));
    // 후처리: 설정의 표
    for (const [x, mood] of [[m, 'midnight'], [p, 'pure'], [r, 'motorsport']] as const) expect(x.s.post).toEqual(CINEMATIC_MOOD_SPECS[mood].post);
    expect(new Set([m, p, r].map((x) => JSON.stringify(x.scenes.map((s) => [s.environment, s.cameraTrack.options])))).size).toBe(3);
  });

  it('an unknown Mood (another template’s, such as golden-hour) falls back to Midnight', () => {
    const odd = sig('golden-hour'); expect(odd.scenes[0]!.environment.background).toBe('studio_dark'); expect(odd.s.post).toEqual(CINEMATIC_MOOD_SPECS.midnight.post);
  });

  it('keeps the grain at or under 0.5 (it adds about 9% to the mp4) and every value inside the schema', () => {
    for (const m of CINEMATIC_MOODS) { const sp = CINEMATIC_MOOD_SPECS[m]; expect(sp.post.grain).toBeLessThanOrEqual(0.5); expect(sp.post.vignette).toBeLessThanOrEqual(1); }
  });

  it('the first frame starts darker than the S5 default start brightness, and brightens within the first cut', () => {
    for (const mood of ['midnight', 'motorsport'] as const) {
      const g = sortedScenes(build({ atmosphere: mood }).snapshot.scenes)[0]!;
      const start = lightingAt(g, 0).intensity; expect(start).toBeLessThanOrEqual(0.1); // S5 reveal.fromIntensity 0.12 — audit: frame 0 was too bright
      expect(lightingAt(g, g.durationFrames - 1).intensity).toBeGreaterThan(start * 3);
    }
  });

  it('switching the template keeps the chosen Mood for a rebuild and drops the Mood’s own post when leaving Cinematic', () => {
    const { snapshot: s } = build({ atmosphere: 'motorsport' });
    const back = applyTemplate(s, 'cinematic', 'keep-content', { model: MODELS['with submodels']! }).snapshot;
    expect(back.direction?.atmosphere).toBe('motorsport'); expect(back.post).toEqual(CINEMATIC_MOOD_SPECS.motorsport.post);
    const other = applyTemplate(s, 'hero-reveal', 'keep-content', { model: MODELS['with submodels']! }).snapshot;
    expect(other.post).toBeUndefined(); expect(sortedScenes(other.scenes)[0]!.environment.background).not.toBe('studio_light');
    // 편집기가 쓰는 길(previewTemplateSwitchStyled)은 Mood를 먼저 벗기므로 Midnight이 아닌 Mood의 후처리도 따로 빼야 한다
    for (const mood of ['pure', 'motorsport'] as const) {
      const m = build({ atmosphere: mood }).snapshot;
      expect(previewTemplateSwitchStyled(m, 'hero-reveal', { model: MODELS['with submodels']! }).snapshot.post).toBeUndefined();
      expect(previewTemplateSwitchStyled({ ...m, post: { vignette: 0.9, grain: 0 } }, 'hero-reveal', { model: MODELS['with submodels']! }).snapshot.post).toEqual({ vignette: 0.9, grain: 0 });
    }
    const human: ProjectSnapshot = { ...s, post: { vignette: 0.9, grain: 0 } };
    expect(applyTemplate(human, 'hero-reveal', 'keep-content', { model: MODELS['with submodels']! }).snapshot.post).toEqual({ vignette: 0.9, grain: 0 }); // 사람이 켠 값은 남는다
  });
});

describe('Cinematic: camera, light and quality check', () => {
  for (const [name, model] of Object.entries(MODELS)) for (const aspect of ASPECTS) {
    it(`${name} · ${aspect}: the model stays in the picture in every cut (full shots show all of it, close-ups keep their target in view)`, () => {
      for (const atmosphere of CINEMATIC_MOODS) {
        const { snapshot: s, ctx } = build({ model, aspect, atmosphere });
        for (const sc of sortedScenes(s.scenes)) {
          const focus = sc.cameraTrack.options.focus;
          for (const k of [0, Math.floor(sc.durationFrames / 2), sc.durationFrames - 1]) {
            const cam = evaluate(s, sc.startFrame + k, ctx)!.camera!;
            const box = projectBox(cam, focus?.box ?? model.bounds, aspect);
            expect(box, `${atmosphere} ${sc.name} frame ${k}: behind the camera`).not.toBeNull();
            expect(box!.x + box!.w / 2, `${sc.name} ${k} centre x`).toBeGreaterThan(0); expect(box!.x + box!.w / 2).toBeLessThan(1);
            expect(box!.y + box!.h / 2, `${sc.name} ${k} centre y`).toBeGreaterThan(0); expect(box!.y + box!.h / 2).toBeLessThan(1);
            if (!focus) { expect(box!.w, `${sc.name} ${k} full shot is cropped on the sides`).toBeLessThanOrEqual(1.02); expect(box!.h, `${sc.name} ${k} full shot is cropped`).toBeLessThanOrEqual(1.02); }
          }
        }
      }
    });
  }

  it('does not let a light key cross a cut: the light at the end of one cut is within the check’s 1.75x of the start of the next', () => {
    for (const atmosphere of CINEMATIC_MOODS) for (const model of Object.values(MODELS)) {
      const sc = sortedScenes(build({ atmosphere, model }).snapshot.scenes);
      for (const x of sc) for (const k of x.lightKeys ?? []) expect(k.frame, `${atmosphere} ${x.name}`).toBeLessThan(x.durationFrames); // 키는 자기 장면 안
      for (let i = 1; i < sc.length; i++) {
        const a = lightingAt(sc[i - 1]!, sc[i - 1]!.durationFrames - 1).intensity; const b = lightingAt(sc[i]!, 0).intensity;
        expect(Math.max(a, b) / Math.max(1e-6, Math.min(a, b)), `${atmosphere} ${sc[i - 1]!.name} → ${sc[i]!.name}`).toBeLessThanOrEqual(1.75);
      }
    }
  });

  it('has no lighting_jump or model_clipped item and skips only the rhythm check', () => {
    expect(templateMetaOf(findTemplate('cinematic')!).skipChecks).toEqual(['rhythm']);
    for (const atmosphere of CINEMATIC_MOODS) for (const aspect of ASPECTS) {
      const { snapshot: s } = build({ atmosphere, aspect });
      const r = runQualityCheck({ snapshot: s, aspect, bounds: MODELS['with submodels']!.bounds });
      expect(r.items.filter((i) => i.rule === 'lighting_jump' || i.rule === 'model_clipped'), `${atmosphere} ${aspect}`).toEqual([]);
      expect(r.notChecked).not.toContain('lighting_jump');
    }
  });

  it('puts the work title and creator only in the Signature (the ending replaces it when on)', () => {
    const s = build().snapshot; const sc = sortedScenes(s.scenes); const last = sc[sc.length - 1]!;
    const texts = s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips);
    expect(texts.length).toBeGreaterThan(0);
    for (const c of texts) expect(c.startFrame, `text ${c.id}`).toBeGreaterThanOrEqual(last.startFrame);
  });
});

describe('Cinematic: sound', () => {
  it('has sound on by default, with the impact at the hero reveal flash and a whoosh on the tracking push', () => {
    const { snapshot: s, ctx } = build();
    expect(sfxSettingOf(s).on).toBe(true);
    const ev = audioEvents(s, ctx); const hero = sortedScenes(s.scenes).find((x) => x.name === 'Hero reveal')!;
    const impact = ev.filter((e) => e.kind === 'impact'); expect(impact).toHaveLength(1);
    expect(impact[0]!.frame).toBe(hero.startFrame + Math.floor(hero.transition.durationFrames / 2)); // flash의 절정
    expect(ev.some((e) => e.kind === 'whoosh')).toBe(true);
    expect(audioEvents({ ...s, direction: { ...(s.direction ?? { frontYawDeg: null }), sfx: { on: false, volume: 0.5 } } }, ctx)).toEqual([]); // 사람이 끄면 꺼진다
  });
});

describe('Cinematic: styles', () => {
  it('asks before a Style replaces the scenes’ own light, and with the person’s yes every Style stays valid and keeps the length and scene count', () => {
    const { snapshot: s } = build();
    expect(styleConflicts(s, STYLE_SLUGS[0]!)).toContain('lighting'); // 장면마다 자기 빛이 있다
    for (const slug of STYLE_SLUGS) {
      const r = applyStyle(s, slug, { replaceCustom: true }); expect(r.ok, slug).toBe(true);
      if (!r.ok) continue;
      expect(validateSnapshot(r.snapshot).ok, slug).toBe(true); expect(r.snapshot.durationFrames).toBe(s.durationFrames); expect(r.snapshot.scenes).toHaveLength(s.scenes.length);
    }
  });
});

describe('Cinematic: Mood chip and length follow-ups (S2)', () => {
  const model = MODELS['with submodels']!;
  it('the Mood chip writes direction.atmosphere and rebuilds the cuts: the background and the post change, the length stays, undo is one step (a pure snapshot swap)', () => {
    const { snapshot: s } = build();
    const pure = applyCinematicMood(s, 'pure', { model }); const moto = applyCinematicMood(s, 'motorsport', { model });
    expect(pure.ok && moto.ok).toBe(true); if (!pure.ok || !moto.ok) return;
    expect(pure.snapshot.direction?.atmosphere).toBe('pure'); expect(moto.snapshot.direction?.atmosphere).toBe('motorsport');
    expect(pure.snapshot.durationFrames).toBe(s.durationFrames);
    expect(pure.snapshot.scenes[0]!.environment.background).not.toBe(s.scenes[0]!.environment.background);
    expect(pure.snapshot.post).toEqual(CINEMATIC_MOOD_SPECS.pure.post); expect(moto.snapshot.post).toEqual(CINEMATIC_MOOD_SPECS.motorsport.post);
    expect(validateSnapshot(pure.snapshot).ok).toBe(true);
    // 같은 Mood를 다시 만든 것과 같다 (처음부터 그 Mood로 만든 것 = 칩으로 바꾼 것)
    const direct = build({ atmosphere: 'pure' }).snapshot;
    expect(pure.snapshot.scenes.map((x) => x.environment)).toEqual(direct.scenes.map((x) => x.environment));
    // Default(null)는 direction에서 빼고 Midnight 모습으로 돌아간다
    const back = applyCinematicMood(pure.snapshot, null, { model }); expect(back.ok).toBe(true);
    if (back.ok) { expect(back.snapshot.direction?.atmosphere).toBeUndefined(); expect(back.snapshot.scenes[0]!.environment.background).toBe(s.scenes[0]!.environment.background); }
  });
  it('a background the person chose survives a Mood change', () => {
    const { snapshot: s } = build();
    const mine: ProjectSnapshot = { ...s, scenes: s.scenes.map((sc, i) => (i === 0 ? { ...sc, environment: { ...sc.environment, background: 'brick_red' as const } } : sc)) };
    const r = applyCinematicMood(mine, 'pure', { model }); expect(r.ok).toBe(true);
    if (r.ok) expect(r.snapshot.scenes[0]!.environment.background).toBe('brick_red');
  });
  it('refuses a Mood Cinematic does not have, and other templates', () => {
    const { snapshot: s } = build();
    expect(applyCinematicMood(s, 'golden-hour' as never, { model }).ok).toBe(false);
    expect(applyCinematicMood({ ...s, templateSlug: 'hero-reveal' }, 'pure', { model }).ok).toBe(false);
  });
  it('switching from a template left at its own length to Cinematic takes 18 s; a length the person chose stays; leaving Cinematic takes the showcase’s own 14 s', () => {
    const showcase = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'x', creator: 'y', model, durationS: 20 }).snapshot;
    const to = applyTemplate(showcase, 'cinematic', 'keep-content', { model });
    expect(Math.round(to.snapshot.durationFrames / to.snapshot.fps)).toBe(18); expect(to.reset).toContain('length'); expect(to.kept).not.toContain('length');
    const chosen = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'x', creator: 'y', model, durationS: 30 }).snapshot;
    const kept = applyTemplate(chosen, 'cinematic', 'keep-content', { model });
    expect(Math.round(kept.snapshot.durationFrames / kept.snapshot.fps)).toBe(30); expect(kept.kept).toContain('length');
    const away = applyTemplate(to.snapshot, 'cinematic-reveal', 'keep-content', { model });
    expect(Math.round(away.snapshot.durationFrames / away.snapshot.fps)).toBe(14); expect(away.reset).toContain('length'); // 쇼케이스도 자기 길이(14초)를 가졌다 — 18초는 Cinematic의 기본 길이라 따라간다
  });
});

describe('Cinematic: weak spots (polish)', () => {
  const tinyFar = (): ModelInfo => {
    // 몸통(큰 서브모델 둘)과, 바닥 가장자리 멀리 흩어진 작은 소품(서브모델 3 · 4: 부품 4개씩, 몸통에 견주어 아주 작다)
    const list: ModelInstanceInfo[] = []; const add = (n: number, sub: number, p: (i: number) => [number, number, number]) => { for (let i = 0; i < n; i++) list.push({ id: String(list.length), submodel: sub, color: 71, part: 0, step: null, transform: at(...p(i)) }); };
    add(50, 1, (i) => [-60 + (i % 10) * 12, 10, -30 + (Math.floor(i / 10) % 5) * 10]);
    add(50, 2, (i) => [-60 + (i % 10) * 12, 30, -30 + (Math.floor(i / 10) % 5) * 10]);
    add(50, 3, (i) => [-40 + (i % 10) * 10, 50, -20 + (Math.floor(i / 10) % 5) * 10]);
    add(50, 4, (i) => [-40 + (i % 10) * 10, 70, -20 + (Math.floor(i / 10) % 5) * 10]);
    add(4, 5, (i) => [260 + i * 3, 4, 250]); add(4, 6, (i) => [-260 + i * 3, 4, 260]);
    return modelInfoOf({ min: [-270, 0, -40], max: [270, 100, 270] }, list, { submodels: [{ id: 1, name: 'base' }, { id: 2, name: 'floor' }, { id: 3, name: 'roof' }, { id: 4, name: 'chimney' }, { id: 5, name: 'lorry' }, { id: 6, name: 'gift' }] });
  };
  it('picks close-ups by the model’s features: the body parts come before tiny props lying far away', () => {
    const spots = cinematicSpots(tinyFar());
    expect(spots.length).toBeGreaterThanOrEqual(2);
    expect(['Base', 'Floor', 'Roof', 'Chimney']).toContain(spots[0]!.name); // 점수 1위는 몸통 쪽 (예전 점수는 먼 바닥의 Lorry · Gift가 1위였다)
    expect(['Lorry', 'Gift']).not.toContain(spots[0]!.name);
    expect(spots.every((x, i) => i === spots.findIndex((y) => y.name && y.name === x.name) || !x.name)).toBe(true); // 같은 이름을 두 번 고르지 않는다
  });

  it('Silhouette is lit from behind in every Mood: both lights come from the far side of the model, and the light stays within the check’s limit of the cuts around it', () => {
    for (const mood of CINEMATIC_MOODS) {
      const { snapshot: s, ctx } = build({ atmosphere: mood }); const sc = sortedScenes(s.scenes); const i = sc.findIndex((x) => x.name === 'Silhouette'); expect(i, mood).toBeGreaterThan(0);
      const mid = sc[i]!.startFrame + Math.floor(sc[i]!.durationFrames / 2); const ev = evaluate(s, mid, ctx)!;
      const toCam = [ev.camera!.position[0] - ev.camera!.target[0], ev.camera!.position[2] - ev.camera!.target[2]]; const n = Math.hypot(toCam[0]!, toCam[1]!);
      for (const l of ev.lights!.lights) expect((l.direction[0] * toCam[0]! + l.direction[2] * toCam[1]!) / n, `${mood}: a light in front of the model`).toBeLessThan(-0.2);
      const a = lightingAt(sc[i - 1]!, sc[i - 1]!.durationFrames - 1).intensity, b = lightingAt(sc[i]!, 0).intensity, c = lightingAt(sc[i]!, sc[i]!.durationFrames - 1).intensity, d = lightingAt(sc[i + 1]!, 0).intensity;
      expect(Math.max(a, b) / Math.min(a, b), `${mood}: into the silhouette`).toBeLessThanOrEqual(1.75); expect(Math.max(c, d) / Math.min(c, d), `${mood}: out of it`).toBeLessThanOrEqual(1.75);
    }
  });

  it('Pure does not open on a fully lit frame: the first frame is dim and the light comes up through First glimpse', () => {
    const { snapshot: s } = build({ atmosphere: 'pure' }); const g = sortedScenes(s.scenes)[0]!;
    expect(lightingAt(g, 0).intensity).toBeLessThanOrEqual(0.2); expect(lightingAt(g, g.durationFrames - 1).intensity).toBeGreaterThan(0.6);
  });
});

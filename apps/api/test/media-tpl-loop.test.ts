// Infinite Loop (템플릿 개편 S4 · 순수): 세 Variant 모두 이음새를 통과한다, 길이 6초, 글자 없음, 엔딩 기본 끔, 점검 예외, 기존 템플릿은 그대로
import { describe, expect, it } from 'vitest';
import { LOOP_CONFIG, LOOP_HIDDEN_VARIANTS, LOOP_SHOWN_VARIANTS, LOOP_VARIANTS } from '../src/lib/media-loop-config';
import { MEDIA_TEMPLATES, applyTemplate, buildProjectFromTemplate, createClip, createTrack, evaluate, secondsToFrames, sortedScenes, validateSnapshot, type ProjectSnapshot, type ModelInfo } from '../src/lib/media-scene';
import { applyStyle } from '../src/lib/media-scene/style';
import { frameDelta, loopSeam, loopVariantFrom, loopVariantOf } from '../src/lib/media-scene/loop';
import { listedTemplates, outroDefaultOn, skippedChecksOf, isLoopTemplate, templateUsable } from '../src/lib/media-scene/templates';
import { runQualityCheck } from '../src/lib/media-scene/quality';
import { findStyle } from '../src/lib/media-scene/style';
import { gridModel } from './media-scene-fixture';

const FPS = 30;
const model = gridModel();
const models = { model } as Record<string, ModelInfo>;
const build = (variant?: string, o: Record<string, unknown> = {}): ProjectSnapshot =>
  buildProjectFromTemplate('infinite-loop', { aspect: '9:16', hasModel: true, hasBuildSteps: true, model, title: 'Winter Cottage', creator: 'brickmaker', partCount: 48, ...(variant ? { variant } : {}), ...o }).snapshot;

describe('infinite-loop template', () => {
  it('is a loop template with its own defaults: six seconds, no ending card by default, ending and rhythm checks skipped, listed only with the v3 flag', () => {
    const t = MEDIA_TEMPLATES.find((x) => x.slug === 'infinite-loop')!;
    expect(t.durationS).toBe(LOOP_CONFIG.seconds); expect(LOOP_CONFIG.seconds).toBe(6);
    expect(isLoopTemplate('infinite-loop')).toBe(true); expect(isLoopTemplate('cinematic-reveal')).toBe(false);
    expect(outroDefaultOn('infinite-loop')).toBe(false); expect(outroDefaultOn('cinematic-reveal')).toBe(true);
    expect(skippedChecksOf('infinite-loop')).toEqual(['ending', 'rhythm']); expect(skippedChecksOf('hero-reveal')).toEqual([]);
    expect(listedTemplates({ v3: false }).some((x) => x.slug === 'infinite-loop')).toBe(false);
    expect(listedTemplates({ v3: true }).some((x) => x.slug === 'infinite-loop')).toBe(true);
    expect(templateUsable('infinite-loop', { v3: false })).toBe(false); expect(templateUsable('infinite_loop', { v3: true })).toBe(true);
    expect(t.variants?.map((v) => v.slug)).toEqual([...LOOP_SHOWN_VARIANTS]); // 목록에는 Build and break를 숨긴다 (첫 공개 결정) — 엔진은 셋 다 만든다
    expect(LOOP_HIDDEN_VARIANTS).toEqual(['build-break']); expect(LOOP_SHOWN_VARIANTS).toEqual(['orbit', 'expand-collapse']);
  });

  it('flag off = twelve templates (Cinematic Assembly takes the place of Instructions Promo, Exploded · Dynamic Assembly follow it, nothing else changed)', () => {
    expect(listedTemplates({ v3: false }).map((x) => x.slug)).toEqual(['cinematic-assembly', 'exploded-assembly', 'dynamic-assembly', 'cinematic-reveal', 'hero-reveal', 'assembly-preview', 'build-timelapse', 'before-after', 'detail-reveal', 'final-brick', 'technique-tutorial', 'photo-carousel']);
  });

  for (const variant of LOOP_VARIANTS) describe(variant, () => {
    const s = build(variant);
    it('is a valid six-second project with no text, and the variant is read back from the scenes', () => {
      const v = validateSnapshot(s); expect(v.ok, JSON.stringify(v)).toBe(true);
      expect(s.durationFrames).toBe(secondsToFrames(6, FPS)); expect(s.templateSlug).toBe('infinite-loop');
      expect(s.tracks.filter((t) => t.type === 'text')).toEqual([]);
      expect(sortedScenes(s.scenes).reduce((n, x) => n + x.durationFrames, 0)).toBe(s.durationFrames);
      expect(sortedScenes(s.scenes).length).toBe(variant === 'build-break' ? 2 : 1);
      expect(loopVariantOf(s)).toBe(variant);
    });
    it('passes the seam check: last frame → first frame changes no more than 1.5x a normal frame step', () => {
      const r = loopSeam(s, { models })!;
      expect(r.max).toBe(1.5);
      expect(r.ok, JSON.stringify(r)).toBe(true);
      expect(r.ratio).toBeLessThanOrEqual(1.5);
    });
    it('starts and ends on the same frame of motion (parts at rest at both ends)', () => {
      const a = evaluate(s, 0, { models })!, b = evaluate(s, s.durationFrames - 1, { models })!;
      expect(Object.keys(a.model!.instances).length).toBeLessThanOrEqual(variant === 'build-break' ? model.instances.length : 0);
      if (variant !== 'orbit') expect(b.model!.instances).toEqual({});
    });
  });

  it('orbit: turns 360 (D-1)/D degrees, linear, with a fixed elevation and no camera arc', () => {
    const s = build('orbit'); const D = s.durationFrames; const o = s.scenes[0]!.cameraTrack.options;
    expect(o.turnDeg).toBeCloseTo((360 * (D - 1)) / D, 9); expect(o.easing).toBe('linear'); expect(o.turntable).toBeUndefined();
    const els = [0, 20, 45, 90, 135, D - 1].map((f) => { const c = evaluate(s, f, { models })!.camera!; const v = [0, 1, 2].map((i) => c.position[i]! - c.target[i]!); return (Math.asin(v[1]! / Math.hypot(v[0]!, v[1]!, v[2]!)) * 180) / Math.PI; });
    expect(Math.max(...els) - Math.min(...els)).toBeLessThan(0.5); // 고도는 내내 같다 (카메라 호 없음 — 거리는 모델 폭에 따라 ±몇 %만 맞춘다)
  });

  it('Orbit closes on long, flat and tall models too: the camera distance is periodic in the azimuth, so the seam step is a normal step (frame 179 → 0)', () => {
    for (const [min, max] of [[[-120, 0, -40], [120, 70, 40]], [[-30, 0, -200], [30, 90, 200]], [[-60, 0, -60], [60, 260, 60]], [[-200, 0, -35], [200, 20, 35]]] as const) {
      const big = { ...model, bounds: { min: [...min], max: [...max] } } as ModelInfo;
      for (const aspect of ['9:16', '16:9', '1:1'] as const) {
        const s = buildProjectFromTemplate('infinite-loop', { aspect, hasModel: true, hasBuildSteps: true, model: big, title: 'x', creator: 'y', partCount: 48, variant: 'orbit' }).snapshot;
        const r = loopSeam(s, { models: { model: big } as Record<string, ModelInfo> })!;
        expect(r.ok, `${aspect} ${min}/${max}: ratio ${r.ratio}`).toBe(true); expect(r.ratio).toBeLessThan(1.5); // 듬성한 키프레임(한 바퀴 8개): 옛 1.3 → 1.5 = 제품 검사 한도 그대로 (최악 16:9 긴 모델 1.497, 나머지 ≤ 1.32)
      }
    }
  });

  it('the seam check catches a loop that does not close (a half turn)', () => {
    const s = build('orbit'); const sc = s.scenes[0]!;
    const broken: ProjectSnapshot = { ...s, scenes: [{ ...sc, cameraTrack: { ...sc.cameraTrack, options: { ...sc.cameraTrack.options, turnDeg: 180 } } }] };
    const r = loopSeam(broken, { models })!; expect(r.ok).toBe(false); expect(r.ratio).toBeGreaterThan(10);
  });

  it('the seam check catches parts that are still moving at the last frame', () => {
    const s = build('expand-collapse');
    const mid = evaluate(s, Math.round(s.durationFrames * 0.4), { models })!;
    expect(Object.keys(mid.model!.instances).length).toBeGreaterThan(0); // 가운데에서는 부품이 벌어져 있다 (모델 정보가 있을 때)
    expect(frameDelta(mid, evaluate(s, 0, { models })!, 64)).toBeGreaterThan(0.2);
  });

  it('a normal template is not a loop: the seam is not checked there and its quality report has no loop rule', () => {
    const s = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, title: 'Cottage', creator: 'me', partCount: 48 }).snapshot;
    const r = runQualityCheck({ snapshot: s, aspect: '9:16', bounds: model.bounds });
    expect(r.checked).not.toContain('loop_seam'); expect(r.notChecked).not.toContain('loop_seam'); expect(r.notChecked).toEqual(['blank_frame']);
  });

  it('quality of a loop: the seam is checked and passes; the ending and rhythm checks are skipped and their category leaves the score', () => {
    for (const v of LOOP_VARIANTS) {
      const r = runQualityCheck({ snapshot: build(v), aspect: '9:16', bounds: model.bounds, models });
      expect(r.checked).toContain('loop_seam'); expect(r.checked).not.toContain('ending'); expect(r.checked).not.toContain('rhythm');
      expect(r.items.filter((x) => x.severity === 'rework')).toEqual([]); expect(r.items.filter((x) => x.rule === 'loop_seam' || x.rule === 'ending' || x.rule === 'rhythm')).toEqual([]);
      expect(r.score.categories.find((c) => c.id === 'cta')!.checked).toBe(false);
      expect(r.score.points).toBe(r.score.possible);
    }
  });

  it('quality flags a broken loop with the "hitch at the seam" item (advice, never blocking)', () => {
    const s = build('orbit'); const sc = s.scenes[0]!;
    const broken: ProjectSnapshot = { ...s, scenes: [{ ...sc, cameraTrack: { ...sc.cameraTrack, options: { ...sc.cameraTrack.options, turnDeg: 180 } } }] };
    const r = runQualityCheck({ snapshot: broken, aspect: '9:16', bounds: model.bounds });
    const it = r.items.find((x) => x.rule === 'loop_seam')!;
    expect(it).toMatchObject({ severity: 'advice', title: 'The loop shows a hitch at the seam' });
    expect(r.score.points).toBeLessThan(r.score.possible);
  });

  it('unknown variants fall back to orbit (a variant name carried over from another template)', () => {
    expect(loopVariantFrom('radial')).toBe('orbit'); expect(loopVariantFrom(undefined)).toBe('orbit'); expect(loopVariantFrom('build-break')).toBe('build-break');
    expect(loopVariantOf(build('radial'))).toBe('orbit');
  });

  it('only a chosen variant is stored; the default and the unchosen leave direction empty', () => {
    expect(build().direction).toBeUndefined();
    expect(build('orbit').direction).toBeUndefined();
    expect(build('build-break').direction).toEqual({ frontYawDeg: null, motion: { variant: 'build-break' } });
  });

  it('music is trimmed to the loop and never fades out; photos only gives no model scene', () => {
    const s = build('orbit', { musicAssetId: 'song', hasBuildSteps: false }); const a = s.tracks.find((t) => t.type === 'audio')!;
    expect(a.clips[0]).toMatchObject({ startFrame: 0, durationFrames: s.durationFrames, fadeOutFrames: 0 });
    const photos = buildProjectFromTemplate('infinite-loop', { aspect: '9:16', hasModel: false, photos: ['p1'] });
    expect(photos.notes).toContain('no-media-yet');
  });

  it('switching to the loop from another template: six seconds, human text stays and fits, music is trimmed; switching back brings the new template’s text', () => {
    const base = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, hasBuildSteps: true, model, title: 'Cottage', creator: 'me', partCount: 48, musicAssetId: 'song' }).snapshot;
    const music = base.tracks.find((t) => t.type === 'audio')!;
    expect(music.clips[0]!.durationFrames).toBe(base.durationFrames);
    const r = applyTemplate(base, 'infinite-loop', 'keep-content', { hasBuildSteps: true, model, variant: 'expand-collapse' });
    expect(r.snapshot.durationFrames).toBe(secondsToFrames(6, FPS)); expect(r.snapshot.templateSlug).toBe('infinite-loop');
    expect(validateSnapshot(r.snapshot).ok).toBe(true);
    expect(r.snapshot.tracks.filter((t) => t.type === 'text')).toEqual([]);
    const a = r.snapshot.tracks.find((t) => t.type === 'audio')!.clips[0]!; expect(a.durationFrames).toBe(r.snapshot.durationFrames); expect(a.fadeOutFrames).toBe(0);
    expect(loopVariantOf(r.snapshot)).toBe('expand-collapse');
    const back = applyTemplate(r.snapshot, 'hero-reveal', 'keep-content', { hasBuildSteps: true, model });
    expect(back.snapshot.tracks.some((t) => t.type === 'text' && t.clips.length > 0)).toBe(true);
  });

  it('a variant stored by the person survives re-applying the loop (carried direction.motion.variant)', () => {
    const s = build('build-break');
    const again = applyTemplate(s, 'infinite-loop', 'keep-content', { hasBuildSteps: true, model });
    expect(loopVariantOf(again.snapshot)).toBe('build-break');
  });

  it('a style leaves the loop camera alone (it would break the seam), and the loop still closes', () => {
    for (const v of LOOP_VARIANTS) {
      const s = build(v); const out = applyStyle(s, 'cinematic-diorama' in {} ? 'cinematic-diorama' as never : (findStyle('premium-product') ? 'premium-product' : 'cinematic-diorama') as never);
      expect(out.ok).toBe(true); if (!out.ok) continue;
      expect(sortedScenes(out.snapshot.scenes).map((x) => x.cameraTrack.options.turnDeg)).toEqual(sortedScenes(s.scenes).map((x) => x.cameraTrack.options.turnDeg));
      expect(loopSeam(out.snapshot, { models })!.ok).toBe(true);
    }
  });

  it('an empty text track would not be added: a person-made track and clip stay but fit inside six seconds', () => {
    const base = build('orbit');
    const withText: ProjectSnapshot = { ...base, tracks: [...base.tracks, createTrack({ id: 'mine', type: 'text', name: 'Mine', clips: [createClip({ id: 'c', type: 'text', startFrame: 0, durationFrames: 60, text: { binding: 'custom', content: 'hi' }, box: { x: 0.1, y: 0.1, w: 0.5, h: 0.1 }, textStyle: { size: 48, weight: 700, color: '#fff', align: 'left' } })] })] };
    expect(validateSnapshot(withText).ok).toBe(true);
  });
});

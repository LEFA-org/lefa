// Media Lab v2 편집기 · Scene 패널 · 레일의 순수 동작 + 여는 편집기(mode) 규칙 (DB 없음)
import { describe, expect, it } from 'vitest';
import {
  SCENE_PANEL_CONFIG, applyTemplateLook, assetChoices, sceneSource, setSceneSource, templateLookOf, transitionChoices, transitionFor, transitionLimit,
} from '../src/lib/media-editor-scene';
import { editorHref, projectMode, startMode } from '../src/lib/media-project-config';
import { projectTemplateSlug } from '../src/lib/media-project-save';
import type { ProjectAsset, ProjectModel } from '../src/lib/media-projects';
import { applyTemplate, buildProjectFromTemplate, setSceneDuration, sortedScenes, validateSnapshot, type ProjectSnapshot } from '../src/lib/media-scene';

const M = '11111111-1111-4111-8111-111111111111';
const P1 = '22222222-2222-4222-8222-222222222222';
const P2 = '33333333-3333-4333-8333-333333333333';
const base = () => buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: M, photos: [P1], buildFirst: true }).snapshot; // 보여주기용 조립(장면 셋) — 단계 없는 모델은 기본이 외관 몽타주 (영상 연출 3.5 · 템플릿 통합 S2)
const scene = (s: ProjectSnapshot, i: number) => sortedScenes(s.scenes)[i]!;
const ok = (r: ReturnType<typeof setSceneSource>) => { if (!r.ok) throw new Error(r.reason); expect(validateSnapshot(r.snapshot).ok).toBe(true); return r.snapshot; };

describe('scene transitions', () => {
  it('limits the transition to the global cap, this scene and the scene before', () => {
    const s = base(); // 5 s · 7 s · 8 s at 30 fps
    expect(transitionLimit(s, 'scene-2')).toBe(60); // 2 s cap
    const short = ok(setSceneDuration(s, 'scene-1', 30)); // 1 s before scene 2
    expect(transitionLimit(short, 'scene-2')).toBe(30);
    expect(transitionLimit(s, 'nope')).toBe(0);
  });

  it('turns a transition on with the default length, keeps the current one, and clamps a picked length', () => {
    // 새 템플릿은 하드 컷 — 지금 길이를 지키는지 보려고 둘째 장면에 디졸브를 넣는다
    const b0 = base();
    const s = { ...b0, scenes: b0.scenes.map((x) => (x.id === 'scene-2' ? { ...x, transition: { type: 'cross-dissolve' as const, durationFrames: 15 } } : x)) };
    expect(scene(s, 0).transition.type).toBe('cut');
    expect(transitionFor(s, 'scene-1', 'fade')).toEqual({ type: 'fade', durationFrames: SCENE_PANEL_CONFIG.transitionSeconds * 30 });
    expect(transitionFor(s, 'scene-2', 'slide')).toEqual({ type: 'slide', durationFrames: scene(s, 1).transition.durationFrames });
    expect(transitionFor(s, 'scene-2', 'fade', 1.5)).toEqual({ type: 'fade', durationFrames: 45 });
    expect(transitionFor(s, 'scene-2', 'fade', 9)).toEqual({ type: 'fade', durationFrames: 60 });
    expect(transitionFor(s, 'scene-2', 'cut', 1)).toEqual({ type: 'cut', durationFrames: 0 });
    expect(transitionFor(s, 'nope', 'fade')).toBeNull();
  });

  it('offers only lengths that fit, plus the current one', () => {
    const s = base();
    expect(transitionChoices(s, 'scene-2')).toEqual([0.25, 0.5, 0.75, 1, 1.5, 2]);
    const short = ok(setSceneDuration(s, 'scene-1', 30));
    expect(transitionChoices(short, 'scene-2')).toEqual([0.25, 0.5, 0.75, 1]);
    expect(transitionChoices(s, 'scene-1')).toEqual([0.25, 0.5, 0.75, 1, 1.5, 2]); // cut: no current value added
  });
});

describe('scene source (model or photo)', () => {
  it('puts a photo on a model scene and back, keeping the camera for later', () => {
    const s = base();
    expect(sceneSource(s, 'scene-2')).toEqual({ kind: 'model', assetId: M });
    const photo = ok(setSceneSource(s, 'scene-2', { kind: 'image', assetId: P1 }));
    expect(scene(photo, 1)).toMatchObject({ kind: 'media', assetRefs: [P1], mediaMotion: SCENE_PANEL_CONFIG.mediaMotion });
    expect(scene(photo, 1).cameraTrack).toEqual(scene(s, 1).cameraTrack);
    expect(sceneSource(photo, 'scene-2')).toEqual({ kind: 'image', assetId: P1 });
    const back = ok(setSceneSource(photo, 'scene-2', { kind: 'model', assetId: M }));
    expect(scene(back, 1)).toMatchObject({ kind: 'model', assetRefs: [M], mediaMotion: null, cameraTrack: scene(s, 1).cameraTrack });
    expect(back.scenes.map((x) => x.startFrame)).toEqual(s.scenes.map((x) => x.startFrame));
  });

  it('adds a project photo the snapshot did not list yet, and refuses a kind mismatch or a missing scene', () => {
    const s = base();
    const next = ok(setSceneSource(s, 'scene-1', { kind: 'image', assetId: P2 }));
    expect(next.assets).toContainEqual({ id: P2, kind: 'image' });
    expect(setSceneSource(s, 'scene-1', { kind: 'image', assetId: M })).toEqual({ ok: false, reason: 'out-of-range' });
    expect(setSceneSource(s, 'nope', { kind: 'image', assetId: P1 })).toEqual({ ok: false, reason: 'not-found' });
  });

  it('gives a photo-born scene an orbit when it gets the model', () => {
    const photos = buildProjectFromTemplate('cinematic-reveal', { aspect: '1:1', hasModel: false, photos: [P1] }).snapshot;
    expect(scene(photos, 0).cameraTrack.preset).toBeNull();
    const m = ok(setSceneSource(photos, 'scene-1', { kind: 'model', assetId: M }));
    expect(scene(m, 0).cameraTrack.preset).toBe('orbit');
  });

  it('lists the ready model (by its snapshot id) and ready photos and videos only', () => {
    const asset = (id: string, kind: ProjectAsset['kind'], status: ProjectAsset['status'] = 'ready'): ProjectAsset => ({ id, kind, name: id.slice(0, 4), bytes: 1, status, url: `/files/${id}`, durationS: null, error: null, fromWork: false });
    const model = { revisionId: 'r', version: 4, title: 'Elephant', state: 'ready' } as ProjectModel;
    const list = assetChoices(base(), [asset(P1, 'image'), asset(P2, 'image', 'failed'), asset('v', 'video'), asset('a', 'audio')], model);
    expect(list.map((a) => [a.kind, a.id])).toEqual([['model', M], ['image', P1], ['video', 'v']]);
    expect(list[0]).toMatchObject({ name: 'Elephant', version: 4 });
    expect(assetChoices(base(), [], { ...model, state: 'converting' })).toEqual([]);
  });
});

describe('template look for one scene', () => {
  it('sets background, camera move and transition from the template, leaving the rest of the project', () => {
    const s = base();
    expect(templateLookOf(s, 'scene-2')).toBe('cinematic-reveal');
    const r = ok(applyTemplateLook(s, 'scene-2', 'instructions-promo-light'));
    const ref = scene(buildProjectFromTemplate('instructions-promo-light', { aspect: '9:16', hasModel: true }).snapshot, 1);
    expect(scene(r, 1).environment.background).toBe('warm_paper');
    expect(scene(r, 1).cameraTrack).toEqual({ ...ref.cameraTrack, keyframes: [] });
    expect(scene(r, 1).transition).toEqual(ref.transition);
    expect(scene(r, 1).animationTracks).toEqual(scene(s, 1).animationTracks);
    expect(scene(r, 0)).toEqual(scene(s, 0));
    expect(r.tracks).toEqual(s.tracks);
    expect(templateLookOf(r, 'scene-2')).toBe('instructions-promo-light');
    expect(templateLookOf(r, 'scene-1')).toBe('cinematic-reveal');
  });

  it('keeps a photo scene’s camera alone and wraps around when there are more scenes than the template has', () => {
    const s = ok(setSceneSource(base(), 'scene-3', { kind: 'image', assetId: P1 }));
    const r = ok(applyTemplateLook(s, 'scene-3', 'instructions-promo-light'));
    expect(scene(r, 2).cameraTrack).toEqual(scene(s, 2).cameraTrack);
    expect(scene(r, 2).environment.background).toBe('warm_paper');
    expect(applyTemplateLook(s, 'nope', 'instructions-promo-light')).toEqual({ ok: false, reason: 'not-found' });
  });

  it('reports a hand-edited scene as no template look', () => {
    const s = base();
    const sc = scene(s, 0);
    const edited = { ...s, scenes: s.scenes.map((x) => (x.id === sc.id ? { ...x, environment: { ...x.environment, background: 'sky' as const } } : x)) };
    expect(templateLookOf(edited, sc.id)).toBeNull();
  });
});

describe('which editor a project opens in', () => {
  it('starts template projects in Quick and blank ones in Advanced; a stored mode wins', () => {
    expect(startMode('cinematic_reveal')).toBe('quick');
    expect(startMode('blank')).toBe('advanced');
    expect(startMode('something-else')).toBe('advanced');
    expect(projectMode({ mode: null, template: 'instructions_promo_light' })).toBe('quick');
    expect(projectMode({ mode: 'advanced', template: 'instructions_promo_light' })).toBe('advanced');
    // 지운 템플릿(템플릿 통합 A)의 옛 프로젝트도 Quick으로 — 빈 프로젝트(Advanced)로 열리지 않는다
    for (const old of ['satisfying_build', 'technical_showcase_light']) expect(projectMode({ mode: null, template: old })).toBe('quick');
    expect(editorHref({ id: 'x', mode: 'quick', template: 'blank' })).toBe('/studio/media/projects/x/quick');
    expect(editorHref({ id: 'x', mode: null, template: 'blank' })).toBe('/studio/media/projects/x/edit');
  });

  it('maps a snapshot template back to the project column, ignoring unknown ones', () => {
    expect(projectTemplateSlug('cinematic-reveal')).toBe('cinematic_reveal');
    expect(projectTemplateSlug('instructions-promo-light')).toBe('instructions_promo_light');
    // 지운 템플릿은 옮겨 간 템플릿으로 (저장하면 열이 저절로 이사한다)
    expect(projectTemplateSlug('technical-showcase-light')).toBe('cinematic_reveal');
    expect(projectTemplateSlug('satisfying-build')).toBe('cinematic_reveal');
    expect(projectTemplateSlug(null)).toBeNull();
    expect(projectTemplateSlug('blank')).toBeNull();
    expect(projectTemplateSlug('made-up')).toBeNull();
    // applyTemplate keeps the slug the column follows
    expect(projectTemplateSlug(applyTemplate(base(), 'instructions-promo-light', 'keep-content').snapshot.templateSlug)).toBe('instructions_promo_light');
  });
});

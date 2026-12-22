// Media Lab v2 편집기 · Scene 패널 · 레일의 순수 동작 + 여는 편집기(mode) 규칙 (DB 없음)
import { describe, expect, it } from 'vitest';
import {
  SCENE_PANEL_CONFIG, applyTemplateLook, applyTransitionToAll, assetChoices, minTransitionFrames, retimeTransition, sceneSource, setSceneSource, templateLookOf, transitionChoices, transitionFor, transitionLimit,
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
  // 장면 길이를 정해 둔다 (3 s · 7 s · 8 s) — 한도 규칙을 값으로 확인하려고
  const sized = () => { let s = base(); for (const [id, sec] of [['scene-1', 3], ['scene-2', 7], ['scene-3', 8]] as const) s = ok(setSceneDuration(s, id, sec * 30)); return s; };

  it('limits the transition to the global cap, this scene, the scene before, and half of the shorter of the two', () => {
    const s = sized();
    expect(transitionLimit(s, 'scene-2')).toBe(45); // 2 s cap · 3 s before → half of 3 s
    expect(transitionLimit(s, 'scene-3')).toBe(60); // 2 s cap · 7 s before → the 2 s cap
    const short = ok(setSceneDuration(s, 'scene-1', 30)); // 1 s before scene 2
    expect(transitionLimit(short, 'scene-2')).toBe(15);
    expect(transitionLimit(s, 'nope')).toBe(0);
  });

  it('turns a transition on with the default length, keeps the current one, and clamps a picked length', () => {
    // 새 템플릿은 하드 컷 — 지금 길이를 지키는지 보려고 셋째 장면에 디졸브를 넣는다
    const b0 = sized();
    const s = { ...b0, scenes: b0.scenes.map((x) => (x.id === 'scene-3' ? { ...x, transition: { type: 'cross-dissolve' as const, durationFrames: 15 } } : x)) };
    expect(scene(s, 0).transition.type).toBe('cut');
    expect(transitionFor(s, 'scene-2', 'fade')).toEqual({ type: 'fade', durationFrames: SCENE_PANEL_CONFIG.transitionSeconds * 30 });
    expect(transitionFor(s, 'scene-3', 'slide')).toEqual({ type: 'slide', durationFrames: 15 });
    expect(transitionFor(s, 'scene-3', 'fade', 1.5)).toEqual({ type: 'fade', durationFrames: 45 });
    expect(transitionFor(s, 'scene-3', 'fade', 9)).toEqual({ type: 'fade', durationFrames: 60 });
    expect(transitionFor(s, 'scene-2', 'fade', 9)).toEqual({ type: 'fade', durationFrames: 45 }); // half of the 3 s scene before
    expect(transitionFor(s, 'scene-3', 'cut', 1)).toEqual({ type: 'cut', durationFrames: 0 });
    expect(transitionFor(s, 'nope', 'fade')).toBeNull();
  });

  it('stores a new effect as its closest old type plus kind, and a direction only when it is not the default', () => {
    const s = sized();
    expect(transitionFor(s, 'scene-3', 'wipe', 1)).toEqual({ type: 'slide', kind: 'wipe', durationFrames: 30 });
    expect(transitionFor(s, 'scene-3', 'push', 1, 'up')).toEqual({ type: 'slide', kind: 'push', dir: 'up', durationFrames: 30 });
    expect(transitionFor(s, 'scene-3', 'flash', 1)).toEqual({ type: 'fade', kind: 'flash', durationFrames: 30 });
    expect(transitionFor(s, 'scene-3', 'slide', 1, 'right')).toEqual({ type: 'slide', durationFrames: 30 }); // same shape the old code wrote
    expect(transitionFor(s, 'scene-3', 'slide', 1, 'left')).toEqual({ type: 'slide', dir: 'left', durationFrames: 30 });
    expect(transitionFor(s, 'scene-3', 'fade', 1, 'left')).toEqual({ type: 'fade', durationFrames: 30 }); // no direction for a fade
    // every shape it writes is a project the validator opens
    for (const c of ['fade', 'cross-dissolve', 'slide', 'zoom', 'wipe', 'push', 'flash'] as const) {
      const t = transitionFor(s, 'scene-3', c, 1, 'down')!;
      expect(validateSnapshot({ ...s, scenes: s.scenes.map((x) => (x.id === 'scene-3' ? { ...x, transition: t } : x)) }).ok, c).toBe(true);
    }
  });

  it('keeps the direction when the effect changes, and retimes within the limit and the minimum', () => {
    const s0 = sized(); const t = transitionFor(s0, 'scene-3', 'push', 1, 'left')!;
    const s = { ...s0, scenes: s0.scenes.map((x) => (x.id === 'scene-3' ? { ...x, transition: t } : x)) };
    expect(transitionFor(s, 'scene-3', 'wipe')).toEqual({ type: 'slide', kind: 'wipe', dir: 'left', durationFrames: 30 });
    expect(retimeTransition(s, 'scene-3', 45)).toEqual({ ...t, durationFrames: 45 });
    expect(retimeTransition(s, 'scene-3', 999)!.durationFrames).toBe(60);
    expect(retimeTransition(s, 'scene-3', 0)!.durationFrames).toBe(minTransitionFrames(30));
    expect(retimeTransition(s, 'scene-2', 10)).toBeNull(); // a cut has no length
  });

  it('applies one transition to every scene but the first, shortening where it cannot fit', () => {
    const s0 = sized(); const t = transitionFor(s0, 'scene-3', 'push', 2, 'up')!; // 2 s fits the 7 s neighbour, not 3 s
    const s = { ...s0, scenes: s0.scenes.map((x) => (x.id === 'scene-3' ? { ...x, transition: t } : x)) };
    const r = applyTransitionToAll(s, 'scene-3')!;
    expect(validateSnapshot(r.snapshot).ok).toBe(true);
    expect(scene(r.snapshot, 0).transition).toEqual({ type: 'cut', durationFrames: 0 });
    expect(scene(r.snapshot, 1).transition).toEqual({ ...t, durationFrames: 45 }); // half of the 3 s scene
    expect(scene(r.snapshot, 2).transition).toEqual(t);
    expect(r).toMatchObject({ changed: 1, shortened: 1 });
    // applying a cut clears the others, and the first scene has nothing to copy from
    const cutOn = { ...r.snapshot, scenes: r.snapshot.scenes.map((x) => (x.id === 'scene-3' ? { ...x, transition: { type: 'cut' as const, durationFrames: 0 } } : x)) };
    expect(scene(applyTransitionToAll(cutOn, 'scene-3')!.snapshot, 1).transition).toEqual({ type: 'cut', durationFrames: 0 });
    expect(applyTransitionToAll(s, 'scene-1')).toBeNull();
    expect(applyTransitionToAll(s, 'nope')).toBeNull();
  });

  it('offers only lengths that fit, plus the current one', () => {
    const s = sized();
    expect(transitionChoices(s, 'scene-3')).toEqual([0.25, 0.5, 0.75, 1, 1.5, 2]);
    expect(transitionChoices(s, 'scene-2')).toEqual([0.25, 0.5, 0.75, 1, 1.5]);
    const short = ok(setSceneDuration(s, 'scene-1', 30));
    expect(transitionChoices(short, 'scene-2')).toEqual([0.25, 0.5]);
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
  // 셋째 장면(또는 둘째)의 배경만 손으로 따뜻한 종이색으로 바꿔 둔다 — 템플릿의 배경이 그것을 되돌리는지 보려고 (모델 템플릿은 모두 어두운 스튜디오라 같은 색으로는 구별되지 않는다)
  const warmed = (s: ProjectSnapshot, id: string): ProjectSnapshot => ({ ...s, scenes: s.scenes.map((x) => (x.id === id ? { ...x, environment: { ...x.environment, background: 'warm_paper' as const } } : x)) });

  it('sets background, camera move and transition from the template, leaving the rest of the project', () => {
    const s = warmed(base(), 'scene-2');
    expect(templateLookOf(base(), 'scene-2')).toBe('cinematic-reveal');
    const r = ok(applyTemplateLook(s, 'scene-2', 'exploded-view'));
    const ref = scene(buildProjectFromTemplate('exploded-view', { aspect: '9:16', hasModel: true }).snapshot, 1);
    expect(scene(r, 1).environment.background).toBe(ref.environment.background); expect(ref.environment.background).not.toBe('warm_paper'); // 손으로 바꾼 배경이 템플릿 배경으로 돌아왔다
    expect(scene(r, 1).cameraTrack).toEqual({ ...ref.cameraTrack, keyframes: [] });
    expect(scene(r, 1).cameraTrack).not.toEqual(scene(s, 1).cameraTrack);
    expect(scene(r, 1).transition).toEqual(ref.transition);
    expect(scene(r, 1).animationTracks).toEqual(scene(s, 1).animationTracks);
    expect(scene(r, 0)).toEqual(scene(s, 0));
    expect(r.tracks).toEqual(s.tracks);
    expect(templateLookOf(r, 'scene-2')).toBe('exploded-view');
    expect(templateLookOf(r, 'scene-1')).toBe('cinematic-reveal');
  });

  it('keeps a photo scene’s camera alone and wraps around when there are more scenes than the template has', () => {
    const s = warmed(ok(setSceneSource(base(), 'scene-3', { kind: 'image', assetId: P1 })), 'scene-3');
    const r = ok(applyTemplateLook(s, 'scene-3', 'exploded-view'));
    expect(scene(r, 2).cameraTrack).toEqual(scene(s, 2).cameraTrack);
    const ref3 = buildProjectFromTemplate('exploded-view', { aspect: '9:16', hasModel: true }).snapshot;
    expect(scene(r, 2).environment.background).toBe(scene(ref3, Math.min(2, ref3.scenes.length - 1)).environment.background); // 손으로 바꾼 따뜻한 종이색이 템플릿 배경으로 돌아왔다
    expect(scene(r, 2).environment.background).not.toBe('warm_paper');
    expect(applyTemplateLook(s, 'nope', 'exploded-view')).toEqual({ ok: false, reason: 'not-found' });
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
    // 지운 템플릿은 옮겨 간 템플릿으로 (저장하면 열이 저절로 이사한다) — 설명서 홍보 둘과 Cinematic Assembly는 쇼케이스로
    expect(projectTemplateSlug('instructions-promo-light')).toBe('cinematic_reveal');
    expect(projectTemplateSlug('instructions-promo')).toBe('cinematic_reveal');
    expect(projectTemplateSlug('cinematic-assembly')).toBe('cinematic_reveal');
    expect(projectTemplateSlug('technical-showcase-light')).toBe('cinematic_reveal');
    expect(projectTemplateSlug('satisfying-build')).toBe('cinematic_reveal');
    expect(projectTemplateSlug(null)).toBeNull();
    expect(projectTemplateSlug('blank')).toBeNull();
    expect(projectTemplateSlug('made-up')).toBeNull();
    // applyTemplate keeps the slug the column follows
    expect(projectTemplateSlug(applyTemplate(base(), 'exploded-view', 'keep-content').snapshot.templateSlug)).toBe('exploded_view');
  });
});

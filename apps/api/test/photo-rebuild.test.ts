// Photo Mode → Media Lab 이미지 (D30) 순수 규칙: 빛 방위 보정(촬영과 Media Lab이 같은 월드 방향) · 재현 가능 판정 · 장면 만들기 · 다시 촬영의 장면 바꾸기 · 시작 방식 정하기
import { describe, expect, it } from 'vitest';
import { checkStill, evaluate, heroAzimuth, lightRig, modelInfoOf, stillNormalize, validateSnapshot, type ProjectSnapshot } from '../src/lib/media-scene';
import { stillViewOf, setStillView } from '../src/lib/media-scene/still-view';
import { PHOTO_CONFIG, SHOT_SNAPSHOT_VERSION, changeEnvironment, compileLook, defaultLook, lightAnchor, type ShotSnapshot } from '../src/lib/photo';
import { ASPECT_TOLERANCE, decideMode, exactAspect, lightAzimuthFor, nearestAspect, notReproducible, photoSnapshot, rebuildLook, swapPhoto } from '../src/lib/photo/photo-rebuild';

const shot = (o: { position?: [number, number, number]; env?: 'bright_studio' | 'dark_studio' | 'soft_daylight' | 'solid'; az?: number; frontYawDeg?: number | null; aspect?: ShotSnapshot['frame']['aspect']; ratio?: number } = {}): ShotSnapshot => ({
  v: SHOT_SNAPSHOT_VERSION, renderer: PHOTO_CONFIG.rendererVersion,
  model: { space: 'model-mm-y-up', revisionId: 'rev-1', frontYawDeg: o.frontYawDeg === undefined ? null : o.frontYawDeg, bounds: { min: [-100, 0, -100], max: [100, 200, 100] } },
  camera: { position: o.position ?? [300, 200, 400], target: [0, 100, 0], rollDeg: 0, projection: { kind: 'perspective', fovDeg: 40 } },
  lens: 'standard', frame: { aspect: o.aspect ?? '4:5', ratio: o.ratio ?? 0.8 }, quality: 'default',
  look: { ...changeEnvironment(defaultLook('bright_studio'), o.env ?? 'bright_studio'), ...(o.az === undefined ? {} : { azimuthDeg: o.az }) }, material: 'realistic', focus: { partId: null }, effect: { kind: 'none' },
});
const near = (a: readonly number[], b: readonly number[]) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i]!, 5));

describe('빛 방위 보정: 촬영의 빛 = 다시 그린 장면의 빛', () => {
  it('카메라 방위 · 영웅 각도 · 정면 · 환경을 바꿔 가며 월드 빛 방향이 정확히 같다', () => {
    let checked = 0;
    for (const az of [0, 30, 75, 120, 180, 235, 300, 345]) for (const el of [-10, 5, 25, 60]) for (const front of [null, 40, -130]) for (const env of ['bright_studio', 'dark_studio', 'soft_daylight', 'solid'] as const) for (const hero of [35, 0, -90]) {
      const r = 500; const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
      const s = shot({ position: [Math.sin(a) * Math.cos(e) * r, 100 + Math.sin(e) * r, Math.cos(a) * Math.cos(e) * r], env, frontYawDeg: front });
      const photo = compileLook(s.look, s.material, s.model.frontYawDeg).lights.lights.map((l) => l.direction);
      const rb = rebuildLook(s, hero)!;
      const media = lightRig(rb.environment.lighting, rb.pose, { heroDeg: hero, background: rb.environment.background }).lights.map((l) => l.direction);
      photo.forEach((d, i) => near(d, media[i]!));
      checked++;
    }
    expect(checked).toBe(8 * 4 * 3 * 4 * 3);
  });
  it('수직으로 내려다보는 카메라(방위 없음)도 같다', () => {
    const s = shot({ position: [0, 700, 0] });
    const rb = rebuildLook(s, 35)!;
    near(compileLook(s.look, s.material, null).lights.lights[0]!.direction, lightRig(rb.environment.lighting, rb.pose, { heroDeg: 35 }).lights[0]!.direction);
  });
  it('방위는 -180..180이고 이미 같은 기준이면(정면 0 · 카메라 영웅 각도) 그대로', () => {
    const v = lightAzimuthFor(35, { position: [Math.sin((35 * Math.PI) / 180) * 500, 100, Math.cos((35 * Math.PI) / 180) * 500], target: [0, 100, 0] }, null, 35);
    expect(v).toBeCloseTo(0, 5); // 카메라가 영웅 각도(35°)에 있고 촬영 방위 35° = anchor 0 + 35 → Media Lab 방위 0
    for (const x of [-170, 170, 0]) expect(Math.abs(lightAzimuthFor(x, { position: [300, 0, -300], target: [0, 0, 0] }, 120, 35))).toBeLessThanOrEqual(180);
  });
  it('anchor와 같은 기준: lightAnchor(frontYaw) 방위 = frontYaw', () => { expect(lightAnchor(40).position[0]).toBeCloseTo(Math.sin((40 * Math.PI) / 180), 6); });
});

describe('재현 가능 판정', () => {
  it('원근 · 기울기 0 · Realistic · 그림자 켬 · 불투명 · 4종 비율이면 다시 그릴 수 있다', () => { expect(notReproducible(shot())).toBeNull(); });
  it('직교 · 기울기 · Clean · 그림자 끔 · 투명 · 4종에 안 드는 현재 화면은 못 그린다', () => {
    const base = shot();
    expect(notReproducible({ ...base, camera: { ...base.camera, projection: { kind: 'orthographic', height: 400 } } })).toBe('orthographic');
    expect(notReproducible({ ...base, camera: { ...base.camera, rollDeg: 5 } })).toBe('roll');
    expect(notReproducible({ ...base, material: 'clean' })).toBe('material');
    expect(notReproducible({ ...base, look: { ...base.look, shadow: false } })).toBe('shadow-off');
    expect(notReproducible({ ...base, look: { ...base.look, transparent: true } })).toBe('transparent');
    expect(notReproducible(shot({ aspect: 'current', ratio: 1.3 }))).toBe('aspect');
    expect(rebuildLook({ ...base, material: 'clean' }, 35)).toBeNull();
  });
  it('현재 화면은 4종의 1.5% 안이면 그 비율', () => {
    expect(exactAspect(shot({ aspect: 'current', ratio: 0.8 * (1 + ASPECT_TOLERANCE / 2) }))).toBe('4:5');
    expect(exactAspect(shot({ aspect: 'current', ratio: 1 }))).toBe('1:1');
    expect(exactAspect(shot({ aspect: 'current', ratio: 0.9 }))).toBeNull();
    expect(exactAspect(shot({ aspect: '16:9', ratio: 16 / 9 }))).toBe('16:9');
    expect(nearestAspect(1.5)).toBe('16:9'); expect(nearestAspect(0.75)).toBe('4:5'); expect(nearestAspect(0.5)).toBe('9:16'); expect(nearestAspect(1.1)).toBe('1:1');
  });
});

describe('장면 만들기', () => {
  const info = modelInfoOf({ min: [-100, 0, -100], max: [100, 200, 100] }, [{ id: 'i1', step: 1, submodel: null, transform: null, color: null, part: null }] as never);
  const rebuilt = () => photoSnapshot({ shot: shot(), mode: 'rebuild', aspect: '4:5', assetId: 'model-1', photoRatio: null, title: 'House', creator: 'Mira' })!;
  it('rebuild: 모델 장면 하나 · 카메라는 촬영 자세 그대로 · 이미지 규칙과 검증을 통과한다', () => {
    const s = rebuilt();
    expect(s.assets).toEqual([{ id: 'model-1', kind: 'model' }]);
    const sc = s.scenes[0]!;
    expect(sc.kind).toBe('model'); expect(sc.cameraTrack.keyframes).toHaveLength(1);
    expect(sc.cameraTrack.keyframes[0]!.value).toEqual({ position: [300, 200, 400], target: [0, 100, 0], fov: 40 });
    expect(checkStill(stillNormalize(s))).toEqual([]);
    expect(validateSnapshot(stillNormalize(s)).ok).toBe(true);
    // evaluate()가 그리는 카메라도 촬영 자세 그대로, 빛은 촬영과 같다
    const f = evaluate(s, 0, { models: { 'model-1': info } } as never)!;
    expect(f.camera!.position).toEqual([300, 200, 400]); expect(f.camera!.fov).toBe(40);
    near(f.lights!.lights[0]!.direction, compileLook(shot().look, 'realistic', null).lights.lights[0]!.direction);
  });
  it('다시 그릴 수 없으면 rebuild는 null', () => { expect(photoSnapshot({ shot: { ...shot(), material: 'clean' }, mode: 'rebuild', aspect: '4:5', assetId: 'm', photoRatio: null, title: null, creator: null })).toBeNull(); });
  it('backdrop: 사진 장면 하나 · 비율이 맞으면 채우고 다르면 잘리지 않게(fit)', () => {
    const fill = photoSnapshot({ shot: shot(), mode: 'backdrop', aspect: '4:5', assetId: 'photo-1', photoRatio: 0.8, title: null, creator: null })!;
    expect(fill.scenes[0]).toMatchObject({ kind: 'media', assetRefs: ['photo-1'] }); expect(fill.scenes[0]!.mediaClip).toBeUndefined();
    const fit = photoSnapshot({ shot: shot(), mode: 'backdrop', aspect: '4:5', assetId: 'photo-1', photoRatio: 1.3, title: null, creator: null })!;
    expect(fit.scenes[0]!.mediaClip?.fit).toBe('fit');
    expect(validateSnapshot(stillNormalize(fit)).ok).toBe(true);
  });
  it('다시 촬영: 글자 · 로고 · 보정은 그대로, 사진 장면만 바뀐다', () => {
    const old = rebuilt();
    const text = { id: 'c1', type: 'text' as const, startFrame: 0, durationFrames: old.durationFrames, inFrame: 0, outFrame: old.durationFrames, targetIds: [], opacity: 1, fadeInFrames: 0, fadeOutFrames: 0, box: { x: 0.1, y: 0.1, w: 0.5, h: 0.1 }, text: { binding: 'custom' as const, content: 'Hello' }, textStyle: null, assetId: null, shape: null, audioGain: 1, muted: false };
    const withText: ProjectSnapshot = { ...old, assets: [...old.assets, { id: 'logo-1', kind: 'image' }], tracks: [{ id: 't1', type: 'text', name: 'Text', clips: [text], muted: false, hidden: false, locked: false } as never] };
    const next = photoSnapshot({ shot: shot({ position: [-200, 150, 300] }), mode: 'backdrop', aspect: '4:5', assetId: 'photo-2', photoRatio: 0.8, title: 'House', creator: 'Mira' })!;
    const swapped = swapPhoto(withText, next);
    expect(swapped.tracks).toEqual(withText.tracks);
    expect(swapped.assets.map((a) => a.id).sort()).toEqual(['logo-1', 'photo-2']); // 옛 모델 자산은 빠지고 로고는 남는다
    expect(swapped.scenes).toHaveLength(1);
    expect(swapped.scenes[0]).toMatchObject({ id: old.scenes[0]!.id, durationFrames: old.scenes[0]!.durationFrames, kind: 'media', assetRefs: ['photo-2'] });
  });
});

describe('편집기 시점 칩과 고정 자세', () => {
  it('촬영 자세의 고도가 칩에 보이고, 칩을 누르면 자세를 풀고 그 각도로', () => {
    const s = photoSnapshot({ shot: shot(), mode: 'rebuild', aspect: '4:5', assetId: 'm', photoRatio: null, title: null, creator: null })!;
    const el = (Math.asin(100 / Math.hypot(300, 100, 400)) * 180) / Math.PI;
    expect(stillViewOf(s)!.elevationDeg).toBeCloseTo(el, 5);
    expect(setStillView(s, {})).toBe(s);
    const moved = setStillView(s, { elevationDeg: 30 });
    expect(moved.scenes[0]!.cameraTrack).toMatchObject({ preset: 'orbit', keyframes: [], options: { elevationDeg: 30, turnDeg: 0 } });
    expect(stillViewOf(moved)!.elevationDeg).toBe(30);
    expect(validateSnapshot(stillNormalize(moved)).ok).toBe(true);
  });
});

describe('시작 방식 정하기', () => {
  const ok = { shot: shot(), hasFile: true, revisionId: 'r1', revisionReady: true, currentRevisionId: 'r1' };
  it('같은 버전 · 재현 가능이면 rebuild', () => { expect(decideMode(ok)).toEqual({ mode: 'rebuild' }); });
  it('버전이 바뀜 / 접근 불가 / 재현 불가 → backdrop + 까닭 (우선순위 순)', () => {
    expect(decideMode({ ...ok, currentRevisionId: 'r2' })).toEqual({ mode: 'backdrop', reason: 'model_changed' });
    expect(decideMode({ ...ok, revisionId: null })).toEqual({ mode: 'backdrop', reason: 'unavailable' });
    expect(decideMode({ ...ok, revisionReady: false })).toEqual({ mode: 'backdrop', reason: 'unavailable' });
    expect(decideMode({ ...ok, revisionReady: false, currentRevisionId: 'r2' })).toEqual({ mode: 'backdrop', reason: 'unavailable' });
    expect(decideMode({ ...ok, shot: { ...ok.shot, material: 'clean' } })).toEqual({ mode: 'backdrop', reason: 'not_reproducible' });
    expect(decideMode(ok, { rebuildDefault: false })).toEqual({ mode: 'backdrop', reason: 'not_reproducible' }); // 설정 스위치
    expect(decideMode(ok, { projectAspect: '16:9' })).toEqual({ mode: 'backdrop', reason: 'not_reproducible' }); // 다시 촬영: 프로젝트 비율과 다르다
    expect(decideMode(ok, { projectAspect: '4:5' })).toEqual({ mode: 'rebuild' });
  });
  it('사진 파일이 없는데 다시 그릴 수도 없으면 null', () => {
    expect(decideMode({ ...ok, hasFile: false, currentRevisionId: 'r2' })).toBeNull();
    expect(decideMode({ ...ok, hasFile: false })).toEqual({ mode: 'rebuild' });
  });
  it('heroAzimuth 기본값은 영웅 각도 35°', () => { expect(heroAzimuth({})).toBe(35); });
});

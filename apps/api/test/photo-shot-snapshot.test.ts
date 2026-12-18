// Photo Mode ShotSnapshot 계약 (lib/photo/shot-snapshot): 검증 · 클램프 · 정규화 · 멱등. 순수, DB 없음
import { describe, expect, it } from 'vitest';
import { PHOTO_CONFIG, SHOT_SNAPSHOT_MAX_BYTES, parseShotSnapshot, sameShot, SHOT_SNAPSHOT_VERSION, type ShotSnapshot } from '../src/lib/photo';

const base = (): ShotSnapshot => ({
  v: SHOT_SNAPSHOT_VERSION, renderer: PHOTO_CONFIG.rendererVersion,
  model: { space: 'model-mm-y-up', revisionId: 'rev_1', frontYawDeg: 20, bounds: { min: [-176, 0, -246.1], max: [136, 210.7, -3.6] } },
  camera: { position: [300, 200, 400], target: [0, 100, -100], rollDeg: 0, projection: { kind: 'perspective', fovDeg: 40 } },
  lens: 'standard', frame: { aspect: '16:9', ratio: 16 / 9 }, quality: 'default',
  look: { environment: 'bright_studio', solid: null, brightness: 1, azimuthDeg: 35, shadow: true, transparent: false },
  material: 'realistic', focus: { partId: null }, effect: { kind: 'none' },
});
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const ok = (v: unknown) => { const r = parseShotSnapshot(v); if (!r.ok) throw new Error(r.errors.join('; ')); return r; };
const errs = (v: unknown) => { const r = parseShotSnapshot(v); if (r.ok) throw new Error('expected failure'); return r.errors.join('\n'); };

describe('ShotSnapshot 검증', () => {
  it('정상 값은 그대로 통과하고 정규화는 멱등이다', () => {
    const r = ok(base());
    expect(r.clamped).toEqual([]);
    expect(r.snapshot.frame.ratio).toBe(1.7778); // 고정 비율은 비율표 값으로 맞춘다
    expect(ok(r.snapshot).snapshot).toEqual(r.snapshot);
    expect(sameShot(r.snapshot, ok(JSON.parse(JSON.stringify(r.snapshot))).snapshot)).toBe(true);
  });

  it('알 수 없는 필드는 어느 단계에서든 거절한다', () => {
    for (const mutate of [
      (s: any) => { s.extra = 1; }, (s: any) => { s.model.units = 'cm'; }, (s: any) => { s.camera.up = [0, 1, 0]; },
      (s: any) => { s.camera.projection.zoom = 2; }, (s: any) => { s.look.glow = true; }, (s: any) => { s.focus.name = 'x'; }, (s: any) => { s.frame.size = [1, 1]; },
    ]) { const s: any = clone(base()); mutate(s); expect(errs(s)).toContain('unknown field'); }
  });

  it('필수 필드 누락 · 틀린 타입 · 유한하지 않은 수는 거절한다', () => {
    const noLook: any = clone(base()); delete noLook.look; expect(errs(noLook)).toContain('snapshot.look');
    const badType: any = clone(base()); badType.camera.position = [1, 2]; expect(errs(badType)).toContain('snapshot.camera.position');
    const nan: any = clone(base()); nan.camera.position[0] = Number.NaN; expect(errs(nan)).toContain('finite number');
    const inf: any = clone(base()); inf.look.brightness = Infinity; expect(errs(inf)).toContain('finite number');
    const str: any = clone(base()); str.camera.rollDeg = '3'; expect(errs(str)).toContain('finite number');
    expect(errs(null)).toContain('object expected');
    expect(errs([])).toContain('object expected');
  });

  it('직렬화 크기 상한을 넘으면 거절한다', () => {
    const s: any = clone(base()); s.renderer = 'r'.repeat(40); expect(JSON.stringify(ok(s).snapshot).length).toBeLessThan(SHOT_SNAPSHOT_MAX_BYTES / 2);
    const big: any = clone(base()); big.extra = 'x'.repeat(SHOT_SNAPSHOT_MAX_BYTES); expect(errs(big)).toContain('larger than');
  });

  it('판 · 좌표계 · 효과 종류가 다르면 거절한다', () => {
    const v: any = clone(base()); v.v = 2; expect(errs(v)).toContain('snapshot.v');
    const sp: any = clone(base()); sp.model.space = 'model-m-z-up'; expect(errs(sp)).toContain('snapshot.model.space');
    const ef: any = clone(base()); ef.effect = { kind: 'blur' }; expect(errs(ef)).toContain('snapshot.effect.kind');
  });

  it('범위를 벗어난 수는 붙잡고 기록한다', () => {
    const s: any = clone(base()); s.look.brightness = 9; s.camera.projection.fovDeg = 3; s.frame.aspect = 'current'; s.frame.ratio = 99;
    const r = ok(s);
    expect(r.snapshot.look.brightness).toBe(PHOTO_CONFIG.lighting.intensity.max);
    expect(r.snapshot.camera.projection).toEqual({ kind: 'perspective', fovDeg: PHOTO_CONFIG.fovDeg.min });
    expect(r.snapshot.frame.ratio).toBe(PHOTO_CONFIG.currentRatio.max);
    expect(r.clamped).toEqual(expect.arrayContaining(['snapshot.look.brightness', 'snapshot.camera.projection.fovDeg', 'snapshot.frame.ratio']));
  });

  it('각도는 한 바퀴로 정규화하고 좌표는 3자리로 반올림한다', () => {
    const s: any = clone(base()); s.camera.rollDeg = 190; s.look.azimuthDeg = -540; s.model.frontYawDeg = 725; s.camera.position = [1.23456, 2, 3];
    const r = ok(s).snapshot;
    expect(r.camera.rollDeg).toBe(-170); expect(r.look.azimuthDeg).toBe(180); expect(r.model.frontYawDeg).toBe(5); expect(r.camera.position[0]).toBe(1.235);
  });

  it('고정 비율에서는 ratio를 믿지 않고 비율표로 맞춘다 (현재 화면만 값을 받는다)', () => {
    const s: any = clone(base()); s.frame = { aspect: '4:5', ratio: 3 };
    expect(ok(s).snapshot.frame.ratio).toBe(0.8);
    s.frame = { aspect: 'current', ratio: 1.3333333 };
    expect(ok(s).snapshot.frame.ratio).toBe(1.3333);
  });

  it('직교 카메라: 렌즈 이름은 지워지고 높이를 붙잡는다', () => {
    const s: any = clone(base()); s.camera.projection = { kind: 'orthographic', height: 250 }; s.lens = 'wide';
    const r = ok(s).snapshot; expect(r.lens).toBeNull(); expect(r.camera.projection).toEqual({ kind: 'orthographic', height: 250 });
    s.camera.projection.height = -5; expect(ok(s).snapshot.camera.projection).toEqual({ kind: 'orthographic', height: PHOTO_CONFIG.orthoHeight.min });
    s.camera.projection = { kind: 'fisheye' }; expect(errs(s)).toContain('snapshot.camera.projection.kind');
  });

  it('카메라 위치와 중심이 같으면 거절한다', () => {
    const s: any = clone(base()); s.camera.position = [0, 100, -100]; expect(errs(s)).toContain('position and target must differ');
  });

  it('단색이 아니면 solid는 null, 단색이면 빠진 solid는 기본색', () => {
    const s: any = clone(base()); s.look.solid = 'sunny'; expect(ok(s).snapshot.look.solid).toBeNull();
    s.look.environment = 'solid'; s.look.solid = null; expect(ok(s).snapshot.look.solid).toBe(PHOTO_CONFIG.defaultSolid);
    s.look.solid = 'sunny'; expect(ok(s).snapshot.look.solid).toBe('sunny');
    s.look.solid = 'studio_light'; expect(errs(s)).toContain('snapshot.look.solid');
  });

  it('투명 배경이어도 그림자 설정은 보관한다 (해제하면 복구)', () => {
    const s: any = clone(base()); s.look.transparent = true;
    const r = ok(s).snapshot; expect(r.look.transparent).toBe(true); expect(r.look.shadow).toBe(true);
  });

  it('초점 부품 id · 모델 상자 검증', () => {
    const s: any = clone(base()); s.focus.partId = 'p'.repeat(PHOTO_CONFIG.idMax + 1); expect(errs(s)).toContain('snapshot.focus.partId');
    const b: any = clone(base()); b.model.bounds = { min: [5, 0, 0], max: [1, 1, 1] }; expect(errs(b)).toContain('min must not exceed max');
    const n: any = clone(base()); n.model.bounds = null; n.model.revisionId = null; n.model.frontYawDeg = null; n.focus.partId = 'inst-12';
    const r = ok(n).snapshot; expect(r.model).toEqual({ space: 'model-mm-y-up', revisionId: null, frontYawDeg: null, bounds: null }); expect(r.focus.partId).toBe('inst-12');
  });
});

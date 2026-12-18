// 촬영 화면 설정 (S-D · photo-session.ts): 구역별 초기화 · 투명 잠금 · 초안 · 뷰어 변환 · 촬영 진행 상태. 순수, DB 없음
import { describe, expect, it } from 'vitest';
import {
  buildSnapshot, canApply, canStartShot, defaultSettings, fromViewerCamera, hasUnsavedShot, newRequestId, parseDraft, parseShotSnapshot, planShot, resetSection, sectionChanged,
  serializeDraft, setEnvironment, setTransparent, shadowLocked, toViewerCamera, viewerLookOf, type PhotoSettings,
} from '../src/lib/photo';

const REV = '11111111-1111-4111-8111-111111111111', WORK = '22222222-2222-4222-8222-222222222222';

describe('구역별 초기화', () => {
  it('처음에는 아무 구역도 바뀌지 않았다', () => {
    const s = defaultSettings();
    for (const k of ['environment', 'camera', 'material', 'output'] as const) expect(sectionChanged(s, k)).toBe(false);
  });
  it('한 구역만 되돌린다 — 다른 구역은 그대로', () => {
    let s = setEnvironment(defaultSettings(), 'dark_studio');
    s = { ...s, material: 'clean', lens: 'tele', aspect: '16:9' };
    const r = resetSection(s, 'material');
    expect(r.material).toBe('realistic'); expect(r.look.environment).toBe('dark_studio'); expect(r.lens).toBe('tele'); expect(r.aspect).toBe('16:9');
    const e = resetSection(s, 'environment');
    expect(e.look.environment).toBe('bright_studio'); expect(e.material).toBe('clean'); expect(e.aspect).toBe('16:9');
  });
  it('환경 초기화는 출력 구역의 투명 옵션을 건드리지 않는다, 출력 초기화는 투명을 끈다', () => {
    const s = setTransparent(setEnvironment(defaultSettings(), 'soft_daylight'), true);
    expect(resetSection(s, 'environment').look.transparent).toBe(true);
    const o = resetSection({ ...s, aspect: '1:1', quality: 'light' }, 'output');
    expect(o).toMatchObject({ aspect: 'current', quality: 'default' }); expect(o.look.transparent).toBe(false); expect(o.look.environment).toBe('soft_daylight');
  });
  it('환경을 바꾸면 밝기 · 빛 방향이 환경의 기본으로, 그림자 · 투명은 유지', () => {
    const s = setEnvironment({ ...defaultSettings(), look: { ...defaultSettings().look, shadow: false, transparent: true } }, 'dark_studio');
    expect(s.look).toMatchObject({ environment: 'dark_studio', shadow: false, transparent: true });
    expect(sectionChanged(s, 'environment')).toBe(true);
  });
});

describe('투명 배경 잠금 규칙', () => {
  it('투명을 켜면 바닥 · 그림자가 잠기고 껐다 켜면 처음 그림자 값이 돌아온다', () => {
    const base = defaultSettings();
    expect(viewerLookOf(base).floor?.visible).toBe(true);
    const t = setTransparent(base, true);
    expect(shadowLocked(t)).toBe(true); expect(viewerLookOf(t).floor).toMatchObject({ visible: false }); expect(viewerLookOf(t).background).toEqual({ type: 'transparent' });
    const back = setTransparent(t, false);
    expect(shadowLocked(back)).toBe(false); expect(viewerLookOf(back).floor?.visible).toBe(true); expect(back.look.shadow).toBe(true);
  });
  it('그림자를 꺼 둔 채 투명을 켰다 꺼도 꺼진 채다', () => {
    const s = { ...defaultSettings(), look: { ...defaultSettings().look, shadow: false } };
    expect(viewerLookOf(setTransparent(setTransparent(s, true), false)).floor?.visible).toBe(false);
  });
  it('투명이어도 조명은 유지된다', () => {
    expect(viewerLookOf(setTransparent(defaultSettings(), true)).lights.lights.length).toBeGreaterThan(0);
  });
});

describe('초안(localStorage)', () => {
  const s: PhotoSettings = { ...setEnvironment(defaultSettings(), 'solid'), material: 'clean', lens: 'wide', aspect: '4:5', quality: 'light', guides: true };
  it('저장한 값을 같은 작품 · 모델 버전에서 되살린다', () => {
    expect(parseDraft(serializeDraft(WORK, REV, s), WORK, REV)).toEqual(s);
  });
  it('다른 작품 · 다른 모델 버전 · 깨진 값은 버린다', () => {
    const raw = serializeDraft(WORK, REV, s);
    expect(parseDraft(raw, 'other', REV)).toBeNull(); expect(parseDraft(raw, WORK, 'other')).toBeNull();
    expect(parseDraft('{', WORK, REV)).toBeNull(); expect(parseDraft(null, WORK, REV)).toBeNull();
    expect(parseDraft(raw.replace('"clean"', '"shiny"'), WORK, REV)).toBeNull();
    expect(parseDraft(raw.replace('"light"', '"high"'), WORK, REV)).toBeNull(); // 꺼 둔 품질은 되살리지 않는다
  });
  it('범위를 벗어난 밝기 · 방향은 붙잡는다', () => {
    const raw = JSON.stringify({ ...JSON.parse(serializeDraft(WORK, REV, s)), settings: { ...s, look: { ...s.look, brightness: 99, azimuthDeg: -999 } } });
    const d = parseDraft(raw, WORK, REV)!; expect(d.look.brightness).toBe(2); expect(d.look.azimuthDeg).toBe(-180);
  });
});

describe('뷰어와의 모양 변환', () => {
  it('원근: 앱 ↔ 뷰어 왕복', () => {
    const app = fromViewerCamera({ position: [1, 2, 3], target: [0, 0, 0], fov: 33.333, roll: 4.567, projection: 'perspective' });
    expect(app).toEqual({ position: [1, 2, 3], target: [0, 0, 0], rollDeg: 4.57, projection: { kind: 'perspective', fovDeg: 33.33 } });
    expect(toViewerCamera(app)).toMatchObject({ fov: 33.33, roll: 4.57, projection: 'perspective' });
  });
  it('직교: 보이는 세로 절반 ↔ 세로 길이', () => {
    const app = fromViewerCamera({ position: [1, 2, 3], target: [0, 0, 0], fov: 40, projection: 'orthographic', orthoHalfHeight: 50 });
    expect(app.projection).toEqual({ kind: 'orthographic', height: 100 });
    expect(toViewerCamera(app)).toMatchObject({ projection: 'orthographic', orthoHalfHeight: 50 });
  });
});

describe('촬영 요청과 스냅샷', () => {
  const camera = fromViewerCamera({ position: [200, 120, 300], target: [0, 20, 0], fov: 40, roll: 0, projection: 'perspective' });
  const bounds = { min: [-50, 0, -50] as [number, number, number], max: [50, 80, 50] as [number, number, number] };
  it('저장할 수 있는 ShotSnapshot을 만든다 (서버 검증을 통과)', () => {
    const snap = buildSnapshot({ settings: { ...defaultSettings(), aspect: '16:9', lens: 'tele' }, revisionId: REV, frontYawDeg: null, bounds, camera, hostRatio: 1.4, focusPartId: null });
    const p = parseShotSnapshot(snap); expect(p.ok).toBe(true);
    expect(snap.frame).toEqual({ aspect: '16:9', ratio: 16 / 9 }); expect(snap.lens).toBe('tele');
  });
  it("'현재 화면'은 뷰어 비율을 그대로 (허용 범위로 붙잡는다), 직교는 렌즈가 없다", () => {
    expect(buildSnapshot({ settings: defaultSettings(), revisionId: REV, frontYawDeg: null, bounds: null, camera, hostRatio: 1.4, focusPartId: 'p1' }).frame.ratio).toBe(1.4);
    expect(buildSnapshot({ settings: defaultSettings(), revisionId: REV, frontYawDeg: null, bounds: null, camera, hostRatio: 99, focusPartId: null }).frame.ratio).toBe(2.5);
    const ortho = fromViewerCamera({ position: [1, 2, 3], target: [0, 0, 0], fov: 40, projection: 'orthographic', orthoHalfHeight: 30 });
    expect(buildSnapshot({ settings: defaultSettings(), revisionId: REV, frontYawDeg: null, bounds: null, camera: ortho, hostRatio: 1, focusPartId: null }).lens).toBeNull();
  });
  it('출력 크기 · 한도: 기본 2048, 한도를 넘으면 1024를 권한다 (동의 없이 바꾸지 않는다)', () => {
    const ok = planShot({ ...defaultSettings(), aspect: '16:9' }, 1.4); expect(ok.size).toEqual({ width: 2048, height: 1152 }); expect(ok.check.ok).toBe(true);
    const big = planShot({ ...defaultSettings(), aspect: '1:1' }, 1.4, { maxSide: 1500 });
    expect(big.check).toMatchObject({ ok: false, reason: 'side', suggest: 'light' });
  });
  it('요청 id는 서버 규칙(8~200자 \\w.-)에 맞고 매번 다르다', () => {
    const a = newRequestId(), b = newRequestId();
    expect(a).toMatch(/^[\w.-]{8,200}$/); expect(a).not.toBe(b);
  });
});

describe('촬영 진행 상태 (S3)', () => {
  it('렌더 중 · 저장 중에는 새 촬영을 막고 (중복 촬영 방지), 저장된 뒤에만 작품에 쓸 수 있다', () => {
    expect(canStartShot({ kind: 'idle' })).toBe(true); expect(canStartShot({ kind: 'rendering' })).toBe(false); expect(canStartShot({ kind: 'saving' })).toBe(false);
    expect(canStartShot({ kind: 'render_failed', code: 'X', suggest: null })).toBe(true);
    expect(canApply({ kind: 'saving' })).toBe(false); expect(canApply({ kind: 'save_failed', message: 'x', retryMaxLongSide: null })).toBe(false); expect(canApply({ kind: 'saved', resultId: 'r' })).toBe(true);
  });
  it('저장되지 않은 결과가 있으면 나갈 때 경고한다', () => {
    expect(hasUnsavedShot({ kind: 'idle' })).toBe(false); expect(hasUnsavedShot({ kind: 'saved', resultId: 'r' })).toBe(false);
    for (const k of ['rendering', 'saving'] as const) expect(hasUnsavedShot({ kind: k })).toBe(true);
    expect(hasUnsavedShot({ kind: 'save_failed', message: 'x', retryMaxLongSide: null })).toBe(true);
  });
});

import { isPrintedPart, keyToMove, orbitBy, panBy } from '../src/lib/photo';
describe('키보드 구도 조작 (photo-keys)', () => {
  it('방향키 = 회전, Shift+방향키 = 이동, +/- = 줌, 그 밖의 키 · 단축키는 무시', () => {
    expect(keyToMove({ key: 'ArrowLeft' })).toMatchObject({ kind: 'orbit' });
    expect(keyToMove({ key: 'ArrowUp', shiftKey: true })).toEqual({ kind: 'pan', right: 0, up: 1 });
    expect(keyToMove({ key: '+' })).toMatchObject({ kind: 'zoom', factor: expect.any(Number) });
    expect((keyToMove({ key: '-' }) as { factor: number }).factor).toBeGreaterThan(1);
    expect(keyToMove({ key: 'a' })).toBeNull(); expect(keyToMove({ key: 'ArrowLeft', metaKey: true })).toBeNull();
  });
  it('회전해도 보는 점까지의 거리가 같고 위아래는 수직을 넘지 않는다', () => {
    const t: [number, number, number] = [0, 10, 0], p: [number, number, number] = [100, 10, 0];
    const q = orbitBy(p, t, 30, 0);
    expect(Math.hypot(q[0], q[1] - 10, q[2])).toBeCloseTo(100, 6); expect(q[2]).not.toBeCloseTo(0, 2);
    const top = orbitBy(p, t, 0, 400); expect(top[1] - 10).toBeLessThan(100); expect(Math.hypot(top[0], top[1] - 10, top[2])).toBeCloseTo(100, 6);
  });
  it('이동은 카메라와 보는 점을 같이 옮긴다 (거리 · 방향 그대로)', () => {
    const t: [number, number, number] = [0, 0, 0], p: [number, number, number] = [0, 0, 100];
    const m = panBy(p, t, 1, 0);
    expect(m.target[0]).toBeGreaterThan(0); expect(m.position[0] - m.target[0]).toBeCloseTo(0, 9); expect(m.position[2] - m.target[2]).toBeCloseTo(100, 9);
    expect(panBy(p, t, 0, 1).target[1]).toBeGreaterThan(0);
  });
  it('인쇄 부품 이름을 알아본다', () => {
    for (const d of ['3626bp01', '973p90', '3068bpb0001', '2431pr0010', '98138p0n']) expect(isPrintedPart(d)).toBe(true);
    for (const d of ['3001', '3004', '30374', '4073', 'x1234.dat']) expect(isPrintedPart(d)).toBe(false);
  });
});

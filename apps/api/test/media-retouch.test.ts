// 이미지 모드 보정 (Retouch, 순수 · DB 없음): 프리셋 8개 · applyRetouch(방향 · 해상도 무관 · 알파) · 검증 · evaluate 전달 · 복제 · 템플릿 이어받기 · sameContent
import { describe, expect, it } from 'vitest';
import {
  applyRetouch, applyTemplate, evaluate, isNeutralRetouch, presetRetouch, retouchAmountFromPercent, retouchBaseKey, retouchLabel, retouchPercent, selectedRetouchPreset, updateScene, RETOUCH_PRESET_IDS, RETOUCH_PRESET_NAMES, sameContent, setRetouchAmount, setRetouchPreset, stillSnapshot, STILL_FRAME,
  validateSnapshot, withRetouch, type ProjectSnapshot, type Retouch, type RetouchPixels, type RetouchPresetId,
} from '../src/lib/media-scene';
import { buildProjectFromTemplate } from '../src/lib/media-scene';
import { RETOUCH_CONFIG } from '../src/lib/media-retouch-config';

const still = () => stillSnapshot({ aspect: '4:5', photoAssetId: 'p1', title: 'Red Castle', creator: 'Ada' });
const video = () => buildProjectFromTemplate('cinematic-reveal', { aspect: '16:9', hasModel: true, modelAssetId: 'model', title: 'Cabin', hasBuildSteps: true }).snapshot;
const preset = (id: RetouchPresetId, amount = 1): Retouch => presetRetouch(id, amount)!;

/** 한 가지 색으로 채운 그림 (알파 255) */
const flat = (w: number, h: number, rgb: [number, number, number] = [120, 100, 80], a = 255): RetouchPixels => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { data.set([...rgb, a], i * 4); }
  return { data, width: w, height: h };
};
const at = (p: RetouchPixels, x: number, y: number) => { const i = (y * p.width + x) * 4; return [p.data[i]!, p.data[i + 1]!, p.data[i + 2]!, p.data[i + 3]!] as const; };
const lum = (v: readonly number[]) => 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!;
const run = (p: RetouchPixels, r: Retouch | null) => { const c = { ...p, data: new Uint8ClampedArray(p.data) }; applyRetouch(c, r); return c; };

describe('presets', () => {
  it('8개이고 첫 번째가 Original (보정 없음)', () => {
    expect(RETOUCH_PRESET_IDS).toEqual(['original', 'vignette', 'spotlight', 'warm', 'cool', 'vivid', 'matte', 'mono']);
    expect(Object.keys(RETOUCH_PRESET_NAMES)).toEqual(RETOUCH_PRESET_IDS);
    expect(presetRetouch('original')).toBeNull();
  });
  it('나머지는 모두 범위 안이고 검증을 통과한다 (preset id · amount 1)', () => {
    for (const id of RETOUCH_PRESET_IDS.slice(1)) {
      const r = preset(id);
      expect(r).toMatchObject({ preset: id, amount: 1 });
      expect(isNeutralRetouch(r), id).toBe(false);
      expect(validateSnapshot({ ...still(), retouch: r }).ok, id).toBe(true);
    }
  });
  it('프리셋은 값을 통째로 쓴다 — 표를 나중에 고쳐도 저장한 값은 그대로 (복사본)', () => {
    const a = preset('spotlight'); const b = preset('spotlight');
    expect(a).toEqual(b); expect(a.spot).not.toBe(RETOUCH_CONFIG.presets.spotlight.spot);
  });
});

describe('applyRetouch — 방향', () => {
  const W = 200, H = 250; const base = flat(W, H);
  it('필드가 없거나(null) amount 0이거나 모든 값이 0이면 입력과 같다', () => {
    expect(run(base, null).data).toEqual(base.data);
    expect(run(base, undefined as unknown as null).data).toEqual(base.data);
    for (const id of RETOUCH_PRESET_IDS.slice(1)) expect(run(base, preset(id, 0)).data, id).toEqual(base.data);
    expect(run(base, { preset: null, amount: 1, brightness: 0, contrast: 0, saturation: 0, warmth: 0, fade: 0, vignette: 0 }).data).toEqual(base.data);
  });
  it('Vignette: 가장자리(모서리)는 어두워지고 가운데는 그대로', () => {
    const o = run(base, preset('vignette'));
    expect(at(o, W / 2, H / 2)).toEqual(at(base, 0, 0));
    expect(lum(at(o, 0, 0))).toBeLessThan(lum(at(base, 0, 0)) * 0.7);
    expect(lum(at(o, W - 1, H - 1))).toBeLessThan(lum(at(base, 0, 0)) * 0.7);
    // 가운데에서 멀어질수록 어두워진다
    expect(lum(at(o, W / 2, H / 2))).toBeGreaterThan(lum(at(o, W * 0.8, H / 2)));
    expect(lum(at(o, W * 0.8, H / 2))).toBeGreaterThanOrEqual(lum(at(o, W - 1, H / 2)));
  });
  it('Spotlight: 가운데(0.5, 0.45)는 그대로거나 조금 밝고, 바깥은 어둡다', () => {
    const o = run(base, preset('spotlight'));
    const c = at(o, W / 2, Math.round(H * 0.45)); const corner = at(o, 0, H - 1);
    expect(lum(c)).toBeGreaterThanOrEqual(lum(at(base, 0, 0)));
    expect(lum(corner)).toBeLessThan(lum(c) * 0.5);
  });
  it('spot 위치를 옮기면 밝은 자리가 따라간다', () => {
    const r = { ...preset('spotlight'), spot: { x: 0.2, y: 0.2, size: 0.3, strength: 0.8 } };
    const o = run(base, r);
    expect(lum(at(o, Math.round(W * 0.2), Math.round(H * 0.2)))).toBeGreaterThan(lum(at(o, Math.round(W * 0.8), Math.round(H * 0.8))));
  });
  it('Warm은 R↑ B↓, Cool은 R↓ B↑', () => {
    const [r0, , b0] = at(base, 100, 100);
    const [wr, , wb] = at(run(base, preset('warm')), 100, 125); expect(wr).toBeGreaterThan(r0); expect(wb).toBeLessThan(b0);
    const [cr, , cb] = at(run(base, preset('cool')), 100, 125); expect(cr).toBeLessThan(r0); expect(cb).toBeGreaterThan(b0);
  });
  it('Mono는 채도 0 (가운데 화소는 R=G=B)', () => {
    const [r, g, b] = at(run(flat(100, 100, [200, 60, 30]), preset('mono')), 50, 50);
    expect(r).toBe(g); expect(g).toBe(b);
  });
  it('Vivid는 채도가 올라간다 · Matte는 검은색이 들뜨고 채도가 내려간다', () => {
    const spread = (v: readonly number[]) => Math.max(v[0]!, v[1]!, v[2]!) - Math.min(v[0]!, v[1]!, v[2]!);
    const px = flat(100, 100, [150, 110, 90]);
    expect(spread(at(run(px, preset('vivid')), 50, 50))).toBeGreaterThan(spread(at(px, 50, 50)));
    expect(spread(at(run(px, preset('matte')), 50, 50))).toBeLessThan(spread(at(px, 50, 50)));
    expect(at(run(flat(100, 100, [0, 0, 0]), preset('matte')), 50, 50)[0]).toBeGreaterThan(10); // 검은색이 완전한 검정이 아니다
    expect(at(run(flat(100, 100, [0, 0, 0]), preset('vivid')), 50, 50)[0]).toBe(0);
  });
  it('amount는 모든 값에 곱해진다: 0.5의 비네팅은 1과 0 사이', () => {
    const full = lum(at(run(base, preset('vignette', 1)), 0, 0)), half = lum(at(run(base, preset('vignette', 0.5)), 0, 0)), none = lum(at(base, 0, 0));
    expect(full).toBeLessThan(half); expect(half).toBeLessThan(none);
    // spot.strength에도 곱해진다
    const s1 = lum(at(run(base, preset('spotlight', 1)), 0, H - 1)), s5 = lum(at(run(base, preset('spotlight', 0.5)), 0, H - 1));
    expect(s1).toBeLessThan(s5);
  });
  it('알파를 건드리지 않고, 알파 0 화소는 건너뛴다 (투명 PNG의 빈 곳)', () => {
    const px = flat(60, 60, [200, 100, 50], 128); const o = run(px, preset('vivid'));
    expect(at(o, 30, 30)[3]).toBe(128);
    const clear = flat(60, 60, [200, 100, 50], 0); const c = run(clear, preset('mono'));
    expect(c.data).toEqual(clear.data);
  });
});

describe('applyRetouch — 해상도 · 비율과 무관한 같은 모양 (짧은 변 기준)', () => {
  it('270×338과 1080×1350에서 같은 상대 좌표의 밝기가 오차 안', () => {
    const a = run(flat(270, 338), preset('spotlight')), b = run(flat(1080, 1350), preset('spotlight'));
    const v = run(flat(270, 338), preset('vignette')), v2 = run(flat(1080, 1350), preset('vignette'));
    for (const [fx, fy] of [[0.02, 0.02], [0.5, 0.5], [0.5, 0.45], [0.9, 0.5], [0.15, 0.85], [0.7, 0.2]] as const) {
      const sa = lum(at(a, Math.floor(fx * 270), Math.floor(fy * 338))), sb = lum(at(b, Math.floor(fx * 1080), Math.floor(fy * 1350)));
      expect(Math.abs(sa - sb), `spot ${fx},${fy}`).toBeLessThan(2);
      const va = lum(at(v, Math.floor(fx * 270), Math.floor(fy * 338))), vb = lum(at(v2, Math.floor(fx * 1080), Math.floor(fy * 1350)));
      expect(Math.abs(va - vb), `vignette ${fx},${fy}`).toBeLessThan(2);
    }
  });
  it('비율이 달라도 짧은 변 기준 거리가 같으면 같은 값 (정사각형 400×400과 가로로 긴 800×400)', () => {
    const sq = run(flat(400, 400), preset('vignette')), wide = run(flat(800, 400), preset('vignette'));
    // 가운데에서 가로로 0.3(짧은 변 단위)만큼, 세로로 0.2만큼 떨어진 화소
    for (const [dx, dy] of [[0.3, 0], [0, 0.4], [0.3, 0.2], [-0.4, -0.3]] as const) {
      const a = lum(at(sq, Math.round(200 + dx * 400), Math.round(200 + dy * 400))), b = lum(at(wide, Math.round(400 + dx * 400), Math.round(200 + dy * 400)));
      expect(Math.abs(a - b), `${dx},${dy}`).toBeLessThan(1);
    }
  });
});

describe('원본 · 지우기 · 세기', () => {
  it('Original은 필드를 지운다 — undefined 키가 남지 않아 sameContent가 같다', () => {
    const s = still(); const on = setRetouchPreset(s, 'warm');
    expect(on.retouch).toMatchObject({ preset: 'warm', amount: 1 });
    const off = setRetouchPreset(on, 'original');
    expect('retouch' in off).toBe(false); expect(Object.keys(off)).toEqual(Object.keys(s));
    expect(sameContent(off, s)).toBe(true); expect(sameContent(on, s)).toBe(false);
    expect(withRetouch(s, null)).toBe(s); // 바꿀 것이 없으면 같은 객체
  });
  it('프리셋을 바꿀 때 세기를 이어 쓸 수 있고, 세기만 바꿀 수 있다 (범위 안으로)', () => {
    const half = setRetouchAmount(setRetouchPreset(still(), 'warm'), 0.5);
    expect(half.retouch!.amount).toBe(0.5);
    expect(setRetouchPreset(half, 'cool', true).retouch).toMatchObject({ preset: 'cool', amount: 0.5 });
    expect(setRetouchPreset(half, 'cool').retouch!.amount).toBe(1);
    expect(setRetouchAmount(half, 7).retouch!.amount).toBe(1);
    expect(setRetouchAmount(still(), 0.3).retouch).toBeUndefined();
  });
});

describe('화면 조각 (Retouch 패널): 선택 표시 · 슬라이더 값 · 머리글 한 줄', () => {
  it('고른 타일: 보정이 없으면 original, 프리셋이면 그것, 직접 고친 값이면 아무것도 아님', () => {
    expect(selectedRetouchPreset(undefined)).toBe('original');
    for (const id of RETOUCH_PRESET_IDS.filter((x) => x !== 'original')) expect(selectedRetouchPreset(setRetouchPreset(still(), id).retouch)).toBe(id);
    expect(selectedRetouchPreset({ ...preset('mono'), preset: null })).toBeNull();
    expect(selectedRetouchPreset({ ...preset('mono'), preset: 'gone' })).toBeNull();
  });
  it('프리셋을 고르면 스냅샷이 바뀌고(값 묶음 · 세기 1), 같은 것을 또 골라도 내용은 같다', () => {
    const s = still();
    for (const id of RETOUCH_PRESET_IDS.filter((x) => x !== 'original')) {
      const on = setRetouchPreset(s, id); expect(sameContent(on, s), id).toBe(false); expect(on.retouch).toEqual(presetRetouch(id)); expect(validateSnapshot(on).ok).toBe(true);
    }
    expect(sameContent(setRetouchPreset(setRetouchPreset(s, 'warm'), 'warm'), setRetouchPreset(s, 'warm'))).toBe(true);
    // 프리셋 → 다른 프리셋 → Original: 마지막에는 필드가 없다
    const back = setRetouchPreset(setRetouchPreset(setRetouchPreset(s, 'vignette'), 'cool'), 'original');
    expect('retouch' in back).toBe(false); expect(sameContent(back, s)).toBe(true);
  });
  it('슬라이더 퍼센트 ↔ 세기: 0~100 정수 ↔ 0..1 (소수 둘째 자리), 범위 밖 · 숫자가 아닌 값은 안으로', () => {
    expect(retouchAmountFromPercent(0)).toBe(0); expect(retouchAmountFromPercent(60)).toBe(0.6); expect(retouchAmountFromPercent(100)).toBe(1);
    expect(retouchAmountFromPercent(-5)).toBe(0); expect(retouchAmountFromPercent(250)).toBe(1); expect(retouchAmountFromPercent(Number.NaN)).toBe(1);
    expect(retouchAmountFromPercent(33.3)).toBe(0.33);
    expect(retouchPercent(undefined)).toBe(0); expect(retouchPercent(preset('warm', 0.6))).toBe(60);
    for (let p = 0; p <= 100; p++) expect(retouchPercent({ ...preset('warm'), amount: retouchAmountFromPercent(p) })).toBe(p); // 왕복
    // 슬라이더로 만든 값이 저장 검증을 통과하고, 끄는 동안 같은 값이면 같은 객체
    const on = setRetouchAmount(setRetouchPreset(still(), 'spotlight'), retouchAmountFromPercent(35));
    expect(on.retouch!.amount).toBe(0.35); expect(validateSnapshot(on).ok).toBe(true);
    expect(setRetouchAmount(on, retouchAmountFromPercent(35))).toBe(on);
  });
  it('머리글 한 줄: 보정 없음은 null(Original), 프리셋은 영어 이름 + %, 직접 고친 값은 이름 없이 %', () => {
    expect(retouchLabel(undefined)).toBeNull();
    expect(retouchLabel(setRetouchAmount(setRetouchPreset(still(), 'warm'), 0.6).retouch)).toEqual({ name: 'Warm', pct: 60 });
    expect(retouchLabel({ ...preset('mono', 0.4), preset: null })).toEqual({ name: null, pct: 40 });
  });
  it('타일 바탕의 키: 보정 · 글자가 바뀌어도 같고, 사진 · 카메라 · 배경 · 조명 · 비율 · 앞면이 바뀌면 다르다', () => {
    const s = still(); const k = retouchBaseKey(s);
    expect(retouchBaseKey(setRetouchPreset(s, 'vivid'))).toBe(k);
    expect(retouchBaseKey({ ...s, work: { ...s.work, title: 'Another' } })).toBe(k);
    expect(retouchBaseKey(JSON.parse(JSON.stringify(s)))).toBe(k);
    const sc = s.scenes[0]!;
    const swap = updateScene(s, sc.id, { assetRefs: ['p2'] }); expect(swap.ok && retouchBaseKey(swap.snapshot)).not.toBe(k);
    const bg = updateScene(s, sc.id, { environment: { ...sc.environment, background: sc.environment.background === 'sky' ? 'warm_paper' : 'sky' } }); expect(bg.ok && retouchBaseKey(bg.snapshot)).not.toBe(k);
    const light = updateScene(s, sc.id, { environment: { ...sc.environment, lighting: { ...sc.environment.lighting, intensity: sc.environment.lighting.intensity + 0.3 } } }); expect(light.ok && retouchBaseKey(light.snapshot)).not.toBe(k);
    expect(retouchBaseKey({ ...s, aspect: '1:1' })).not.toBe(k);
    expect(retouchBaseKey({ ...s, direction: { ...(s.direction as object), frontYawDeg: 90 } as ProjectSnapshot['direction'] })).not.toBe(k);
  });
});

describe('검증', () => {
  const ok = (r: unknown) => validateSnapshot({ ...still(), retouch: r });
  const bad = (r: unknown) => { const v = ok(r); return v.ok ? [] : v.issues.map((i) => i.path); };
  it('옛 스냅샷(필드 없음)과 새 필드를 모두 받는다', () => {
    expect(validateSnapshot(still()).ok).toBe(true);
    expect(ok(preset('vivid')).ok).toBe(true);
    expect(ok({ ...preset('mono'), preset: null }).ok).toBe(true); // 직접 고친 값
  });
  it('범위 밖 · 숫자가 아닌 값 · 모르는 모양은 거절하고 경로를 알려 준다', () => {
    const w = preset('warm');
    expect(bad({ ...w, amount: 1.5 })).toContain('retouch.amount');
    expect(bad({ ...w, brightness: -0.6 })).toContain('retouch.brightness');
    expect(bad({ ...w, contrast: 0.51 })).toContain('retouch.contrast');
    expect(bad({ ...w, saturation: -1.1 })).toContain('retouch.saturation');
    expect(bad({ ...w, warmth: 2 })).toContain('retouch.warmth');
    expect(bad({ ...w, fade: 0.6 })).toContain('retouch.fade');
    expect(bad({ ...w, vignette: -0.1 })).toContain('retouch.vignette');
    expect(bad({ ...w, warmth: Number.NaN })).toContain('retouch.warmth');
    expect(bad({ ...w, warmth: '0.4' })).toContain('retouch.warmth');
    expect(bad({ ...w, preset: 'Warm Up!' })).toContain('retouch.preset');
    expect(bad({ ...w, preset: 'a'.repeat(RETOUCH_CONFIG.presetIdMax + 1) })).toContain('retouch.preset');
    expect(bad({ ...w, spot: { x: 1.2, y: 0.5, size: 0.5, strength: 0.5 } })).toContain('retouch.spot.x');
    expect(bad({ ...w, spot: { x: 0.5, y: 0.5, size: 0.1, strength: 0.5 } })).toContain('retouch.spot.size');
    expect(bad({ ...w, spot: 3 })).toContain('retouch.spot');
    expect(bad(null)).toContain('retouch'); expect(bad('warm')).toContain('retouch'); expect(bad([])).toContain('retouch');
    expect(bad({ preset: 'warm' }).length).toBeGreaterThan(0); // 값이 빠졌다
  });
});

describe('evaluate · 영상 · 템플릿', () => {
  it('필드가 없으면 FrameState에 retouch 키가 없다 (영상 · 옛 이미지의 결과가 그대로)', () => {
    const v = evaluate(video(), 5)!; expect('retouch' in v).toBe(false);
    expect('retouch' in evaluate(still(), STILL_FRAME)!).toBe(false);
  });
  it('필드가 있으면 그대로 싣는다 (미리보기 · 내보내기가 같은 값을 받는다)', () => {
    const s = setRetouchPreset(still(), 'vignette');
    expect(evaluate(s, STILL_FRAME)!.retouch).toEqual(s.retouch);
    // 보정 말고는 같다
    const { retouch: _r, ...rest } = evaluate(s, STILL_FRAME)!; void _r;
    expect(rest).toEqual(evaluate(still(), STILL_FRAME));
  });
  it('템플릿을 바꿔도 보정이 남는다 (이어받기 안전망)', () => {
    const s: ProjectSnapshot = { ...video(), retouch: preset('cool') };
    const r = applyTemplate(s, 'instructions-promo-light', 'keep-content').snapshot;
    expect(r.retouch).toEqual(s.retouch);
    expect(validateSnapshot(r).ok).toBe(true);
    expect('retouch' in applyTemplate(video(), 'instructions-promo-light', 'keep-content').snapshot).toBe(false);
  });
  it('JSON 왕복(저장 · 얼린 스냅샷 · 복제의 파일 id 바꿔 끼우기)에도 값이 같다', () => {
    const s = setRetouchPreset(still(), 'spotlight');
    const swapped = JSON.parse(JSON.stringify(s).replaceAll('"p1"', '"p2"')) as ProjectSnapshot;
    expect(swapped.retouch).toEqual(s.retouch);
    expect(validateSnapshot(swapped).ok).toBe(true);
  });
});

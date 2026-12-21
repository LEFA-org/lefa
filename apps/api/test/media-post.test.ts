// 프레임 후처리 (S6, 순수 · DB 없음): 같은 프레임 = 같은 값(스크럽해도) · 다른 프레임 = 다른 seed · post 없음 = 항등 · 범위 clamp · 플래시는 장면이 바뀌는 곳에서만 ·
// evaluate 전달(없으면 FrameState 키가 없다) · 검증 · 템플릿 바꾸기에서 남음 · 그레인 노이즈 · 품질 점검 · 같은 설정 파일
import { describe, expect, it } from 'vitest';
import {
  applyTemplate, buildProjectFromTemplate, evaluate, flashAt, framePost, grainPlacement, grainSeedOf, grainTileData, isNeutralPost, validateSnapshot, withPost, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { previewTemplateSwitchStyled } from '../src/lib/media-scene/style';
import { POST_CONFIG } from '../src/lib/media-post-config';
import { CAS_CONFIG } from '../src/lib/media-cinematic-assembly-config';

const video = (): ProjectSnapshot => buildProjectFromTemplate('cinematic-reveal', { aspect: '16:9', hasModel: true, modelAssetId: 'model', title: 'Cabin', hasBuildSteps: true }).snapshot;
const starts = (s: ProjectSnapshot) => [...s.scenes].sort((a, b) => a.order - b.order).map((x) => x.startFrame);

describe('framePost', () => {
  it('post가 없으면 모두 0 — 효과 없음 (예전 프로젝트와 같은 결과)', () => {
    const s = video();
    expect(s.post).toBeUndefined();
    for (const f of [0, 1, 40, s.durationFrames - 1]) expect(framePost(s, f)).toEqual({ vignette: 0, grain: 0, grainSeed: 0, flash: 0 });
    expect(isNeutralPost(framePost(s, 5))).toBe(true);
    expect(isNeutralPost(null)).toBe(true);
  });
  it('같은 프레임 = 같은 값 (몇 번을 불러도 · 순서를 바꿔 불러도), 다른 프레임 = 다른 grainSeed', () => {
    const s = withPost(video(), { grain: 0.6, vignette: 0.4 });
    const a = [10, 11, 12, 200, 10, 200, 11].map((f) => framePost(s, f));
    expect(a[0]).toEqual(a[4]); expect(a[3]).toEqual(a[5]); expect(a[1]).toEqual(a[6]);
    const seeds = new Set(Array.from({ length: 600 }, (_, f) => framePost(s, f).grainSeed));
    expect(seeds.size).toBe(600); // 600프레임 모두 다른 seed
    expect(framePost(s, 10).grainSeed).not.toBe(framePost(s, 11).grainSeed);
  });
  it('seed는 프레임 번호에서만 나온다 — 스냅샷의 다른 값 · 시간 · 호출 횟수와 무관 (소수 프레임은 내림)', () => {
    const a = withPost(video(), { grain: 0.5 }); const b = withPost({ ...video(), work: { ...video().work, title: 'Other' } }, { grain: 0.9 });
    expect(framePost(a, 77).grainSeed).toBe(framePost(b, 77).grainSeed);
    expect(framePost(a, 77.9).grainSeed).toBe(framePost(a, 77).grainSeed);
    expect(grainSeedOf(5)).toBe(grainSeedOf(5)); expect(grainSeedOf(5)).toBeGreaterThanOrEqual(0); expect(Number.isInteger(grainSeedOf(5))).toBe(true);
  });
  it('값은 0~1로 clamp한다 (범위 밖 · 숫자가 아닌 값 포함)', () => {
    const s = withPost(video(), { vignette: 3, grain: -2, flash: Number.NaN });
    expect(framePost(s, 3)).toMatchObject({ vignette: 1, grain: 0, grainSeed: 0, flash: 0 });
    expect(framePost(withPost(video(), { grain: 7 }), 3).grain).toBe(1);
    expect(framePost({ ...video(), post: { vignette: '0.5' as unknown as number } }, 3).vignette).toBe(0);
  });
  it('grain이 0이면 seed도 0 (그릴 것 없음), 강도는 그대로 전달', () => {
    const s = withPost(video(), { vignette: 0.6 });
    expect(framePost(s, 9)).toEqual({ vignette: 0.6, grain: 0, grainSeed: 0, flash: 0 });
    expect(isNeutralPost(framePost(s, 9))).toBe(false);
    expect(isNeutralPost(framePost(withPost(video(), { vignette: 0, grain: 0, flash: 0 }), 9))).toBe(true);
  });
});

describe('flashAt', () => {
  const s = withPost(video(), { flash: 1 });
  const fps = s.fps; const cuts = starts(s).slice(1);
  it('둘째 장면부터 시작 프레임이 정점이고 decay 뒤에는 0 — 첫 장면 시작과 장면 한가운데는 0', () => {
    expect(cuts.length).toBeGreaterThan(0);
    const peak = POST_CONFIG.flash.peak;
    for (const c of cuts) {
      expect(flashAt(s, c)).toBeCloseTo(peak, 5);
      expect(flashAt(s, c + Math.round(POST_CONFIG.flash.decayS * fps))).toBe(0);
      expect(flashAt(s, c + 1)).toBeLessThan(flashAt(s, c));
      expect(flashAt(s, c + 1)).toBeGreaterThan(0);
    }
    expect(flashAt(s, 0)).toBe(0);
    expect(flashAt(s, Math.floor(s.durationFrames / 2) + 0)).toBe(flashAt(s, Math.floor(s.durationFrames / 2)));
  });
  it('장면 시작에서 멀리 떨어진 프레임은 모두 0 (전환 순간에만)', () => {
    const near = new Set<number>();
    const decay = Math.round(POST_CONFIG.flash.decayS * fps), attack = Math.round(POST_CONFIG.flash.attackS * fps);
    for (const c of cuts) for (let d = -attack - 1; d <= decay; d++) near.add(c + d);
    for (let f = 0; f < s.durationFrames; f++) if (!near.has(f)) expect(flashAt(s, f), `f=${f}`).toBe(0);
  });
  it('정점 바로 앞(attack)에서 올라온다 — 정점이 가장 세다', () => {
    const c = cuts[0]!; const attack = Math.round(POST_CONFIG.flash.attackS * fps);
    if (attack > 0) { expect(flashAt(s, c - 1)).toBeGreaterThan(0); expect(flashAt(s, c - 1)).toBeLessThan(flashAt(s, c)); }
    const all = Array.from({ length: s.durationFrames }, (_, f) => flashAt(s, f));
    expect(Math.max(...all)).toBe(flashAt(s, c));
  });
  it('세기(post.flash)가 곱해지고 0이면 아예 없다', () => {
    const c = cuts[0]!;
    expect(flashAt(withPost(video(), { flash: 0.5 }), c)).toBeCloseTo(POST_CONFIG.flash.peak * 0.5, 5);
    expect(flashAt(withPost(video(), { flash: 0 }), c)).toBe(0);
    expect(flashAt(video(), c)).toBe(0);
  });
  it('전환(페이드 · flash 같은 것)이 있는 장면의 시작에는 플래시가 없다 — 하드 컷의 순간에만 번쩍인다', () => {
    const base = withPost(video(), { flash: 1 }); const order = [...base.scenes].sort((a, b) => a.order - b.order); const target = order[1]!;
    const withFade = { ...base, scenes: base.scenes.map((sc) => (sc.id === target.id ? { ...sc, transition: { type: 'fade' as const, durationFrames: 6 } } : sc)) };
    expect(flashAt(base, target.startFrame)).toBeGreaterThan(0); expect(flashAt(withFade, target.startFrame)).toBe(0);
    const other = order[2]; if (other) expect(flashAt(withFade, other.startFrame)).toBe(flashAt(base, other.startFrame)); // 다른 컷은 그대로
  });
  it('장면이 하나뿐이면 플래시가 없다', () => {
    const one = withPost({ ...video(), scenes: video().scenes.slice(0, 1) }, { flash: 1 });
    for (let f = 0; f < 30; f++) expect(flashAt(one, f)).toBe(0);
  });
});

describe('evaluate · 검증 · 이어받기', () => {
  it('post가 없으면 FrameState에 post 키가 없다 (옛 프로젝트의 결과가 그대로)', () => {
    const s = video();
    for (const f of [0, 20, s.durationFrames - 1]) expect('post' in evaluate(s, f)!).toBe(false);
    expect('post' in evaluate(withPost(s, { vignette: 0, grain: 0 }), 20)!).toBe(false);
  });
  it('post가 있으면 framePost와 같은 값을 넣어 준다 — 미리보기와 내보내기가 같은 값을 그린다', () => {
    const s = withPost(video(), { vignette: 0.6, grain: 0.6, flash: 1 });
    for (const f of [0, 1, starts(s)[1]!, starts(s)[1]! + 2, 100]) {
      const e = evaluate(s, f)!;
      expect(e.post).toEqual(framePost(s, e.frame));
    }
    // post가 있어도 다른 값은 그대로
    const plain = evaluate(video(), 40)!; const { post: _p, ...rest } = evaluate(s, 40)!; void _p;
    expect(rest).toEqual(plain);
  });
  it('검증: 0~1 숫자만 · 범위 밖 · 숫자 아님 · 객체 아님은 거절, 모르는 키는 통과', () => {
    const ok = (post: unknown) => validateSnapshot({ ...video(), post }).ok;
    expect(ok({ vignette: 0.6, grain: 0, flash: 1 })).toBe(true);
    expect(ok({})).toBe(true);
    expect(ok({ vignette: 1.1 })).toBe(false); expect(ok({ grain: -0.1 })).toBe(false); expect(ok({ flash: 2 })).toBe(false);
    expect(ok({ grain: '0.5' })).toBe(false); expect(ok({ vignette: Number.NaN })).toBe(false);
    expect(ok(null)).toBe(false); expect(ok([0.5])).toBe(false); expect(ok('on')).toBe(false);
    expect(ok({ vignette: 0.5, future: 'x' })).toBe(true);
    expect(validateSnapshot(video()).ok).toBe(true);
  });
  it('JSON 왕복(= jsonb 저장)을 거쳐도 같은 값 · 같은 프레임 결과 (마이그레이션 없는 선택 필드)', () => {
    const s = withPost(video(), { vignette: 0.6, grain: 0.35, flash: 0.8 });
    const back = JSON.parse(JSON.stringify(s)) as ProjectSnapshot;
    expect(back.post).toEqual(s.post);
    expect(validateSnapshot(back).ok).toBe(true);
    for (const f of [0, 30, 150]) expect(framePost(back, f)).toEqual(framePost(s, f));
  });
  it('withPost: 지우면 필드 자체가 빠지고(키 없음) 바꿀 것이 없으면 같은 객체', () => {
    const s = video(); expect(withPost(s, null)).toBe(s);
    const on = withPost(s, { grain: 0.5 }); expect(on).not.toBe(s);
    const off = withPost(on, null); expect('post' in off).toBe(false); expect(off).toEqual(s);
  });
  it('템플릿을 바꿔도 사람이 켠 post는 남는다', () => {
    const s = withPost(video(), { vignette: 0.5, grain: 0.4 });
    expect(applyTemplate(s, 'cinematic-assembly', 'keep-content').snapshot.post).toEqual({ vignette: 0.5, grain: 0.4 });
    expect(previewTemplateSwitchStyled(s, 'cinematic-assembly').snapshot.post).toEqual({ vignette: 0.5, grain: 0.4 });
    expect(previewTemplateSwitchStyled(s, 'blank').snapshot.post).toEqual({ vignette: 0.5, grain: 0.4 });
    expect('post' in applyTemplate(video(), 'hero-reveal', 'keep-content').snapshot).toBe(false);
    expect(applyTemplate(video(), 'cinematic-assembly', 'keep-content').snapshot.post).toEqual(CAS_CONFIG.post); // 이 템플릿이 스스로 구워 둔 가장자리 어둡힘뿐 — 사람이 켠 것이 없으면 그것만
  });
});

describe('그레인 노이즈', () => {
  const G = POST_CONFIG.grain;
  it('노이즈 한 장은 늘 같고(고정 seed) 장마다 다르며 검정 · 흰 알갱이(알파가 세기)로 평균이 0이다', () => {
    const a = grainTileData(0), b = grainTileData(0), c = grainTileData(1);
    expect(a.length).toBe(G.tilePx * G.tilePx * 4);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    expect(Buffer.from(a).equals(Buffer.from(c))).toBe(false);
    let sum = 0, strong = 0;
    for (let i = 0; i < a.length; i += 4) {
      expect([0, 255]).toContain(a[i]); expect(a[i + 1]).toBe(a[i]); expect(a[i + 2]).toBe(a[i]);
      sum += (a[i] === 255 ? 1 : -1) * a[i + 3]!; if (a[i + 3]! > 128) strong++;
    }
    expect(Math.abs(sum / (a.length / 4))).toBeLessThan(3); // 밝아지는 만큼 어두워진다
    expect(strong / (a.length / 4)).toBeGreaterThan(0.05); expect(strong / (a.length / 4)).toBeLessThan(0.5); // 삼각 분포: 센 알갱이는 일부
  });
  it('자리(placement)는 seed · 크기만의 함수 — 장 번호는 풀 안, 어긋남은 한 장 안, 입자는 짧은 변에 비례', () => {
    const size = { width: 1080, height: 1920 };
    expect(grainPlacement(12345, size)).toEqual(grainPlacement(12345, size));
    for (const f of [0, 1, 2, 500, 9999]) {
      const p = grainPlacement(grainSeedOf(f), size);
      expect(p.tile).toBeGreaterThanOrEqual(0); expect(p.tile).toBeLessThan(G.poolSize);
      expect(p.offsetX).toBeLessThan(G.tilePx); expect(p.offsetY).toBeLessThan(G.tilePx);
    }
    const spots = new Set(Array.from({ length: 200 }, (_, f) => { const p = grainPlacement(grainSeedOf(f), size); return `${p.tile}:${p.offsetX}:${p.offsetY}`; }));
    expect(spots.size).toBeGreaterThan(190); // 프레임마다 다른 자리
    expect(grainPlacement(1, { width: 2160, height: 3840 }).cellPx).toBeCloseTo(grainPlacement(1, size).cellPx * 2, 5);
    expect(grainPlacement(1, { width: 10, height: 10 }).cellPx).toBe(1); // 너무 작으면 한 화소
  });
});

describe('설정', () => {
  it('숫자는 설정 파일에만 — 범위 · 정점 · 강도 값이 앞뒤가 맞는다', () => {
    expect(POST_CONFIG.range).toEqual({ min: 0, max: 1 });
    expect(POST_CONFIG.vignette.inner).toBeLessThan(POST_CONFIG.vignette.outer);
    expect(POST_CONFIG.vignette.maxAlpha).toBeLessThanOrEqual(1); expect(POST_CONFIG.grain.maxAlpha).toBeLessThanOrEqual(1); expect(POST_CONFIG.flash.peak).toBeLessThanOrEqual(1);
    expect(POST_CONFIG.grain.holdFrames).toBeGreaterThanOrEqual(1);
  });
});

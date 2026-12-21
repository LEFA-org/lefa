// 배경 사진 (Environment.backgroundImage — 선택 필드): 스키마 검증, 옛 스냅샷 불변, 배치 사각형 · 필터 순수 계산(cover · contain · scale · offset · 카메라 무관), 켜기 · 지우기 ops,
// 템플릿 바꾸기에서 보존 · 장면 사진으로 취급하지 않음 · 쓰는 파일 목록 · 지우기 막기, 사진을 못 불러올 때의 그리기 폴백. 순수 — DB · 브라우저 없음
import { describe, expect, it } from 'vitest';
import { STYLE_SLUGS } from '../src/lib/media-direction-config';
import { BACKGROUND_PHOTO_CONFIG as K } from '../src/lib/media-bgphoto-config';
import {
  MEDIA_TEMPLATES, applyTemplate, assetInUse, backgroundImageIds, backgroundImageOf, backgroundPhotoFilter, backgroundPhotoFilterText, backgroundPhotoRect, buildProjectFromTemplate, defaultBackgroundImage, evaluate,
  setProjectBackground, setProjectBackgroundImage, stillSnapshot, sortedScenes, validateSnapshot, type BackgroundImage, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { usedAssetIds } from '../src/lib/media-export/from-snapshot';
import { applyStyle } from '../src/lib/media-scene/style';
import { swapPhoto } from '../src/lib/photo/photo-rebuild';
import { paintBackgroundPhoto } from '../../web/src/lib/media/background-photo';

const build = (slug: (typeof MEDIA_TEMPLATES)[number]['slug'] = 'cinematic-reveal'): ProjectSnapshot =>
  buildProjectFromTemplate(slug, { aspect: '16:9', hasModel: true, hasBuildSteps: true, title: 'House', creator: 'Orion', partCount: 100, durationS: 20, cta: 'Instructions on Lefa' }).snapshot;
const withPhoto = (s: ProjectSnapshot, patch: Partial<BackgroundImage> = {}): ProjectSnapshot => {
  const withAsset = { ...s, assets: [...s.assets, { id: 'bg1', kind: 'image' as const }] };
  const r = setProjectBackgroundImage(withAsset, { assetId: 'bg1', ...patch }); if (!r.ok) throw new Error(r.reason); return r.snapshot;
};
const issues = (s: ProjectSnapshot) => { const v = validateSnapshot(JSON.parse(JSON.stringify(s))); return v.ok ? [] : v.issues; };
const SIZE = { width: 1920, height: 1080 };
const WIDE = { width: 4000, height: 2000 };  // 2:1 사진
const TALL = { width: 1000, height: 2000 };

describe('스키마 검증', () => {
  it('사진이 없는 옛 스냅샷은 그대로 통과하고 장면에 필드가 생기지 않는다', () => {
    const s = build();
    expect(issues(s)).toEqual([]);
    expect(s.scenes.every((sc) => !('backgroundImage' in sc.environment))).toBe(true);
    expect(backgroundImageOf(s)).toBeNull();
  });
  it('사진을 고르면 통과하고, 모든 장면이 같은 값을 가진다', () => {
    const s = withPhoto(build());
    expect(issues(s)).toEqual([]);
    expect(s.scenes.length).toBeGreaterThan(1);
    expect(new Set(s.scenes.map((sc) => JSON.stringify(sc.environment.backgroundImage))).size).toBe(1);
    expect(backgroundImageOf(s)).toEqual(defaultBackgroundImage('bg1'));
  });
  it('없는 파일 · 사진이 아닌 파일 · 잘못된 fit · 범위 밖 값 · 모양이 틀린 offset은 막는다', () => {
    const s = withPhoto(build());
    const set = (patch: object) => ({ ...s, scenes: s.scenes.map((sc, i) => (i === 0 ? { ...sc, environment: { ...sc.environment, backgroundImage: { ...sc.environment.backgroundImage!, ...patch } } } : sc)) }) as ProjectSnapshot;
    expect(issues(set({ assetId: 'nope' })).map((i) => i.code)).toContain('unknown-asset');
    expect(issues({ ...set({}), assets: s.assets.map((a) => (a.id === 'bg1' ? { ...a, kind: 'video' as const } : a)) } as ProjectSnapshot).map((i) => i.code)).toContain('unknown-asset');
    for (const bad of [{ fit: 'stretch' }, { scale: 0.5 }, { scale: K.scale.max + 1 }, { brightness: -1 }, { saturation: 9 }, { contrast: 3 }, { blur: 2 }, { dim: 1.5 }, { dim: Number.NaN }, { offset: [0] }, { offset: [2, 0] }, { offset: 'x' }]) {
      expect(issues(set(bad)).length, JSON.stringify(bad)).toBeGreaterThan(0);
    }
  });
});

describe('배치 사각형 · 필터 (순수 — 미리보기 · 내보내기 · 썸네일이 같이 쓴다)', () => {
  const at = (src: { width: number; height: number }, bg: Partial<BackgroundImage> = {}, bleed = 0) => backgroundPhotoRect(src, SIZE, { ...defaultBackgroundImage('x'), ...bg }, bleed);
  it('cover: 화면을 가득 · 가운데 맞춤', () => {
    expect(at(WIDE)).toEqual({ x: -(2160 - 1920) / 2, y: 0, w: 2160, h: 1080 });
    expect(at(TALL)).toEqual({ x: 0, y: (1080 - 3840) / 2, w: 1920, h: 3840 });
  });
  it('contain: 사진 전체가 보이고 남는 곳은 가운데', () => {
    expect(at(WIDE, { fit: 'contain' })).toEqual({ x: 0, y: (1080 - 960) / 2, w: 1920, h: 960 });
    expect(at(TALL, { fit: 'contain' })).toEqual({ x: (1920 - 540) / 2, y: 0, w: 540, h: 1080 });
  });
  it('scale은 기준 크기에 곱하고 (1 = 그대로), 1 아래는 1로 본다', () => {
    const base = at(WIDE); const big = at(WIDE, { scale: 2 });
    expect(big.w).toBeCloseTo(base.w * 2); expect(big.h).toBeCloseTo(base.h * 2);
    expect(at(WIDE, { scale: 0.3 })).toEqual(base);
    // 가운데는 그대로
    expect(big.x + big.w / 2).toBeCloseTo(SIZE.width / 2); expect(big.y + big.h / 2).toBeCloseTo(SIZE.height / 2);
  });
  it('offset은 확대로 넘치는 여유 대비 비율: ±1이면 사진 끝이 화면 끝에 닿는다', () => {
    const r = at(WIDE, { scale: 2, offset: [1, -1] });
    expect(r.x).toBeCloseTo(0); // 왼쪽 끝이 화면 왼쪽에
    expect(r.y + r.h).toBeCloseTo(SIZE.height); // 아래 끝이 화면 아래에
    const l = at(WIDE, { scale: 2, offset: [-1, 1] });
    expect(l.x + l.w).toBeCloseTo(SIZE.width); expect(l.y).toBeCloseTo(0);
    // 여유가 정확히 0이면 (cover의 짧은 변) 그 축 offset은 효과가 없다
    expect(at(WIDE, { offset: [0, 1] }).y).toBe(0);
  });
  it('contain의 남는 칸 안에서도 offset으로 옮긴다 (끝이 화면 끝에 닿는 곳까지)', () => {
    const r = at(WIDE, { fit: 'contain', offset: [0, 1] });
    expect(r.y + r.h).toBeCloseTo(SIZE.height);
  });
  it('흐림 여백(bleed): 화면을 덮는 쪽은 번짐만큼 더 크게, 가운데 · 위치는 그대로', () => {
    const base = at(WIDE, { scale: 1.5, offset: [0.4, -0.2] }); const b = at(WIDE, { scale: 1.5, offset: [0.4, -0.2] }, 10);
    expect(b.w).toBeCloseTo(base.w + 20); expect(b.h).toBeCloseTo(base.h + 20);
    expect(b.x + b.w / 2).toBeCloseTo(base.x + base.w / 2); expect(b.y + b.h / 2).toBeCloseTo(base.y + base.h / 2);
    // contain으로 화면보다 작은 쪽은 키우지 않는다
    const c = at(WIDE, { fit: 'contain' }, 10);
    expect(c.w).toBeCloseTo(1920 + 20); expect(c.h).toBe(960);
  });
  it('입력에 카메라가 없다 — 같은 프로젝트의 서로 다른 카메라 프레임도 같은 사진 설정 · 같은 사각형', () => {
    const s = withPhoto(build(), { scale: 1.6, offset: [0.3, -0.4], fit: 'cover' });
    const frames = [0, 40, 120, 200, 300].map((f) => evaluate(s, f, {})).filter((x): x is NonNullable<typeof x> => !!x);
    expect(new Set(frames.map((f) => f.camera ? f.camera.position.join(',') : 'none')).size).toBeGreaterThan(1); // 카메라는 정말 움직인다
    const rects = frames.map((f) => JSON.stringify(backgroundPhotoRect(WIDE, SIZE, f.environment.backgroundImage!)));
    expect(new Set(rects).size).toBe(1);
  });
  it('필터: blur는 짧은 변 대비 비율 → px (같은 값은 어느 출력 크기에서도 같은 모습), 1이면 필터 글자 없음', () => {
    const bg = { ...defaultBackgroundImage('x'), blur: 0.5, brightness: 1.2, saturation: 0.8, contrast: 1.1, dim: 0.4 };
    const hd = backgroundPhotoFilter(bg, SIZE); const small = backgroundPhotoFilter(bg, { width: 960, height: 540 });
    expect(hd.blurPx).toBeCloseTo(0.5 * K.blur.maxShortSideRatio * 1080, 1);
    expect(hd.blurPx / 1080).toBeCloseTo(small.blurPx / 540, 2);
    expect(backgroundPhotoFilterText(hd)).toBe(`brightness(1.2) saturate(0.8) contrast(1.1) blur(${hd.blurPx}px)`);
    expect(backgroundPhotoFilterText(backgroundPhotoFilter(defaultBackgroundImage('x'), SIZE))).toBe('none');
    expect(hd.dim).toBe(0.4);
  });
  it('기본 dim은 설정의 0.25 (모델이 사진 위에서 읽히도록)', () => { expect(defaultBackgroundImage('x').dim).toBe(0.25); expect(K.dim.default).toBe(0.25); });
});

describe('ops', () => {
  it('고르기 · 다시 고르기(값만 바꾸기) · 지우기 — 프리셋과 모델 빛은 그대로', () => {
    const s0 = build(); const s1 = withPhoto(s0);
    expect(s1.scenes.map((sc) => [sc.environment.background, sc.environment.lighting])).toEqual(s0.scenes.map((sc) => [sc.environment.background, sc.environment.lighting]));
    const r = setProjectBackgroundImage(s1, { assetId: 'bg1', dim: 0.5, blur: 0.2 }); expect(r.ok).toBe(true);
    const now = backgroundImageOf((r as { snapshot: ProjectSnapshot }).snapshot)!;
    expect(now).toMatchObject({ assetId: 'bg1', fit: 'cover', dim: 0.5, blur: 0.2, scale: 1 });
    const gone = setProjectBackgroundImage((r as { snapshot: ProjectSnapshot }).snapshot, null);
    expect(gone.ok && gone.snapshot.scenes.every((sc) => !('backgroundImage' in sc.environment))).toBe(true);
    const none = setProjectBackgroundImage(s0, null); expect(none.ok && none.snapshot).toBe(s0);
  });
  it('범위 밖 · 사진이 아닌 파일은 거절한다', () => {
    const s = { ...build(), assets: [...build().assets, { id: 'v1', kind: 'video' as const }] } as ProjectSnapshot;
    expect(setProjectBackgroundImage(s, { assetId: 'v1' })).toEqual({ ok: false, reason: 'out-of-range' });
    expect(setProjectBackgroundImage(withPhoto(build()), { assetId: 'bg1', dim: 5 })).toEqual({ ok: false, reason: 'out-of-range' });
    expect(setProjectBackgroundImage(withPhoto(build()), { assetId: 'bg1', scale: 0.9 })).toEqual({ ok: false, reason: 'out-of-range' });
  });
  it('배경 프리셋을 바꿔도 사진은 그대로', () => {
    const s = withPhoto(build()); const r = setProjectBackground(s, 'warm_paper');
    expect(r.ok && backgroundImageOf(r.snapshot)).toEqual(backgroundImageOf(s));
  });
  it('다른 사진으로 바꾸면 기본값에서 시작한다', () => {
    const s = withPhoto(build(), { dim: 0.6, scale: 2 });
    const r = setProjectBackgroundImage({ ...s, assets: [...s.assets, { id: 'bg2', kind: 'image' }] }, { assetId: 'bg2' });
    expect(r.ok && backgroundImageOf(r.snapshot)).toEqual(defaultBackgroundImage('bg2'));
  });
});

describe('템플릿 바꾸기 · 쓰는 파일 · 지우기 막기', () => {
  it('applyTemplate는 사람이 고른 배경 사진을 그대로 둔다 (사진을 장면 사진으로 쓰지도 않는다)', () => {
    const s = withPhoto(build('cinematic-reveal'), { dim: 0.45, scale: 1.7, offset: [0.2, 0.1] });
    const sw = MEDIA_TEMPLATES.find((t) => t.slug !== s.templateSlug && t.slug !== 'cinematic-reveal' && !String(t.slug).startsWith('photo'));
    for (const slug of ['cinematic-reveal', sw!.slug] as const) {
      const out = applyTemplate(s, slug, 'keep-content', { hasBuildSteps: true }).snapshot;
      expect(backgroundImageOf(out), slug).toEqual(backgroundImageOf(s));
      expect(out.scenes.every((sc) => sc.environment.backgroundImage?.assetId === 'bg1'), slug).toBe(true);
      expect(out.scenes.some((sc) => sc.assetRefs.includes('bg1')), slug).toBe(false);
      expect(issues(out), slug).toEqual([]);
    }
  });
  it('사진 파일은 쓰는 파일이다: usedAssetIds · backgroundImageIds · assetInUse', () => {
    const s = withPhoto(build());
    expect(backgroundImageIds(s)).toEqual(['bg1']);
    expect(usedAssetIds(s).has('bg1')).toBe(true);
    expect(assetInUse(s, 'bg1')).toBe(true);
    expect(assetInUse(build(), 'bg1')).toBe(false);
  });
});

describe('환경을 새로 만드는 곳에서도 사진이 남는다', () => {
  it('스타일(Mood)을 바꿔도 · 지워도 사진이 남고, 모든 장면이 같은 사진이다', () => {
    const s = withPhoto(build(), { dim: 0.4, blur: 0.3 }); const want = backgroundImageOf(s);
    for (const slug of [...STYLE_SLUGS, null, STYLE_SLUGS[0]]) {
      const r = applyStyle(s, slug, { replaceCustom: true }); expect(r.ok, String(slug)).toBe(true);
      if (r.ok) { expect(r.snapshot.scenes.every((sc) => JSON.stringify(sc.environment.backgroundImage) === JSON.stringify(want)), String(slug)).toBe(true); expect(issues(r.snapshot), String(slug)).toEqual([]); }
    }
  });
  it('다시 촬영(swapPhoto): 새 장면으로 바뀌어도 배경 사진은 그대로, 사진 파일도 쓰는 파일로 남는다', () => {
    const old0 = stillSnapshot({ aspect: '4:5', photoAssetId: null, modelAssetId: 'm1', title: 't', creator: 'c' });
    const old = withPhoto({ ...old0, assets: [...old0.assets] });
    const next = stillSnapshot({ aspect: '4:5', photoAssetId: null, modelAssetId: 'm2', title: 't', creator: 'c' });
    const out = swapPhoto(old, next);
    expect(backgroundImageOf(out)).toEqual(backgroundImageOf(old));
    expect(out.assets.some((a) => a.id === 'bg1')).toBe(true);
    expect(issues(out)).toEqual([]);
  });
});

describe('그리기 폴백 (paintBackgroundPhoto)', () => {
  const calls: string[] = [];
  const ctx = new Proxy({ filter: 'none' } as Record<string, unknown>, { get: (t, k: string) => (k in t ? t[k] : (...a: unknown[]) => { calls.push(`${k}(${a.map((x) => (typeof x === 'number' ? Math.round(x) : '')).join(',')})`); }), set: (t, k: string, v) => { t[k] = v; if (k === 'filter') calls.push(`filter=${v}`); return true; } }) as unknown as CanvasRenderingContext2D;
  const bg = { ...defaultBackgroundImage('x'), blur: 0.1, brightness: 0.8 };
  it('사진이 없으면 (못 불러옴) 아무것도 그리지 않고 false — 프리셋이 그대로 남는다', () => {
    calls.length = 0;
    expect(paintBackgroundPhoto(ctx, SIZE, null, bg)).toBe(false);
    expect(paintBackgroundPhoto(ctx, SIZE, { el: {} as CanvasImageSource, width: 0, height: 0 }, bg)).toBe(false);
    expect(paintBackgroundPhoto(ctx, SIZE, { el: {} as CanvasImageSource, width: 10, height: 10 }, undefined)).toBe(false);
    expect(calls).toEqual([]);
  });
  it('사진이 있으면 필터를 걸고 그린 뒤 필터를 풀고 dim을 덮는다 (필터는 dim에 걸리지 않는다)', () => {
    calls.length = 0;
    expect(paintBackgroundPhoto(ctx, SIZE, { el: {} as CanvasImageSource, width: 4000, height: 2000 }, bg)).toBe(true);
    const i = (p: string) => calls.findIndex((c) => c.startsWith(p));
    expect(i('filter=brightness(0.8)')).toBeGreaterThan(-1);
    expect(i('filter=brightness(0.8)')).toBeLessThan(i('drawImage'));
    expect(i('drawImage')).toBeLessThan(i('filter=none'));
    expect(i('filter=none')).toBeLessThan(i('fillRect'));
    expect(calls.at(-1)).toBe('restore()');
  });
});

describe('필터 적용본 캐시 (paintBackgroundPhoto)', () => {
  it('같은 사진 · 크기 · 설정이면 흐림 필터를 다시 걸지 않고, 값이 바뀌면 다시 만든다', () => {
    const filters: string[] = []; const draws: string[] = [];
    const mk = () => new Proxy({ filter: 'none' } as Record<string, unknown>, { get: (t, k: string) => (k in t ? t[k] : (...a: unknown[]) => { if (k === 'drawImage') draws.push(a.length === 3 ? 'cached' : 'photo'); }), set: (t, k: string, v) => { t[k] = v; if (k === 'filter' && v !== 'none') filters.push(String(v)); return true; } });
    class FakeOffscreen { constructor(public width: number, public height: number) {} getContext() { return mk(); } }
    (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas = FakeOffscreen;
    try {
      const out = mk() as unknown as CanvasRenderingContext2D; const el = {} as CanvasImageSource; const src = { el, width: 4000, height: 2000 };
      const bg = { ...defaultBackgroundImage('x'), blur: 0.2 };
      for (let i = 0; i < 5; i++) expect(paintBackgroundPhoto(out, SIZE, src, bg)).toBe(true);
      expect(filters.length).toBe(1); // 다섯 프레임에 필터는 한 번
      expect(draws.filter((d) => d === 'photo').length).toBe(1);
      paintBackgroundPhoto(out, SIZE, src, { ...bg, blur: 0.4 });
      expect(filters.length).toBe(2);
      paintBackgroundPhoto(out, { width: 960, height: 540 }, src, { ...bg, blur: 0.4 }); // 크기가 다르면 다시
      expect(filters.length).toBe(3);
    } finally { delete (globalThis as { OffscreenCanvas?: unknown }).OffscreenCanvas; }
  });
});

// 사진 편집 (PRD v3.1 R03) — 자르기 · 밝기 · 원본 비교 · 초기화 · 잘림/흐려짐 판정. 순수 함수만
import { describe, expect, it } from 'vitest';
import {
  buildProjectFromTemplate, evaluate, originalView, photoEditProblems, photoLight, photoWarnings, presetRetouch, resetPhoto, setPhotoEdit, validateSnapshot, zoomOutPhoto, cropBox, cropControls, forgetAsset, cropState, refitCrop, originalShape, moveCrop, zoomCrop,
  type ProjectSnapshot,
} from '../src/lib/media-scene';
import { applyQualityFix, runQualityCheck } from '../src/lib/media-scene/quality';

const P = '11111111-1111-4111-8111-111111111111';
const BIG = { [P]: { width: 4000, height: 3000 } };
const SMALL = { [P]: { width: 600, height: 450 } };

function carousel(): ProjectSnapshot {
  return buildProjectFromTemplate('photo-carousel', { aspect: '4:5', durationS: 10, hasModel: false, photos: [P], videos: [], logoAssetId: null, musicAssetId: null, title: 'Set', creator: 'Me', partCount: null, hasBuildSteps: false }).snapshot;
}
/** 사진 장면 하나 (움직임 · 칸 없음) */
function plain(aspect: ProjectSnapshot['aspect'] = '4:5'): ProjectSnapshot {
  const s = carousel(); const sc = s.scenes.find((x) => x.kind === 'media')!;
  const { mediaBox: _b, mediaSequence: _q, ...scene } = sc;
  return { ...s, aspect, tracks: [], durationFrames: 150, scenes: [{ ...scene, order: 0, startFrame: 0, durationFrames: 150, assetRefs: [P], mediaMotion: null }] };
}
const CROP = { x: 0.25, y: 0.1, w: 0.5, h: 0.6 };

describe('photo edit settings', () => {
  it('stores only the settings, and no field at all without them', () => {
    const s = plain();
    const edited = setPhotoEdit(s, P, { crop: CROP, brightness: 0.2 });
    expect(edited.photoEdits).toEqual({ [P]: { crop: CROP, brightness: 0.2 } });
    expect(edited.assets).toBe(s.assets);
    expect(validateSnapshot(edited).ok).toBe(true);
    expect(setPhotoEdit(s, P, { brightness: 0 })).toBe(s);
    expect(setPhotoEdit(s, P, { crop: { x: 0, y: 0, w: 1, h: 1 } })).toBe(s);
    expect('photoEdits' in setPhotoEdit(edited, P, { crop: undefined, brightness: 0 })).toBe(false);
  });
  it('clamps to the limits and refuses values outside them', () => {
    expect(setPhotoEdit(plain(), P, { brightness: 9 }).photoEdits![P]!.brightness).toBe(0.4);
    expect(setPhotoEdit(plain(), P, { crop: { x: 0.9, y: -1, w: 0.5, h: 0.05 } }).photoEdits![P]!.crop).toEqual({ x: 0.5, y: 0, w: 0.5, h: 0.2 });
    for (const bad of [null, [], { a: null }, { a: { brightness: 1 } }, { a: { crop: { x: 0.8, y: 0, w: 0.5, h: 1 } } }, { a: { crop: { x: 0, y: 0, w: 0.1, h: 1 } } }]) {
      expect(photoEditProblems(bad).length).toBeGreaterThan(0);
    }
  });
  it('one reset restores the photo and the retouch, and comparing changes nothing stored', () => {
    const s = plain();
    const edited = { ...setPhotoEdit(s, P, { crop: CROP, brightness: -0.1 }), retouch: presetRetouch('warm')! };
    const before = JSON.stringify(edited);
    expect(originalView(edited)).toEqual(s);
    expect(JSON.stringify(edited)).toBe(before);
    expect(resetPhoto(edited, P)).toEqual(s);
    expect(originalView(s)).toBe(s);
  });
  it('forgetting a removed file also forgets its settings', () => {
    const s = setPhotoEdit(plain(), P, { brightness: 0.1 });
    const emptied = { ...s, scenes: s.scenes.map((x) => ({ ...x, assetRefs: [] })) };
    expect('photoEdits' in forgetAsset(emptied, P)).toBe(false);
  });
  it('crop controls go to a box and back', () => {
    const box = cropBox({ photoRatio: 4 / 3, ratio: 4 / 5, size: 0.8, px: 0.25, py: 0.5 });
    const c = cropControls(box, 4 / 3);
    expect(c.ratio).toBeCloseTo(4 / 5); expect(c.size).toBeCloseTo(0.8); expect(c.px).toBeCloseTo(0.25); expect(c.py).toBeCloseTo(0.5);
    expect(cropBox({ photoRatio: 1, ratio: 1, size: 0, px: 0, py: 0 }).w).toBeCloseTo(0.2);
  });
});

describe('preview and export share evaluate()', () => {
  it('carries crop and brightness only when set; without settings the frame is exactly as before', () => {
    const s = plain();
    expect(evaluate(s, 0)!.media).not.toHaveProperty('crop');
    expect(evaluate(s, 0)!.media).not.toHaveProperty('brightness');
    expect(evaluate(setPhotoEdit(s, P, { crop: CROP, brightness: 0.1 }), 0)!.media).toMatchObject({ crop: CROP, brightness: 0.1 });
    expect(evaluate(originalView(setPhotoEdit(s, P, { crop: CROP })), 0)).toEqual(evaluate(s, 0));
  });
  it('moves the close-up point into the cropped photo', () => {
    const s = setPhotoEdit(plain(), P, { crop: CROP });
    const focused = { ...s, scenes: s.scenes.map((x) => ({ ...x, mediaMotion: { zoomFrom: 1, zoomTo: 1, easing: 'linear' as const, focus: { from: { x: 0.5, y: 0.4 }, to: { x: 0.5, y: 0.4 } } } })) };
    const f = evaluate(focused, 0)!.media!.focus!;
    expect(f.x).toBeCloseTo(0.5); expect(f.y).toBeCloseTo(0.5);
  });
  it('brightness is one layer: add light or cover with black', () => {
    expect(photoLight(undefined)).toBeNull();
    expect(photoLight(0.2)).toMatchObject({ composite: 'lighter', blend: 'plus-lighter', color: 'rgb(51, 51, 51)' });
    expect(photoLight(-0.3)).toMatchObject({ composite: 'source-over', color: 'rgba(0, 0, 0, 0.3)' });
  });
});

describe('cut and blurry warnings', () => {
  it('warns when another ratio cuts into the picked area, and the fix shows all of it', () => {
    // 4:5 화면에 맞춘 자르기: 4000×3000에서 0.6×1 = 2400×3000
    const fits = setPhotoEdit(plain('4:5'), P, { crop: { x: 0.2, y: 0, w: 0.6, h: 1 } });
    expect(photoWarnings(fits, BIG)).toEqual([]);
    const square: ProjectSnapshot = { ...fits, aspect: '1:1' };
    expect(photoWarnings(square, BIG)).toMatchObject([{ kind: 'cut', index: 0, fixable: true }]);
    const report = runQualityCheck({ snapshot: fits, aspect: '1:1', bounds: null, photos: BIG });
    const item = report.items.find((x) => x.rule === 'photo_cut')!;
    expect(item).toMatchObject({ severity: 'advice', params: { n: 1, ratio: '1:1' }, fix: { kind: 'photo_show_all' } });
    const fixed = applyQualityFix(fits, item.fix!, { aspect: '1:1', bounds: null, photos: BIG });
    expect(fixed.ok && photoWarnings({ ...fixed.snapshot, aspect: '1:1' }, BIG)).toEqual([]);
  });
  it('does not warn about a photo nobody cropped, however the ratio changes', () => {
    for (const a of ['1:1', '4:5', '9:16', '16:9'] as const) expect(photoWarnings(plain(a), BIG)).toEqual([]);
  });
  it('warns when the close-up point is left outside the crop', () => {
    const s = setPhotoEdit(plain(), P, { crop: { x: 0.2, y: 0, w: 0.6, h: 1 } });
    const off = { ...s, scenes: s.scenes.map((x) => ({ ...x, mediaMotion: { zoomFrom: 1, zoomTo: 1, easing: 'linear' as const, focus: { from: { x: 0.05, y: 0.5 }, to: { x: 0.05, y: 0.5 } } } })) };
    expect(photoWarnings(off, BIG)).toMatchObject([{ kind: 'point', fixable: false }]);
  });
  it('zooms out until the photo is sharp enough', () => {
    const base = setPhotoEdit(plain('1:1'), P, { crop: { x: 0.35, y: 0.3, w: 0.3, h: 0.4 } });
    const s = { ...base, scenes: base.scenes.map((x) => ({ ...x, mediaMotion: { zoomFrom: 1, zoomTo: 2, easing: 'linear' as const } })) };
    const dims = { [P]: { width: 1800, height: 1350 } };
    const scene = s.scenes[0]!.id;
    expect(photoWarnings(s, dims)).toMatchObject([{ kind: 'blurry', fixable: true }]);
    const out = zoomOutPhoto(s, scene, P, dims);
    expect(out.scenes[0]!.mediaMotion!.zoomTo).toBe(1);
    expect(out.photoEdits![P]!.crop!.w).toBeGreaterThan(0.3);
    expect(photoWarnings(out, dims).filter((w) => w.kind === 'blurry')).toEqual([]);
    const item = runQualityCheck({ snapshot: s, aspect: '1:1', bounds: null, photos: dims }).items.find((x) => x.rule === 'photo_blurry')!;
    const fixed = applyQualityFix(s, item.fix!, { aspect: '1:1', bounds: null, photos: dims });
    expect(fixed.ok && fixed.snapshot.photoEdits).toEqual(out.photoEdits);
  });
  it('a photo that is simply too small has no fix', () => {
    const [w] = photoWarnings(plain('9:16'), { [P]: { width: 200, height: 356 } });
    expect(w).toMatchObject({ kind: 'blurry', fixable: false });
    expect(photoWarnings(plain('1:1'), SMALL).every((x) => x.kind === 'blurry')).toBe(true);
  });
  it('names the slide for a carousel, and checks nothing without photo sizes', () => {
    const s = carousel();
    const tiny = runQualityCheck({ snapshot: s, aspect: '4:5', bounds: null, photos: { [P]: { width: 200, height: 200 } } });
    expect(tiny.items.find((x) => x.rule === 'photo_blurry')!.title).toBe('Slide {n}: this photo will look blurry');
    const without = runQualityCheck({ snapshot: s, aspect: '4:5', bounds: null });
    expect(without.checked).not.toContain('photo_blurry');
    expect(without.notChecked).not.toContain('photo_blurry');
    expect(tiny.score).toEqual(without.score);
  });
});

describe('the crop screen', () => {
  const WIDE = { [P]: { width: 1770, height: 1000 } };
  const id = (s: ProjectSnapshot) => s.scenes[0]!.id;
  it('starts with the frame-filling window, says which sides go, and suggests a ratio that keeps more', () => {
    const s = plain('4:5'); const c = cropState(s, id(s), P, WIDE)!;
    expect(c.chip).toBe('4:5'); expect(c.zoom).toBeCloseTo(1); expect(c.shown.h).toBe(1); expect(c.shown.w).toBeCloseTo(0.8 / 1.77);
    expect(c.lost).toEqual({ side: 'sides', suggest: '1:1' });
    expect(c.used).toEqual({ width: 800, height: 1000 }); expect(c.out).toEqual({ width: 1080, height: 1350 });
    expect(cropState(plain('16:9'), id(s), P, WIDE)!.lost).toBeNull();
    expect(cropState(s, id(s), P, {})).toBeNull();
  });
  it('original shows the whole photo, a ratio fills again, and one reset undoes both', () => {
    const s = setPhotoEdit(plain('4:5'), P, { crop: zoomCrop(1.77, 0.8, 2, { x: 0.3, y: 0.5 }), brightness: 0.1 });
    const whole = originalShape(s, id(s), P);
    expect(cropState(whole, id(s), P, WIDE)).toMatchObject({ chip: 'original', lost: null });
    const square = refitCrop({ ...s, aspect: '1:1' }, id(s), P, WIDE);
    const c = cropState(square, id(s), P, WIDE)!;
    expect(c.chip).toBe('1:1'); expect(c.zoom).toBeCloseTo(2, 1);
    expect(refitCrop(whole, id(s), P, WIDE).scenes[0]!.mediaClip!.fit).toBe('fill');
    const reset = resetPhoto(whole, P, id(s));
    expect('photoEdits' in reset).toBe(false); expect(reset.scenes[0]!.mediaClip!.fit).toBe('fill');
  });
  it('the frame stays inside the photo', () => {
    const b = { x: 0.2, y: 0, w: 0.5, h: 1 };
    expect(moveCrop(b, 1, 1)).toEqual({ x: 0.5, y: 0, w: 0.5, h: 1 });
    expect(zoomCrop(1, 1, 2, { x: 0, y: 1 })).toEqual({ x: 0, y: 0.5, w: 0.5, h: 0.5 });
  });
});

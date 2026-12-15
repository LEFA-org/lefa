// 작품 사진 다듬기의 순수 규칙 (Studio IA v2 · 0064): 크롭 사각형 · 돌린 뒤 크기 · 긴 변 한도 · 형식 · derivation 거르기 · 적용한 결과의 kind
import { describe, expect, it } from 'vitest';
import { DERIVE_CONFIG, appliedKind, cleanDerivation, cropOutputMime, cropOutputSize, rotatedSize, validCrop } from '../src/lib/media-derive-config';

describe('crop rectangle', () => {
  it('accepts a rectangle inside the picture (0..1) and refuses empty, outside or non-numbers', () => {
    expect(validCrop({ x: 0, y: 0, w: 1, h: 1 })).toBe(true);
    expect(validCrop({ x: 0.25, y: 0.1, w: 0.5, h: 0.9 })).toBe(true);
    expect(validCrop({ x: 0.5, y: 0, w: 0.5 + 1e-7, h: 1 })).toBe(true); // 끝의 반올림 오차
    expect(validCrop({ x: 0, y: 0, w: 0, h: 1 })).toBe(false);
    expect(validCrop({ x: -0.1, y: 0, w: 0.5, h: 0.5 })).toBe(false);
    expect(validCrop({ x: 0.6, y: 0, w: 0.5, h: 0.5 })).toBe(false);
    expect(validCrop({ x: 0, y: 0, w: Number.NaN, h: 1 })).toBe(false);
    expect(validCrop({ x: '0', y: 0, w: 1, h: 1 })).toBe(false);
    expect(validCrop(null)).toBe(false);
  });
});

describe('output size', () => {
  it('rotates first (90 · 270 swap the sides), then crops by ratio', () => {
    expect(rotatedSize(4000, 3000, 90)).toEqual({ width: 3000, height: 4000 });
    expect(rotatedSize(4000, 3000, 180)).toEqual({ width: 4000, height: 3000 });
    expect(cropOutputSize(4000, 3000, { x: 0, y: 0, w: 0.5, h: 0.5 }, 0)).toEqual({ width: 2000, height: 1500 });
    expect(cropOutputSize(4000, 3000, { x: 0, y: 0, w: 0.5, h: 0.25 }, 270)).toEqual({ width: 1500, height: 1000 });
  });

  it('shrinks to the long-side limit, keeping the ratio (48 MP iPhone photo → 4096 on the long side)', () => {
    const s = cropOutputSize(8064, 6048, { x: 0, y: 0, w: 1, h: 1 }, 0);
    expect(s).toEqual({ width: DERIVE_CONFIG.maxLongSide, height: 3072 });
    expect(cropOutputSize(8064, 6048, { x: 0, y: 0, w: 1, h: 1 }, 90)).toEqual({ width: 3072, height: 4096 });
    expect(cropOutputSize(3, 3, { x: 0, y: 0, w: 0.01, h: 0.01 }, 0)).toEqual({ width: 1, height: 1 }); // 1px보다 작아지지 않는다
  });

  it('keeps PNG as PNG and makes everything else JPEG', () => {
    expect(cropOutputMime('image/png')).toBe('image/png');
    expect(cropOutputMime('image/jpeg')).toBe('image/jpeg');
    expect(cropOutputMime('image/webp')).toBe('image/jpeg');
  });
});

describe('derivation from the client', () => {
  it('keeps only crop (with a 90° step) and view (with a revision id); never output', () => {
    expect(cleanDerivation({ kind: 'crop', crop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5, extra: 1 }, rotate: 90, more: 2 })).toEqual({ kind: 'crop', crop: { x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, rotate: 90 });
    expect(cleanDerivation({ kind: 'crop', crop: { x: 0, y: 0, w: 1, h: 1 }, rotate: 45 })).toBeNull();
    expect(cleanDerivation({ kind: 'crop', crop: { x: 0, y: 0, w: 2, h: 1 }, rotate: 0 })).toBeNull();
    const rev = '0b6f8a52-7d3c-4c39-9b0e-2f3f1f3f1f3f';
    expect(cleanDerivation({ kind: 'view', revisionId: rev, camera: { x: 1 } })).toEqual({ kind: 'view', revisionId: rev });
    expect(cleanDerivation({ kind: 'view', revisionId: 'v3' })).toBeNull();
    expect(cleanDerivation({ kind: 'output', outputId: rev, jobId: null, mediaProjectId: null })).toBeNull();
    expect(cleanDerivation('crop')).toBeNull();
  });
});

describe('kind of an applied Media Lab image', () => {
  it('is a render when any scene shows the model, an image when only photos, unknown without a snapshot', () => {
    expect(appliedKind({ scenes: [{ kind: 'media' }, { kind: 'model' }] })).toBe('render');
    expect(appliedKind({ scenes: [{ kind: 'media' }, { kind: 'media' }] })).toBe('image');
    expect(appliedKind({ scenes: [] })).toBe('image');
    expect(appliedKind(null)).toBeNull();
    expect(appliedKind({})).toBeNull();
  });
});

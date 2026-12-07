// 숨기기 · X-ray (ML-102): 부품 상태 → 그리는 법, 비치는 부품을 메시 · 정도별로 묶기, X-ray 몸 재질 · 가장자리 외곽선 (WebGL 없이)
import { Color, MeshBasicMaterial, MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { OUTLINE_COLOR, OUTLINE_STENCIL, XRAY_EDGE, XRAY_STENCIL, outlineMaskMaterial, outlineMaterial, xrayMaterial } from '../src/scene-look';
import { ghostGroups, partLook, type InstanceState } from '../src/viewer';

const st = (o: Partial<InstanceState> = {}): InstanceState => ({ offset: [0, 0, 0], rotation: [0, 0, 0, 1], visible: true, ...o });

describe('partLook', () => {
  it('maps a scene state to hidden, see-through or as is — hidden wins over opacity', () => {
    expect(partLook(null)).toEqual({ hidden: false, alpha: null });
    expect(partLook(st())).toEqual({ hidden: false, alpha: null });
    expect(partLook(st({ opacity: 1 }))).toEqual({ hidden: false, alpha: null });
    expect(partLook(st({ opacity: 0.25 }))).toEqual({ hidden: false, alpha: 0.25 });
    expect(partLook(st({ opacity: -1 }))).toEqual({ hidden: false, alpha: 0 });
    expect(partLook(st({ visible: false, opacity: 0.25 }))).toEqual({ hidden: true, alpha: null });
    // 옮기기 · 돌리기만 한 부품은 그대로 그린다
    expect(partLook(st({ offset: [0, 8, 0] }))).toEqual({ hidden: false, alpha: null });
  });
});

describe('ghostGroups', () => {
  it('groups see-through parts per drawn mesh and per opacity (rounded to 0.01), the most opaque first', () => {
    const slots: Record<number, { mesh: string; slot: number }[]> = {
      0: [{ mesh: 'brick', slot: 0 }], 1: [{ mesh: 'brick', slot: 3 }, { mesh: 'logo', slot: -1 }], 2: [{ mesh: 'brick', slot: 5 }], 3: [],
    };
    const g = ghostGroups(new Map([[0, 0.25], [1, 0.2504], [2, 0.6], [3, 0.5]]), (k) => slots[k] ?? []);
    expect([...g.keys()].sort()).toEqual(['brick', 'logo']);
    expect(g.get('brick')).toEqual([[0.6, [{ k: 2, slot: 5 }]], [0.25, [{ k: 0, slot: 0 }, { k: 1, slot: 3 }]]]);
    expect(g.get('logo')).toEqual([[0.25, [{ k: 1, slot: -1 }]]]);
    expect(ghostGroups(new Map(), () => []).size).toBe(0);
  });
});

describe('X-ray look', () => {
  it('copies the part’s own material (colour, lighting) and makes it see-through without hiding what is behind', () => {
    const base = new MeshStandardMaterial({ color: '#c91a09', roughness: 0.3 }); base.vertexColors = false;
    const m = xrayMaterial(base) as MeshStandardMaterial;
    expect(m).not.toBe(base);
    expect(m).toBeInstanceOf(MeshStandardMaterial);
    expect(m.color.getHexString()).toBe('c91a09'); expect(m.roughness).toBe(0.3);
    expect(m.transparent).toBe(true); expect(m.depthWrite).toBe(false);
    expect(base.transparent).toBe(false); expect(base.depthWrite).toBe(true); // 원래 재질은 그대로
  });

  it('draws the X-ray edge with the highlight outline method in its own colour and stencil value, so both can show at once', () => {
    const hot = outlineMaterial(); const edge = outlineMaterial(XRAY_EDGE, XRAY_STENCIL);
    expect(hot.color.equals(OUTLINE_COLOR)).toBe(true); expect(hot.stencilRef).toBe(OUTLINE_STENCIL);
    expect(edge.color.equals(new Color(XRAY_EDGE))).toBe(true); expect(edge.stencilRef).toBe(XRAY_STENCIL);
    expect(XRAY_STENCIL).not.toBe(OUTLINE_STENCIL);
    const mask = outlineMaskMaterial(XRAY_STENCIL);
    expect(mask).toBeInstanceOf(MeshBasicMaterial); expect(mask.stencilRef).toBe(XRAY_STENCIL); expect(mask.colorWrite).toBe(false);
    expect(outlineMaskMaterial().stencilRef).toBe(OUTLINE_STENCIL);
  });
});

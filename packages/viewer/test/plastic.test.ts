// 레고 플라스틱 재질 · 모서리 선 (WebGL 없이)
import { BoxGeometry, InstancedMesh, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { PartEdges } from '../src/edges';
import { PLASTIC, plasticMaterial } from '../src/plastic';

describe('plasticMaterial', () => {
  it('gives an opaque colour a satin gloss with a thin clear coat, keeping its side and name', () => {
    const base = new MeshStandardMaterial({ name: 'opaque', roughness: 0.4 });
    const m = plasticMaterial(base) as MeshPhysicalMaterial;
    expect(m).toBeInstanceOf(MeshPhysicalMaterial);
    expect(m.name).toBe('opaque');
    expect(m.roughness).toBe(PLASTIC.roughness); expect(m.clearcoat).toBe(PLASTIC.clearcoat); expect(m.metalness).toBe(0);
    expect(base.roughness).toBe(0.4); // 원래 재질은 그대로
  });

  it('makes see-through parts glassy and keeps their transparency', () => {
    const m = plasticMaterial(new MeshStandardMaterial({ transparent: true, opacity: 0.5 })) as MeshPhysicalMaterial;
    expect(m.transparent).toBe(true); expect(m.opacity).toBe(0.5);
    expect(m.roughness).toBe(PLASTIC.glassRoughness); expect(m.clearcoat).toBe(1);
  });

  it('leaves metals mirror-like and does not wrap a material twice', () => {
    const chrome = plasticMaterial(new MeshStandardMaterial({ metalness: 1, roughness: 0.05 })) as MeshPhysicalMaterial;
    expect(chrome.metalness).toBe(1); expect(chrome.roughness).toBe(0.05); expect(chrome.clearcoat).toBe(0);
    expect(plasticMaterial(chrome)).toBe(chrome);
  });
});

describe('PartEdges', () => {
  const part = () => { const root = new Object3D(); const o = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial(), 3); root.add(o); return { root, o }; };

  it('draws one edge set per mesh that shares the part matrices, so poses and steps carry over', () => {
    const { root, o } = part();
    const e = new PartEdges(); e.attach(root);
    const line = o.children[0] as InstancedMesh;
    expect(line).toBeDefined();
    expect(line.instanceMatrix).toBe(o.instanceMatrix);
    expect((line.geometry.getAttribute('position').count)).toBe(24); // 상자의 12개 모서리
    e.attach(root); expect(o.children).toHaveLength(1); // 두 번 달지 않는다
  });

  it('follows the part’s count and visibility each frame, and stays out of picking', () => {
    const { root, o } = part();
    const e = new PartEdges(); e.attach(root);
    const line = o.children[0] as InstancedMesh;
    o.count = 1; o.visible = false; e.sync();
    expect(line.count).toBe(1); expect(line.visible).toBe(false);
    o.visible = true; e.sync(); expect(line.visible).toBe(true);
    expect(line instanceof Mesh && line.raycast.length).toBe(0);
  });
});

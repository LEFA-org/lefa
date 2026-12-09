// 레고 플라스틱 재질 · 모서리 선 (WebGL 없이)
import { BoxGeometry, InstancedMesh, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, SphereGeometry, Vector2 } from 'three';
import { describe, expect, it } from 'vitest';
import { EDGE_LOOK } from '../src/edge-look';
import { fatEdgeGeometry, PartEdges } from '../src/edges';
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

  it('draws one fat-line set per part mesh that shares the part matrices and colours, so poses, steps and tints carry over', () => {
    const { o } = part();
    const e = new PartEdges(); e.attach([o]); e.setMode('thin');
    const line = o.children[0] as InstancedMesh;
    expect(line).toBeInstanceOf(InstancedMesh);
    expect(line.instanceMatrix).toBe(o.instanceMatrix);
    expect(line.geometry.getAttribute('position').count).toBe(12 * 4); // 상자의 모서리 12개 × 사각형 정점 4개
    expect(line.geometry.index!.count).toBe(12 * 6);
    e.attach([o]); expect(o.children).toHaveLength(1); // 두 번 달지 않는다
  });

  it('builds the line shape once per part shape, however many meshes use it', () => {
    const geo = new BoxGeometry(1, 1, 1);
    const a = new InstancedMesh(geo, new MeshStandardMaterial(), 2); const b = new InstancedMesh(geo, new MeshStandardMaterial(), 5);
    const e = new PartEdges(); e.attach([a, b]);
    expect((a.children[0] as Mesh).geometry).toBe((b.children[0] as Mesh).geometry);
  });

  it('stays hidden while off, follows the part’s count and visibility when on, and stays out of picking', () => {
    const { o } = part();
    const e = new PartEdges(); e.attach([o]);
    const line = o.children[0] as InstancedMesh;
    expect(line.visible).toBe(false); // 처음은 끔
    e.setMode('bold'); expect(line.visible).toBe(true);
    o.count = 1; o.visible = false; e.sync();
    expect(line.count).toBe(1); expect(line.visible).toBe(false);
    o.visible = true; e.sync(); expect(line.visible).toBe(true);
    e.setMode('off'); expect(line.visible).toBe(false);
    expect(line instanceof Mesh && line.raycast.length).toBe(0);
    expect(line.castShadow).toBe(false);
  });

  it('sets the width in device pixels and the shade for the chosen level', () => {
    const { o } = part();
    const e = new PartEdges(); e.attach([o]);
    e.setMode('bold'); e.setViewport(2, new Vector2(800, 600));
    expect(e.material.uniforms.width!.value).toBe(EDGE_LOOK.bold.width * 2);
    expect(e.material.uniforms.shade!.value).toBe(EDGE_LOOK.bold.shade);
    expect((e.material.uniforms.resolution!.value as Vector2).toArray()).toEqual([800, 600]);
  });
});

describe('fatEdgeGeometry', () => {
  it('keeps only hard edges: a box has 12, a smooth sphere has none', () => {
    expect(fatEdgeGeometry(new BoxGeometry(1, 1, 1)).getAttribute('position').count / 4).toBe(12);
    expect(fatEdgeGeometry(new SphereGeometry(1, 32, 16)).getAttribute('position').count).toBe(0);
  });

  it('gives each segment two corners at each end, pointing at the other end, one on each side', () => {
    const g = fatEdgeGeometry(new BoxGeometry(2, 2, 2));
    const pos = g.getAttribute('position'); const other = g.getAttribute('other'); const side = g.getAttribute('side');
    const at = (a: typeof pos, i: number) => [a.getX(i), a.getY(i), a.getZ(i)];
    expect(at(pos, 0)).toEqual(at(pos, 1)); expect(at(pos, 2)).toEqual(at(pos, 3));
    expect(at(other, 0)).toEqual(at(pos, 2)); expect(at(other, 2)).toEqual(at(pos, 0));
    expect([0, 1, 2, 3].map((i) => side.getX(i))).toEqual([1, -1, 1, -1]);
    expect(Array.from(g.index!.array.slice(0, 6))).toEqual([0, 1, 2, 0, 2, 3]);
  });
});

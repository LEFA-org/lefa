// 레고 플라스틱 재질 · 겉면 · 둥근 모서리 셰이더 · 모서리 선 (WebGL 없이)
import { Box3, BoxGeometry, Color, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, ShaderLib, SphereGeometry, Uint16BufferAttribute, Vector2, Vector3, Vector4, type WebGLProgramParametersWithUniforms } from 'three';
import { describe, expect, it } from 'vitest';
import { EDGE_LOOK } from '../src/edge-look';
import { fatEdgeGeometry, PartEdges } from '../src/edges';
import { partBoxes, PLASTIC, plasticMaterial, setBevel, type PartLook } from '../src/plastic';
import { REALISM, type Surface } from '../src/realism';
import { xrayMaterial } from '../src/scene-look';
import { splitBySurface } from '../src/viewer';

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

describe('finishes (R1)', () => {
  const look = (): PartLook => ({ bevel: { value: new Vector2(REALISM.bevel.widthMm, 0) }, body: new Box3(new Vector3(-8, 0, -8), new Vector3(8, 9.6, 8)), full: new Box3(new Vector3(-8, 0, -8), new Vector3(8, 11.3, 8)) });
  const opaque = () => new MeshStandardMaterial({ roughness: 0.4 });

  it('gives each finish its values from REALISM: chrome is a mirror, rubber is rough, pearl is half metal', () => {
    for (const finish of ['chrome', 'metallic', 'pearl', 'rubber', 'matte'] as const) {
      const m = plasticMaterial(opaque(), { finish, fleck: null }) as MeshPhysicalMaterial;
      const f = REALISM.finishes[finish];
      expect([finish, m.roughness, m.metalness, m.clearcoat, m.envMapIntensity]).toEqual([finish, f.roughness, f.metalness, f.clearcoat, f.envMapIntensity]);
      expect(m.userData.finish).toBe(finish);
    }
  });

  it('keeps a blended node see-through: an unknown colour becomes glass, rubber stays rubber', () => {
    const glass = plasticMaterial(new MeshStandardMaterial({ transparent: true, opacity: 0.5 }), { finish: 'abs', fleck: null }) as MeshPhysicalMaterial;
    expect(glass.userData.finish).toBe('transparent'); expect(glass.opacity).toBe(0.5);
    const rubber = plasticMaterial(new MeshStandardMaterial({ transparent: true, opacity: 0.5 }), { finish: 'rubber', fleck: null }) as MeshPhysicalMaterial;
    expect(rubber.userData.finish).toBe('rubber'); expect(rubber.transparent).toBe(true);
  });

  it('patches the physical shader for the bevel and flecks — every hook point is still in three’s shader', () => {
    const l = look();
    const m = plasticMaterial(opaque(), { finish: 'speckle', fleck: 'gold' }, l) as MeshPhysicalMaterial;
    expect(m.defines).toHaveProperty('LEFA_FLECK'); expect(m.defines).not.toHaveProperty('LEFA_BEVEL');
    const lib = ShaderLib.physical;
    const sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as unknown as WebGLProgramParametersWithUniforms;
    m.onBeforeCompile(sh, undefined as never);
    expect(sh.vertexShader).toContain('vLefaObj = transformed;');
    for (const s of ['vec3 lefaBend( vec3 n )', 'normal = lefaBend( normal );', 'clearcoatNormal = normal;', 'metalnessFactor = mix( metalnessFactor, 1.0, lefaOn );']) expect(sh.fragmentShader).toContain(s);
    const u = sh.uniforms as Record<string, { value: unknown }>;
    expect(u.lefaBevel).toBe(l.bevel); // 뷰어의 모든 재질이 같은 세기를 쓴다 (품질을 바꾸면 한 번에)
    expect((u.lefaBodyMax!.value as Vector3).y).toBe(9.6); expect((u.lefaFullMax!.value as Vector3).y).toBe(11.3);
    expect((u.lefaFleck!.value as Vector4).w).toBe(1);
    expect((u.lefaFleckColor!.value as Color).getHexString()).toBe(REALISM.fleckColors.gold.slice(1));
    // 알갱이가 없는 겉면은 같은 onBeforeCompile에 define만 다르다
    const abs = plasticMaterial(opaque(), { finish: 'abs', fleck: null }, l) as MeshPhysicalMaterial;
    expect(abs.customProgramCacheKey()).toBe(m.customProgramCacheKey());
    expect((abs.userData.lefaLook.lefaFleck.value as Vector4).w).toBe(0);
  });

  it('turns the bevel on and off with a #define, so Standard compiles the same shader as before (one recompile per switch)', () => {
    const m = plasticMaterial(opaque(), { finish: 'abs', fleck: null }, look());
    const v0 = m.version;
    expect(m.defines).not.toHaveProperty('LEFA_FLECK');
    setBevel(m, true); expect(m.defines).toHaveProperty('LEFA_BEVEL'); expect(m.defines).toHaveProperty('PHYSICAL'); expect(m.version).toBe(v0 + 1);
    setBevel(m, true); expect(m.version).toBe(v0 + 1); // 그대로면 다시 만들지 않는다
    setBevel(m, false); expect(m.defines).not.toHaveProperty('LEFA_BEVEL');
    const plain = new MeshStandardMaterial(); setBevel(plain, true); expect(plain.defines).not.toHaveProperty('LEFA_BEVEL'); // 부품 재질이 아니면 그대로
  });

  it('hands the bevel shader to X-ray copies so a see-through part keeps its rounded edges', () => {
    const m = plasticMaterial(opaque(), { finish: 'abs', fleck: null }, look());
    setBevel(m, true);
    const x = xrayMaterial(m);
    expect(x.defines).toHaveProperty('LEFA_BEVEL');
    expect(x.onBeforeCompile).toBe(m.onBeforeCompile);
    expect(x.userData.lefaLook).toBe(m.userData.lefaLook);
    expect(xrayMaterial(new MeshStandardMaterial()).userData.lefaLook).toBeUndefined();
  });
});

describe('partBoxes', () => {
  it('measures the whole part and its body (the first levels[2] indices — no studs or tubes), once per position buffer', () => {
    // 몸통 상자 (0..1) 앞, 스터드 삼각형 (y 1..1.5) 뒤
    const pos = new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 1, 0.4, 1, 0.4, 0.6, 1.5, 0.6, 0.4, 1.5, 0.6], 3);
    const index = new Uint16BufferAttribute([0, 1, 2, 3, 4, 5], 1);
    const b = partBoxes(pos, index, [6, 6, 3]);
    expect(b.body.max.toArray()).toEqual([1, 1, 1]); expect(b.full.max.y).toBe(1.5);
    expect(partBoxes(pos, index, [6, 6, 3])).toBe(b);
    const noLevels = partBoxes(new Float32BufferAttribute([0, 0, 0, 2, 2, 2], 3), null, null);
    expect(noLevels.body.equals(noLevels.full)).toBe(true);
  });
});

describe('splitBySurface', () => {
  const node = (instances: number[]) => {
    const root = new Object3D();
    const o = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial(), instances.length);
    o.instanceColor = new InstancedBufferAttribute(new Float32Array(instances.flatMap((k) => [k / 10, 0, 0, 1])), 4);
    instances.forEach((k, i) => o.setMatrixAt(i, new Matrix4().makeTranslation(k, 0, 0)));
    o.userData = { instances, levels: [36, 36, 36] };
    root.add(o);
    return { root, o };
  };
  const by = (map: Record<number, Surface['finish']>) => (k: number): Surface => ({ finish: map[k] ?? 'abs', fleck: null });

  it('leaves a node with one finish alone (most models — no extra draw calls)', () => {
    const { root, o } = node([2, 5, 9]);
    const out = splitBySurface(root, by({}));
    expect(root.children).toHaveLength(1); expect(out.get(o)).toEqual({ finish: 'abs', fleck: null }); expect(o.count).toBe(3);
  });

  it('splits mixed finishes into sibling nodes that keep their copies’ matrices, colours and order', () => {
    const { root, o } = node([2, 5, 7, 9]);
    const out = splitBySurface(root, by({ 5: 'chrome', 9: 'chrome' }));
    expect(root.children).toHaveLength(2);
    const t = root.children[1] as InstancedMesh;
    expect(o.userData.instances).toEqual([2, 7]); expect(o.count).toBe(2);
    expect(t.userData.instances).toEqual([5, 9]); expect(t.count).toBe(2);
    expect(t.userData.levels).toEqual([36, 36, 36]);
    expect(out.get(o)!.finish).toBe('abs'); expect(out.get(t)!.finish).toBe('chrome');
    const m = new Matrix4(); t.getMatrixAt(1, m); expect(new Vector3().setFromMatrixPosition(m).x).toBe(9);
    o.getMatrixAt(1, m); expect(new Vector3().setFromMatrixPosition(m).x).toBe(7);
    expect(t.instanceColor!.itemSize).toBe(4); expect(t.instanceColor!.getX(0)).toBeCloseTo(0.5);
    expect(o.instanceColor!.getX(1)).toBeCloseTo(0.7);
    expect(t.geometry).toBe(o.geometry); // 같은 형상 — 메모리 · BVH · 테두리 형상을 같이 쓴다
  });

  it('gives a plain (mirrored) mesh the finish of its one copy', () => {
    const root = new Object3D(); const m = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial()); m.userData = { instances: [3] }; root.add(m);
    expect(splitBySurface(root, by({ 3: 'rubber' })).get(m)!.finish).toBe('rubber');
  });
});

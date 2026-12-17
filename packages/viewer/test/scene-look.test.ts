import { BackSide, BufferGeometry, Color, DirectionalLight, HemisphereLight, InstancedBufferAttribute, InstancedMesh, MeshBasicMaterial, Scene } from 'three';
import { instanceColorAt, setInstanceColor } from '../src/viewer';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, OUTLINE_MIN_PX, OUTLINE_WIDTH, SceneLights, outlineMaterial, outlinePx, snapDirection, type LightRig } from '../src/scene-look';

const rig = (n: number): LightRig => ({
  hemisphere: { sky: '#ffeedd', ground: '#112233', intensity: 0.25 }, environment: 0.4,
  lights: Array.from({ length: n }, (_, i) => ({ color: '#ffffff', intensity: 1 + i, direction: [0, 1, 0] as [number, number, number] })),
});
const suns = (s: Scene) => s.children.filter((o): o is DirectionalLight => o instanceof DirectionalLight);

describe('SceneLights', () => {
  it('starts with the viewer’s usual look: one sky light and one sun', () => {
    const s = new Scene(); new SceneLights(s);
    expect(s.children.filter((o) => o instanceof HemisphereLight)).toHaveLength(1);
    expect(suns(s).filter((l) => l.visible)).toHaveLength(1);
    expect(suns(s)[0]!.intensity).toBe(DEFAULT_LOOK.sun.intensity);
    expect(s.environmentIntensity).toBe(DEFAULT_LOOK.environment);
  });

  it('places every light of a rig, reuses lights and turns off the ones a smaller rig does not use', () => {
    const s = new Scene(); const l = new SceneLights(s);
    l.apply(rig(3));
    expect(suns(s)).toHaveLength(3);
    expect(suns(s).map((x) => x.intensity)).toEqual([1, 2, 3]);
    expect(suns(s)[1]!.position.toArray()).toEqual([0, 1, 0]);
    expect(l.hemisphere.intensity).toBe(0.25);
    expect(l.hemisphere.color.getHexString()).toBe('ffeedd');
    expect(s.environmentIntensity).toBe(0.4);
    l.apply(rig(1));
    expect(suns(s)).toHaveLength(3); // 다시 만들지 않는다
    expect(suns(s).filter((x) => x.visible)).toHaveLength(1);
    expect(suns(s).slice(1).every((x) => x.intensity === 0)).toBe(true);
  });

  it('goes back to the usual look with null', () => {
    const s = new Scene(); const l = new SceneLights(s);
    l.apply(rig(2)); l.apply(null);
    expect(suns(s).filter((x) => x.visible)).toHaveLength(1);
    expect(suns(s)[0]!.position.toArray()).toEqual(DEFAULT_LOOK.sun.position);
    expect(l.hemisphere.intensity).toBe(DEFAULT_LOOK.hemisphere.intensity);
    expect(s.environmentIntensity).toBe(DEFAULT_LOOK.environment);
  });
});

describe('light step (미리보기 그림자 갱신 줄이기)', () => {
  const dirAt = (azDeg: number, elDeg = 35): [number, number, number] => { const a = (azDeg * Math.PI) / 180, e = (elDeg * Math.PI) / 180; return [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)]; };
  const sunRig = (azs: number[]): LightRig => ({ ...rig(2), lights: [{ color: '#fff', intensity: 1, direction: dirAt(azs[0]!) }, { color: '#fff', intensity: 1, direction: dirAt(azs[1] ?? azs[0]! + 90, 20) }] });

  it('snapDirection: step 0 leaves the direction alone; otherwise a unit vector on the grid, and the same direction always gives the same answer', () => {
    const d = dirAt(17.3, 41.7);
    expect(snapDirection(d, 0)).toBe(d); expect(snapDirection(d, -3)).toBe(d);
    const a = snapDirection(d, 3); expect(Math.hypot(...a)).toBeCloseTo(1, 5); expect(snapDirection(d, 3)).toEqual(a);
    expect((Math.atan2(a[0], a[2]) * 180) / Math.PI / 3).toBeCloseTo(Math.round(17.3 / 3), 4); // 방위가 3° 격자 위
    expect((Math.asin(a[1]) * 180) / Math.PI / 3).toBeCloseTo(Math.round(41.7 / 3), 4);
    expect(snapDirection(dirAt(17.3 + 0.2, 41.7), 3)).toEqual(a); // 격자 안의 작은 움직임은 같은 방향
  });

  it('with the step on, the shadow signature stays put while the key light moves inside a grid cell and changes when it crosses one; other lights are ignored', () => {
    const l = new SceneLights(new Scene()); l.setStep(3);
    l.apply(sunRig([10, 100])); const a = l.signature();
    l.apply(sunRig([10.4, 170])); expect(l.signature()).toBe(a); // 첫 빛이 격자 안 · 둘째 빛은 많이 움직여도 지도는 그대로
    l.apply(sunRig([13, 100])); expect(l.signature()).not.toBe(a); // 한 칸 넘음
  });

  it('with the step off (the default: export and the public viewer) every light counts exactly as before', () => {
    const s = new Scene(); const l = new SceneLights(s);
    l.apply(sunRig([10, 100])); const a = l.signature();
    l.apply(sunRig([10.4, 100])); expect(l.signature()).not.toBe(a);
    l.apply(sunRig([10, 170])); expect(l.signature()).not.toBe(a);
  });

  it('the step only moves the first light: the key light is snapped, the fill light keeps its direction', () => {
    const s = new Scene(); const l = new SceneLights(s); const r = sunRig([10.4, 100]);
    l.setStep(0); l.apply(r); const off = suns(s).map((x) => x.position.toArray());
    l.setStep(3); l.apply(r); const on = suns(s).map((x) => x.position.toArray());
    expect(on[1]).toEqual(off[1]); expect(on[0]).not.toEqual(off[0]);
  });
});

describe('outline', () => {
  it('is the same share of the picture at any size, so the preview and a 1080p file look alike', () => {
    expect(outlinePx(1080, 1920)).toBeCloseTo(1080 * OUTLINE_WIDTH);
    expect(outlinePx(540, 960) / 540).toBeCloseTo(outlinePx(1080, 1920) / 1080);
    expect(outlinePx(100, 100)).toBe(OUTLINE_MIN_PX); // 아주 작아도 보인다
  });

  it('draws back faces only and pushes them out in the vertex shader (instanced or not)', () => {
    const m = outlineMaterial();
    expect(m.side).toBe(BackSide);
    const sh = { uniforms: {} as Record<string, unknown>, vertexShader: 'void main() {\n#include <project_vertex>\n}', fragmentShader: '' };
    m.onBeforeCompile(sh as never, undefined as never);
    expect(Object.keys(sh.uniforms).sort()).toEqual(['uOutlinePx', 'uViewport']);
    expect(sh.vertexShader).toContain('uniform float uOutlinePx;');
    expect(sh.vertexShader).toContain('instanceMatrix');
    expect(sh.vertexShader).toContain('gl_Position.xy +=');
  });
});

describe('instance colours', () => {
  it('reads and writes RGBA instance colours (litor-pack glb) without sliding into the next copy', () => {
    const m = new InstancedMesh(new BufferGeometry(), new MeshBasicMaterial(), 4);
    // 빨강 넷, RGBA
    m.instanceColor = new InstancedBufferAttribute(new Float32Array([0.5, 0, 0, 1, 0.5, 0, 0, 1, 0.5, 0, 0, 1, 0.5, 0, 0, 1]), 4);
    for (let i = 0; i < 4; i++) expect(instanceColorAt(m, i, new Color()).toArray()).toEqual([0.5, 0, 0]);
    setInstanceColor(m, 2, new Color(0, 0.25, 1));
    expect(instanceColorAt(m, 2, new Color()).toArray()).toEqual([0, 0.25, 1]);
    expect(instanceColorAt(m, 3, new Color()).toArray()).toEqual([0.5, 0, 0]);
    expect(m.instanceColor.getW(2)).toBe(1);
  });
});

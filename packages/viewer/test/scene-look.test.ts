import { BackSide, BufferGeometry, Color, DirectionalLight, HemisphereLight, InstancedBufferAttribute, InstancedMesh, MeshBasicMaterial, Scene } from 'three';
import { instanceColorAt, setInstanceColor } from '../src/viewer';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, OUTLINE_MIN_PX, OUTLINE_WIDTH, SceneLights, outlineMaterial, outlinePx, type LightRig } from '../src/scene-look';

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

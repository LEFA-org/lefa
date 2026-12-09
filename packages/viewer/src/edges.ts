// 부품의 모서리 선. 실제 레고 사진에서 벽돌끼리 맞닿은 틈 · 모서리 · 스터드 둘레가 가늘고 어두운 선으로 또렷하다 (LDraw 렌더의 edge line과 같은 효과).
// 같은 형상 버퍼에서 한 번 뽑은 모서리를, 부품 메시의 인스턴스 행렬 · 색을 그대로 공유하는 선 묶음으로 그린다 —
// 포즈 · 단계(크기 0) · 색 입히기가 따로 신경 쓰지 않아도 따라온다
import { BufferGeometry, Color, EdgesGeometry, InstancedMesh, LineBasicMaterial, LineSegments, Mesh, type Object3D } from 'three';

/** 이 각도보다 꺾인 모서리만 선으로 (둥근 면의 이음매는 뺀다) */
export const EDGE_ANGLE = 38;
/** 선 색 = 부품 색 × 이 값 (같은 색조의 짙은 선) */
export const EDGE_SHADE = 0.32;

/** 삼각형이 이보다 많은 모델은 선을 그리지 않는다 (그리기 호출이 두 배가 되어 모바일 프레임이 빠듯하다. perf: 1만 부품에서 모바일 15.5ms) — TBD */
export const EDGE_MAX_TRIANGLES = 2_000_000;

const cache = new WeakMap<BufferGeometry, BufferGeometry>();
function edgesOf(g: BufferGeometry): BufferGeometry {
  let e = cache.get(g);
  if (!e) { e = new EdgesGeometry(g, EDGE_ANGLE); cache.set(g, e); }
  return e;
}

export class PartEdges {
  private readonly material = new LineBasicMaterial({ color: new Color(EDGE_SHADE, EDGE_SHADE, EDGE_SHADE), transparent: true, opacity: 0.5, depthWrite: false });
  private readonly pairs: [Mesh, Mesh][] = [];
  visible = true;

  /** 메시마다 선 묶음을 자식으로 단다. 투명 부품(재질이 비치는)은 선도 같이 비친다 */
  attach(root: Object3D) {
    const meshes: Mesh[] = [];
    root.traverse((o) => { if (o instanceof Mesh && !(o.userData.partEdges)) meshes.push(o); });
    for (const o of meshes) {
      const geo = edgesOf(o.geometry);
      let line: Mesh;
      if (o instanceof InstancedMesh) {
        // 선을 인스턴싱으로 그린다: 메시 클래스를 그대로 쓰되 그리기 방식을 선으로 (three는 isLine · isMesh로 가른다)
        const t = new InstancedMesh(geo, this.material, o.instanceMatrix.count);
        t.instanceMatrix = o.instanceMatrix;
        if (o.instanceColor) t.instanceColor = o.instanceColor;
        t.count = o.count;
        Object.assign(t, { isMesh: false, isLine: true, isLineSegments: true });
        line = t;
      } else {
        line = new LineSegments(geo, this.material) as unknown as Mesh;
      }
      line.raycast = () => {};
      line.frustumCulled = false;
      line.renderOrder = 1;
      line.userData.partEdges = true; o.userData.partEdges = true;
      o.add(line);
      this.pairs.push([o, line]);
    }
  }

  /** 프레임마다: 부품 묶음의 개수 · 보임을 따라간다 (안에 묻힌 부품을 몸통만 그리는 묶음은 개수가 바뀐다) */
  sync() {
    for (const [o, l] of this.pairs) {
      if (l instanceof InstancedMesh && o instanceof InstancedMesh) l.count = o.count;
      l.visible = this.visible && o.visible;
    }
  }

  dispose() { this.material.dispose(); for (const [, l] of this.pairs) l.removeFromParent(); this.pairs.length = 0; }
}

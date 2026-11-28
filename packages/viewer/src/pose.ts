// 포즈: rig.json 관절을 부모 → 자식 순서로 돌려서 세그먼트마다 변환 행렬을 만든다 (Litor Joint.axes 문서와 같은 규칙)
// 자식 = P · T(pivot) · R(axes[0], a0) · R(axes[1], a1) · R(axes[2], a2) · T(-pivot)  — 피벗과 축은 정지 상태(rest) 기준
import { Matrix4, Vector3 } from 'three';
import type { RigFile } from '@lefa/model-package';

export type JointAngles = Record<string, [number, number, number]>;

/** 관절 한계 안으로 자른다 — LEFA는 경고하지 않고 자른다 */
export function clampAngles(rig: RigFile, joints: JointAngles): JointAngles {
  const out: JointAngles = {};
  for (const j of rig.joints) {
    const a = joints[j.key];
    if (!a) continue;
    out[j.key] = a.map((v, i) => Math.min(j.limits[i]![1], Math.max(j.limits[i]![0], v))) as [number, number, number];
  }
  return out;
}

/** 세그먼트 id → 월드 변환. 관절이 없거나 각도가 0이면 단위 행렬 */
export function segmentMatrices(rig: RigFile, joints: JointAngles): Map<number, Matrix4> {
  const byChild = new Map(rig.joints.map((j) => [j.child, j]));
  const out = new Map<number, Matrix4>();
  const axis = new Vector3(); const r = new Matrix4();
  const visit = (seg: number, guard: Set<number>): Matrix4 => {
    const done = out.get(seg);
    if (done) return done;
    const j = byChild.get(seg);
    if (!j || guard.has(seg)) { const m = new Matrix4(); out.set(seg, m); return m; }
    guard.add(seg);
    const parent = visit(j.parent, guard);
    const a = joints[j.key] ?? [0, 0, 0];
    const p = new Vector3(...j.pivot);
    const m = parent.clone().multiply(new Matrix4().makeTranslation(p.x, p.y, p.z));
    for (let i = 0; i < 3; i++) if (a[i]) m.multiply(r.makeRotationAxis(axis.set(...j.axes[i]!).normalize(), a[i]!));
    m.multiply(new Matrix4().makeTranslation(-p.x, -p.y, -p.z));
    out.set(seg, m);
    return m;
  };
  for (const s of rig.segments) visit(s.id, new Set());
  return out;
}

/** 인스턴스 안정 ID → 세그먼트 id */
export function segmentOf(rig: RigFile): Map<string, number> {
  const m = new Map<string, number>();
  for (const s of rig.segments) for (const id of s.instances) m.set(id, s.id);
  return m;
}

// Floating · Submodel 측정 도우미: 한 프레임의 모든 부품 상자(오프셋 · 세로축 기울임 반영)끼리 겹친 쌍을 센다 — 날아오는 부품 대 놓인 부품만 보는 통과 방지 검증기(findPenetrationsInScene)와 달리 기다리는 부품끼리도 본다.
import { modelStateAt, overlapsAtRest, worldBoxesOf, type ModelInfo, type Scene } from '../src/lib/media-scene';

/** frame의 모든 부품 쌍 겹침 수 (원래부터 겹친 쌍은 뺀다). 부품 상자는 줄인 상자(shr)를 쓰고, 기울임은 가운데 둘레의 회전 상자로 부풀린다 */
export function overlapsAtFrame(model: ModelInfo, scene: Scene, frame: number, fps: number): { pairs: number; maxTiltDeg: number; examples: [number, number][] } {
  const w = worldBoxesOf(model); if (!w) return { pairs: 0, maxTiltDeg: 0, examples: [] };
  const st = modelStateAt(scene, model, frame, fps).instances; const n = model.instances.length; const box = new Float64Array(n * 6); let maxTilt = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 6; for (let k = 0; k < 6; k++) box[o + k] = w.shr[o + k]!;
    if (Number.isNaN(box[o]!)) continue;
    const s = st[model.instances[i]!.id];
    if (s) {
      const q = s.rotation; const ang = 2 * Math.atan2(q[1]!, q[3]!); const c = Math.abs(Math.cos(ang)), sn = Math.abs(Math.sin(ang)); maxTilt = Math.max(maxTilt, Math.abs(ang) * 180 / Math.PI);
      const cx = (box[o]! + box[o + 3]!) / 2, cz = (box[o + 2]! + box[o + 5]!) / 2; const hx = (box[o + 3]! - box[o]!) / 2, hz = (box[o + 5]! - box[o + 2]!) / 2;
      const ex = hx * c + hz * sn, ez = hx * sn + hz * c; const [ox, oy, oz] = s.offset as unknown as [number, number, number];
      box[o] = cx - ex + ox; box[o + 3] = cx + ex + ox; box[o + 2] = cz - ez + oz; box[o + 5] = cz + ez + oz; box[o + 1]! += oy; box[o + 4]! += oy;
    }
  }
  const cell = 32; const grid = new Map<string, number[]>(); const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  for (let i = 0; i < n; i++) {
    const o = i * 6; if (Number.isNaN(box[o]!)) continue; const s = st[model.instances[i]!.id]; if (s && !s.visible) continue;
    for (let x = Math.floor(box[o]! / cell); x <= Math.floor(box[o + 3]! / cell); x++) for (let y = Math.floor(box[o + 1]! / cell); y <= Math.floor(box[o + 4]! / cell); y++) for (let z = Math.floor(box[o + 2]! / cell); z <= Math.floor(box[o + 5]! / cell); z++) { const k = key(x, y, z); const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); }
  }
  const seen = new Set<number>(); const examples: [number, number][] = []; let pairs = 0;
  for (const l of grid.values()) for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) {
    const i = l[a]!, j = l[b]!; const id = i * n + j; if (seen.has(id)) continue; seen.add(id);
    const p = i * 6, q = j * 6;
    if (box[p]! < box[q + 3]! && box[p + 3]! > box[q]! && box[p + 1]! < box[q + 4]! && box[p + 4]! > box[q + 1]! && box[p + 2]! < box[q + 5]! && box[p + 5]! > box[q + 2]! && !overlapsAtRest(w, i, j)) { pairs++; if (examples.length < 5) examples.push([i, j]); }
  }
  return { pairs, maxTiltDeg: maxTilt, examples };
}

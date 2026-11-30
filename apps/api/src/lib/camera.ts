// 저장하는 카메라 (05-06 기본 시점 · 게시물 프리셋): 들어온 값을 믿지 않고 모양 · 범위를 확인한다. 잘못된 값은 null — 화면은 모델 크기로 정한 기본 시점을 쓴다
export type SavedCamera = { position: [number, number, number]; target: [number, number, number]; fov: number };

const vec = (v: unknown): [number, number, number] | null =>
  Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= 1e6)
    ? (v.slice(0, 3).map((x) => Math.round((x as number) * 100) / 100) as [number, number, number]) : null;

export function cleanCamera(c: unknown): SavedCamera | null {
  if (!c || typeof c !== 'object') return null;
  const o = c as Record<string, unknown>;
  const position = vec(o.position); const target = vec(o.target);
  if (!position || !target || typeof o.fov !== 'number' || !Number.isFinite(o.fov) || o.fov < 10 || o.fov > 100) return null;
  if (Math.hypot(position[0] - target[0], position[1] - target[1], position[2] - target[2]) < 0.01) return null;
  return { position, target, fov: Math.round(o.fov * 10) / 10 };
}

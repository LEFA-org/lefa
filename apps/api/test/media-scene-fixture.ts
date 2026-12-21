// Media Lab v2 장면 코어 테스트의 공용 모델 · 난수 (DB 없음)
import { contentBounds, silhouettePad } from '../src/lib/media-scene/camera';
import { evaluate, type Bounds, type ModelInfo, type ProjectSnapshot, type Scene } from '../src/lib/media-scene';

/** 4 × 3 × 4 격자의 브릭 (mm, y 위). 층마다 build step, 앞 · 뒤 반쪽이 서브모델 */
export function gridModel(o: { steps?: boolean; offset?: [number, number, number] } = {}): ModelInfo {
  const [ox, oy, oz] = o.offset ?? [0, 0, 0];
  const instances: ModelInfo['instances'] = [];
  for (let y = 0; y < 3; y++) for (let x = 0; x < 4; x++) for (let z = 0; z < 4; z++) {
    const t = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ox + x * 16 - 24, oy + y * 9.6, oz + z * 16 - 24, 1];
    instances.push({ id: `${y}${x}${z}`, step: o.steps === false ? null : y + 1, submodel: z < 2 ? 1 : 2, transform: t });
  }
  const bounds: Bounds = { min: [ox - 32, oy, oz - 32], max: [ox + 32, oy + 28.8, oz + 32] };
  return { bounds, instances };
}

/** 테스트용 결정적 난수 */
export function rng(seed: number) {
  let t = seed >>> 0;
  return () => { t = (t + 0x6d2b79f5) >>> 0; let r = Math.imul(t ^ (t >>> 15), t | 1); r ^= r + Math.imul(r ^ (r >>> 7), r | 61); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}

/**
 * 조립 컷(build-follow)에서 그 프레임에 제자리에 놓인 부품의 윤곽 — 카메라가 맞추는 것. 이 컷은 완성 모델 전체가 아니라 이것이 화면 안에 있다.
 * 조립 컷이 아니면 null (그러면 모델 전체 상자로 점검한다), 아직 놓인 부품이 하나도 없으면 'nothing' (볼 것이 없다)
 */
export function placedHull(s: ProjectSnapshot, sc: Scene, localFrame: number, model: ModelInfo): Bounds | 'nothing' | null {
  // Cinematic Assembly: 카메라는 조립 위치를 따라간다 (options.shots) — 화면 안이어야 하는 것은 완성 모델이 아니라 지금 날아오는 부품 · 막 놓인 부품(하이라이트), 하이라이트가 없는 프레임은 볼 것이 없다
  if (sc.cameraTrack.options.shots?.length) {
    const ids = new Set(evaluate(s, sc.startFrame + localFrame, { models: { model } })!.model!.highlight?.ids ?? []);
    return ids.size ? contentBounds(model.instances.filter((i) => ids.has(i.id)), silhouettePad(model.bounds, model.instances), model.bounds) ?? 'nothing' : 'nothing';
  }
  if (!sc.animationTracks.some((a) => a.kind === 'assemble' && a.order === 'build-step') || sc.cameraTrack.options.turntable !== true) return null;
  const st = evaluate(s, sc.startFrame + localFrame, { models: { model } })!.model!.instances;
  const placed = model.instances.filter((i) => { const x = st[i.id]; return !x || (x.visible && !x.offset[0] && !x.offset[1] && !x.offset[2]); });
  return contentBounds(placed, silhouettePad(model.bounds, model.instances), model.bounds) ?? 'nothing';
}

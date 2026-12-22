// 시퀀스 코어 변경 전후 비교용: 모든 3D 템플릿 × 대표 모델의 프레임 해시 (evaluate 전체 결과 — 부품 · 카메라 · 하이라이트). SEQ_GOLDEN_WRITE=1이면 test/fixtures/seq-core-golden.json을 다시 만든다
import { createHash } from 'node:crypto';
import { buildProjectFromTemplate, evaluate, REGISTRY_SLUGS, registryEntry, type ModelInfo, type ProjectSnapshot } from '../src/lib/media-scene';
import { big, car, cube, ginger } from './media-seq-fixtures';

export const GOLDEN_MODELS: Record<string, () => ModelInfo> = { car, cube, ginger: () => ginger(), 'ginger-nosteps': () => ginger({ steps: 'zero' }), 'ginger-nobox': () => ginger({ boxes: false }), big };
export const goldenSlugs = () => REGISTRY_SLUGS.filter((s) => registryEntry(s)!.family !== 'photo');
export function buildFor(slug: string, model: ModelInfo): ProjectSnapshot {
  return buildProjectFromTemplate(slug as never, { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: model.instances.some((i) => (i.step ?? 0) > 0), title: 'Golden', creator: 'Me', partCount: model.instances.length, model } as never).snapshot;
}
/** 숫자를 1e-4로 반올림해서 해시한다 — 부동소수 끝자리(Math.sin · pow 등)는 CPU · OS마다 달라 원본 그대로 해시하면 맥에서 만든 값이 리눅스 CI에서 어긋난다 */
const round = (_k: string, v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1e4) / 1e4 : v);
/** 프레임 f에서 evaluate 결과의 해시 입력 (JSON — 숫자는 1e-4로 반올림) */
export function digestOf(s: ProjectSnapshot, model: ModelInfo, every: number): string {
  const h = createHash('sha256');
  const last = s.durationFrames - 1;
  for (let f = 0; f <= last; f += every) h.update(JSON.stringify(evaluate(s, f, { models: { m: model } }), round));
  h.update(JSON.stringify(evaluate(s, last, { models: { m: model } }), round));
  return h.digest('hex').slice(0, 20);
}

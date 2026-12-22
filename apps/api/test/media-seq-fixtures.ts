// 조립 시퀀스 코어 테스트의 공용 모델 (DB 없음): 샘플 차(61, 단계 · 서브모델, 상자 없음) · Gingerbread House(1461, 상자 있음) · 큐브(178, 합성) · 단계 없는 모델 · 합성 대형(5000)
import { readFileSync } from 'node:fs';
import { modelInfoOf, type Bounds, type ModelInfo } from '../src/lib/media-scene';

type Sample = { title: string; bounds: Bounds; submodels: { id: number; name: string }[]; instances: [number, number, number, number, number][] };
const SAMPLES = JSON.parse(readFileSync(new URL('./fixtures/assembly-samples.json', import.meta.url), 'utf8')) as Record<'car', Sample>;
/** 샘플 차: 61부품 · 단계 · 서브모델 있음 · 부품 상자 없음 (통과 방지는 예전 방향 그대로) */
export const car = (): ModelInfo => modelInfoOf(SAMPLES.car.bounds, SAMPLES.car.instances.map(([step, submodel, x, y, z], i) => ({ id: String(i), step, submodel, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] })), { submodels: SAMPLES.car.submodels });

type GingerFx = { bounds: Bounds; parts: { designation: string; name: string; box: [number, number, number, number, number, number] }[]; submodels: { id: number; name: string }[]; instances: (number | null)[][] };
const FX = JSON.parse(readFileSync(new URL('./fixtures/clear-path-ginger.json', import.meta.url), 'utf8')) as GingerFx;
/** Gingerbread House 10267: 1461부품 · 178종 모두 상자 있음 · 단계 · 서브모델 있음. zero = 모든 부품 단계 0 (단계 정보 없는 파일 — Litor가 만든 것) · none = 단계 · 서브모델 없음(null) */
export const ginger = (o: { steps?: 'real' | 'zero' | 'none'; boxes?: boolean } = {}): ModelInfo => {
  const steps = o.steps ?? 'real';
  return modelInfoOf(FX.bounds, FX.instances.map((r, i) => {
    const [part, step, submodel, a, b, c, d, e, f, g, h, k, x, y, z] = r as number[];
    return { id: `i${i}`, part, step: steps === 'zero' ? 0 : steps === 'none' ? null : step ?? null, submodel: steps === 'real' ? submodel ?? null : null, transform: [a!, b!, c!, 0, d!, e!, f!, 0, g!, h!, k!, 0, x!, y!, z!, 1] };
  }), { parts: FX.parts.map((p) => ({ designation: p.designation, name: p.name, ...(o.boxes === false ? {} : { box: p.box }) })), submodels: FX.submodels });
};

const BRICK: readonly number[] = [0, 0, 0, 16, 9.6, 16];
/** 합성: 격자 브릭 n개 (층마다 한 단계). 부품 종류 세 가지(이름의 n x m이 크기) */
export function grid(n: number, o: { steps?: boolean; footprint?: number } = {}): ModelInfo {
  const W = o.footprint ?? Math.ceil(Math.sqrt(n / 4));
  const kinds = [[0, 0, 0, 16, 9.6, 16], [0, 0, 0, 32, 9.6, 16], [0, 0, 0, 16, 19.2, 16]] as const;
  const instances = Array.from({ length: n }, (_, i) => {
    const layer = Math.floor(i / (W * W)); const r = i % (W * W); const x = (r % W) * 16, z = Math.floor(r / W) * 16, y = layer * 9.6;
    return { id: `s${i}`, part: i % 3, step: o.steps === false ? null : layer + 1, submodel: null, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] };
  });
  const maxLayer = Math.floor((n - 1) / (W * W));
  return modelInfoOf({ min: [0, 0, 0], max: [W * 16, (maxLayer + 1) * 9.6, W * 16] }, instances, { parts: kinds.map((box, i) => ({ designation: `${i}`, name: `Brick ${i + 1} x 2`, box })) });
}
/** 큐브 178부품 (합성 — 6 × 6 바닥 · 5층에서 2개 뺀 것) */
export const cube = (): ModelInfo => grid(178, { footprint: 6 });
/** 큰 모델 5000부품 (합성) */
export const big = (): ModelInfo => grid(5000);
export const unitBrick = BRICK;

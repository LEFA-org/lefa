// Guided 계획 출력(트랙 · 구도 · 묶음 · 박자 · 회전 박자)은 파일을 나누는 리팩터링(Z1)에서 한 비트도 달라지면 안 된다.
// test/fixtures/guided-plan-golden.json은 나누기 전 코드(6b943e6a)가 만든 계획의 sha256이다. 일부러 순서 · 박자 · 카메라를 바꿀 때만 WRITE_GOLDEN=1로 다시 쓴다.
// 다시 쓴 적: 2026-12-24 Full Build의 개별 부품 후보를 전 부품으로 바꾸며 cubeFullBuild · gingerFull 두 칸.
// 2026-12-24 구역 순서(Z4): 구역이 둘 이상인 모델의 칸(cube* · ginger* · grid1000 · big60 · shortAfterTurn)과 그것들을 담은 naturalFrames · registry. 이어서 리뷰 후속(복사본 한 벌씩 · 같은 차례, 본체 합치기 설정)으로 ginger45 · ginger20 · ginger90 · gingerFull · gingerCompact · gingerNoBox45 · naturalFrames · registry. 구역이 하나인 car* · grid10 · grid100 · mirrored20 · linked20 · empty20 · tooShort는 그대로.
// 2026-12-24 구역 카메라(Z5): 구역이 둘 이상인 모델의 칸만 (위와 같은 목록) — 구도 = 구역 · 구역 최소 시간 · zones 출력. 하나인 모델의 칸은 그대로.
// 2026-12-24 Z4 리뷰 후속과 Z5를 합친 뒤 다시 생성: 구역이 둘 이상인 모델의 칸만.
// 2026-12-25 안쪽부터(벽보다 안의 부품이 먼저) · 카메라를 더 느리게 · 더 뒤에서 · 개별 부품 간격 12.5% 단축: 모든 칸을 다시 씀 (순서 · 박자 · 구도가 모두 바뀜).
// 덩어리 붙이기(Z9)는 끄고 잰다(sideBuild: false) — 골든을 다시 쓰지 않아 "끄면 그전과 같다"가 여기서 지켜진다. 켠 쪽은 media-guided-lump.test.ts.
// 2026-12-24 구역 카메라 가림: 다른 물체가 앞을 덮지 않는 방위 · 높이, 다른 물체로 넘어갈 때 더 멀리 도는 회전 — 물체가 둘 이상인 모델의 칸(ginger*)과 naturalFrames · registry.
// 2026-12-25 보이는 조립 순서(asm-r1): 구덩이 금지 · 블록을 끊는 규칙 · 놓는 차례로 다시 자른 구역 — 구역이 둘 이상이거나 복사본이 있는 모델의 칸과 naturalFrames · registry (31칸). 구역이 하나이고 구덩이가 없는 모델의 칸은 그대로.
// 2026-12-25 뚫지 않기 · 안쪽부터(asm-r3): 꽂힘 순서 · 안쪽 띠를 모순 없이 지킬 수 있는 모델의 칸(cube* · grid100 · grid1000 · big60)과 naturalFrames · registry (23칸). 못 지키는 모델(ginger*)과 구역이 하나인 모델의 칸은 그대로.
// 2026-12-25 따라가는 카메라 · 면 단위 · 겉 타일 떼기(asm-r3 3차): 구도가 "구역 하나 = 구도 하나"에서 조립 자리를 따라가는 구도로 바뀌어 부품 상자가 있는 모델의 칸 전부(상자가 없는 car*는 끝의 긴 꼬리만), 순서(겉 타일을 맨 마지막에 · 면 하나씩)와 박자(면의 부품은 하나씩 · 면 사이의 틈 · 끝의 긴 꼬리)가 바뀐 칸, naturalFrames · registry (36칸). 그대로인 칸: empty20 · tooShort · shortAfterTurn.
// 2026-12-26 흐름(G.beat.flow): 덩어리 안에서 같은 간격 · 같은 움직임, 자연 길이 절반 — 트랙 · 박자가 바뀌는 36칸을 다시 씀. 흐름을 끄면 직전 골든과 비트 단위로 같아요 (확인함).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { modelInfoOf, type ModelInfo } from '../src/lib/media-scene';
import { buildSequence, type AssemblySequence, type SequenceInput } from '../src/lib/media-scene/assembly-sequence';
import { guidedNaturalFrames, guidedPlan } from '../src/lib/media-scene/assembly-sequence/guided';
import { heroEndView } from '../src/lib/media-scene/scene-sequence';
import { big, car, cube, ginger, grid } from './media-seq-fixtures';

const GOLDEN = new URL('./fixtures/guided-plan-golden.json', import.meta.url);
const T = (x: number, y: number, z: number): number[] => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
/** 좌우 대칭 (대칭 쌍) */
const mirrored = (): ModelInfo => {
  const parts = [{ designation: 'plate', name: 'Plate 8 x 8', box: [0, 0, 0, 64, 3.2, 64] }, { designation: 'b', name: 'Brick 1 x 1', box: [0, 0, 0, 8, 9.6, 8] }];
  const inst = [{ id: 'p', part: 0, transform: T(0, 0, 0), color: 1 }, ...[0, 1, 2, 3].flatMap((k) => [{ id: `l${k}`, part: 1, transform: T(8, 3.2 + k * 9.6, 8), color: 2 }, { id: `r${k}`, part: 1, transform: T(48, 3.2 + k * 9.6, 8), color: 2 }])];
  return modelInfoOf({ min: [0, 0, 0], max: [64, 40, 64] }, inst, { parts });
};
/** 상자가 떨어져 있고 연결(model.links)만 있는 부품 */
const linked = (): ModelInfo => { const m = grid(8, { footprint: 2 }); return modelInfoOf(m.bounds, m.instances.map((i) => ({ ...i })), { parts: m.parts!, links: [{ a: 's0', b: 's7', kind: 'other' }] }); };

const MODELS = {
  car: car(), cube: cube(), ginger: ginger(), gingerZero: ginger({ steps: 'zero' }), gingerNone: ginger({ steps: 'none' }), gingerNoBox: ginger({ boxes: false }),
  grid10: grid(10, { footprint: 2 }), grid100: grid(100, { footprint: 5 }), grid1000: grid(1000, { footprint: 12 }), big: big(), mirrored: mirrored(), linked: linked(),
  empty: modelInfoOf({ min: [0, 0, 0], max: [1, 1, 1] }, []),
};
type Case = [keyof typeof MODELS, number, Partial<SequenceInput>?]; // 모델 · 장면 길이(초) · 설정
const hero = heroEndView(null);
const CASES: Record<string, Case> = {
  car20: ['car', 20], car6: ['car', 6], cube25: ['cube', 25], cube14: ['cube', 14], cube6: ['cube', 6], cube3: ['cube', 3], cube40: ['cube', 40], cube120: ['cube', 120],
  cubeCompact: ['cube', 40, { compact: true }], cubeFullBuild: ['cube', 60, { fullBuild: true }], cubeClose: ['cube', 25, { closeCamera: true }],
  cubeSpot: ['cube', 25, { spotlight: 'normal' }], cubeSpotOff: ['cube', 25, { spotlight: 'strong', settings: { spotlight: 'off' } }], cubeSpotSetting: ['cube', 25, { settings: { spotlight: 'soft' } }],
  cubeNoSpin: ['cube', 25, { settings: { rotation: 0 } }], cubeSpin: ['cube', 25, { settings: { rotation: 40 } }],
  cube60fps: ['cube', 25, { fps: 60, frames: 25 * 60 }], cube24fps: ['cube', 25, { fps: 24, frames: 25 * 24 }],
  cubeEndView: ['cube', 25, { endView: { ...hero, yawDeg: hero.yawDeg + 137, elevationDeg: 12, fill: 0.6 } }], cubeSeed: ['cube', 25, { seed: 7, idPrefix: 'other' }],
  ginger45: ['ginger', 45], ginger20: ['ginger', 20], ginger90: ['ginger', 90], gingerFull: ['ginger', 120, { fullBuild: true }], gingerCompact: ['ginger', 60, { compact: true }],
  gingerZero45: ['gingerZero', 45], gingerNone45: ['gingerNone', 45], gingerNoBox45: ['gingerNoBox', 45],
  grid10: ['grid10', 20], grid100: ['grid100', 30], grid1000: ['grid1000', 60], big60: ['big', 60], mirrored20: ['mirrored', 20], linked20: ['linked', 20],
  empty20: ['empty', 20], tooShort: ['cube', 20, { frames: 5 }], shortAfterTurn: ['cube', 2],
};

const input = ([m, seconds, o]: Case): SequenceInput => ({ model: MODELS[m], fps: 30, frames: seconds * 30, seed: 42, idPrefix: 'g', endView: hero, sideBuild: false, ...o });
/** JSON이 지우는 차이(-0 · NaN · Infinity · 값이 undefined인 키)까지 남긴다. 숫자는 왕복이 되는 가장 짧은 표기라 비트 단위 비교와 같고, 키 순서도 본다 */
const exact = (v: unknown) => JSON.stringify(v, (_, x: unknown) => (x === undefined ? '<undefined>' : typeof x === 'number' && (!Number.isFinite(x) || Object.is(x, -0)) ? `<${Object.is(x, -0) ? '-0' : String(x)}>` : x));
const sha = (v: unknown) => createHash('sha256').update(exact(v)).digest('hex');

describe('guided: plan output is byte-identical (golden digests)', () => {
  const plans: Record<string, AssemblySequence> = Object.fromEntries(Object.entries(CASES).map(([k, c]) => [k, guidedPlan(input(c))]));
  const now: Record<string, string> = Object.fromEntries(Object.entries(plans).map(([k, p]) => [k, sha(p)]));
  now.naturalFrames = sha((Object.keys(MODELS) as (keyof typeof MODELS)[]).map((m) => { const { frames: _, ...rest } = input([m, 20]); return [m, guidedNaturalFrames(rest)]; }));
  now.registry = sha((['cube25', 'ginger45', 'cubeSpin'] as const).map((k) => buildSequence('guided', input(CASES[k]!))));
  if (process.env.WRITE_GOLDEN) writeFileSync(GOLDEN, `${JSON.stringify(now, null, 2)}\n`);
  const golden: Record<string, string> = existsSync(GOLDEN) ? JSON.parse(readFileSync(GOLDEN, 'utf8')) : {};
  it('has a golden for every case', () => { expect(Object.keys(golden).sort()).toEqual(Object.keys(now).sort()); });
  for (const k of Object.keys(now)) it(`${k} matches the golden`, () => { expect(now[k]).toBe(golden[k]); });

  // 골든이 실제로 여러 갈래를 지나는지 (모두 빈 계획이면 비교가 아무것도 지키지 못한다)
  it('the cases exercise the planner branches', () => {
    const all = Object.values(plans);
    expect(all.some((p) => p.guided?.compressed)).toBe(true); expect(all.some((p) => p.guided && !p.guided.compressed)).toBe(true);
    expect(all.some((p) => (p.guided?.pairs ?? 0) > 0)).toBe(true); expect(all.some((p) => (p.guided?.bursts ?? 0) > 0)).toBe(true);
    expect(all.some((p) => (p.compositions ?? 0) > 2)).toBe(true); expect(all.some((p) => p.tracks.some((t) => t.spotlight))).toBe(true);
    expect(all.filter((p) => !p.tracks.length).length).toBeGreaterThanOrEqual(2);
  });
});

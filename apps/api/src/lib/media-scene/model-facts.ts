// 모델 분석 사실 — 템플릿 개편(S1, 계약서 5장)이 쓰는, 모델 정보(ModelInfo)에서 값싸게 순수 함수로 얻는 것을 한 곳에. 새로 계산하는 것은 모델 한 번에 O(부품 수)라서
// 카드 · 편집기가 마음 놓고 부를 수 있고(모델 정보마다 한 번 캐시), 비싼 것(공간 기반 디테일 후보 · 촬영 각도 탐색 · 부품 부피)은 만들지 않았다 — 계약서 5장의 "S2 이후" 표.
//
// 이미 있던 것(director.ts modelFacts — 여기서 다시 계산하지 않고 그대로 쓴다): 모델 상자 · 부품 수 · 실제 조립 단계 유무와 목록 · 서브모델 / 단계 묶음의 클로즈업 후보(점수) ·
// 조립 기본 단위 · 방향 · 투어 배치(autoTourLayout) · 스타일 제안(suggestStyle).
// 이번에 더한 것: 크기 · 가로세로 비율 · 크기 등급 · 주요 색 · 서브모델 수 · 클로즈업 후보 접근 함수.
import { STYLE_CONFIG } from '../media-direction-config';
import { TEMPLATE_V3_CONFIG } from '../media-template-v3-config';
import { modelFacts, pickSpots, type DetailGroup } from './director';
import type { ModelInfo } from './evaluate';

export type SizeClass = 'small' | 'medium' | 'large';
export type ModelColorShare = { code: number; name: string | null; rgb: string | null; /** 부품 수 비율 0..1 */ share: number };
export type ModelProfile = {
  partCount: number;
  /** 상자 크기(mm): x 폭 · y 높이 · z 깊이, 그리고 대각선 */
  size: { x: number; y: number; z: number; diag: number };
  /** 발자국(가로 · 세로 중 짧은 쪽 ÷ 긴 쪽, 0..1 — 1이면 정사각형) · 높이 대비 발자국(autoTourLayout이 보는 값: 짧은 쪽 ÷ 높이) · 가로 ÷ 높이 */
  aspect: { footprint: number; footprintToHeight: number; widthToHeight: number };
  sizeClass: SizeClass;
  /** 주요 색 (많은 순, 최대 TEMPLATE_V3_CONFIG.colors.max — 비율 minShare 이상만). 색 표가 없으면 name · rgb는 null */
  colors: ModelColorShare[];
  /** 서브모델이 둘 이상이면 true (서브모델 단위 분해 · Submodel Variant가 의미 있다) */
  hasSubmodels: boolean; submodelCount: number;
  /** 실제 조립 단계가 둘 이상 (지어낸 순서가 아니다) · 단계 수 */
  hasSteps: boolean; stepCount: number;
  /** 클로즈업 후보가 있는지: 서브모델 · 조립 단계로 묶은 것이 몇 개 (0이면 공간 기반 후보가 필요 — S2 이후) · 어디서 묶었는지 */
  closeupCount: number; closeupSource: 'submodel' | 'step' | 'none';
};

export const sizeClassOf = (partCount: number, diagMm: number): SizeClass => {
  const P = STYLE_CONFIG.suggest; const D = TEMPLATE_V3_CONFIG.size.diagMm;
  if (partCount >= P.largeParts || diagMm >= D.large) return 'large';
  if (partCount >= P.smallParts || diagMm >= D.medium) return 'medium';
  return 'small';
};

/** 부품 색 비율: 인스턴스의 색 코드를 세어 많은 순 (색 코드 오름차순으로 같은 수를 가른다 — 결정적) */
export function colorShares(model: Pick<ModelInfo, 'instances' | 'colors'>): ModelColorShare[] {
  const C = TEMPLATE_V3_CONFIG.colors; const n = new Map<number, number>(); let total = 0;
  for (const i of model.instances) if (typeof i.color === 'number') { n.set(i.color, (n.get(i.color) ?? 0) + 1); total++; }
  if (!total) return [];
  const table = new Map((model.colors ?? []).map((c) => [c.code, c]));
  return [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([code, k]) => ({ code, k, share: k / total }))
    .filter((x) => x.share >= C.minShare).slice(0, C.max)
    .map(({ code, share }) => ({ code, name: table.get(code)?.name ?? null, rgb: table.get(code)?.rgb ?? null, share }));
}

const profiles = new WeakMap<ModelInfo, ModelProfile>();
/** 모델의 분석 사실 (모델 정보마다 한 번). 모델이 없으면 null — 템플릿 카드 · Mood 추천 · Cinematic 거리 · Exploded Variant 잠금이 읽는다 */
export function modelProfile(model: ModelInfo | null | undefined, o: { partCount?: number | null } = {}): ModelProfile | null {
  if (!model) return null;
  let p = profiles.get(model);
  if (!p) {
    const b = model.bounds; const s = [0, 1, 2].map((a) => Math.max(0, b.max[a]! - b.min[a]!)) as [number, number, number];
    const [x, y, z] = s; const diag = Math.hypot(x, y, z);
    const f = modelFacts(model)!;
    const parts = model.instances.length;
    const submodelIds = new Set(model.instances.map((i) => i.submodel).filter((v): v is number => typeof v === 'number'));
    const submodelCount = submodelIds.size; // 부품이 실제로 속한 서브모델만 (표에만 있는 이름은 세지 않는다)
    const wide = Math.max(x, z); const narrow = Math.min(x, z);
    p = {
      partCount: parts, size: { x, y, z, diag },
      aspect: { footprint: wide > 0 ? narrow / wide : 1, footprintToHeight: narrow / Math.max(1e-6, y), widthToHeight: wide / Math.max(1e-6, y) },
      sizeClass: sizeClassOf(parts, diag), colors: colorShares(model),
      hasSubmodels: submodelCount >= 2, submodelCount, hasSteps: f.hasSteps, stepCount: f.steps.length,
      closeupCount: f.groups.length, closeupSource: f.source,
    };
    profiles.set(model, p);
  }
  // 작품 정보의 부품 수가 있으면(모델 정보의 인스턴스 수와 다를 수 있다) 크기 등급에 그것을 쓴다
  return o.partCount != null && o.partCount !== p.partCount ? { ...p, partCount: o.partCount, sizeClass: sizeClassOf(o.partCount, p.size.diag) } : p;
}

/**
 * 클로즈업 후보 접근 함수: 점수 높은 순으로, 서로 충분히 떨어진 것만 n개까지 (기본 TEMPLATE_V3_CONFIG.closeups.max). 서브모델 · 조립 단계로 묶은 것뿐이다 — 둘 다 없으면 빈 목록
 * (공간 기반 후보는 S2 이후). Detail Edit · Cinematic Macro · Exploded가 읽는다. 투어의 "내가 고른 칸"은 director.tourSpots가 그대로 맡는다
 */
export function closeupCandidates(model: ModelInfo | null | undefined, n: number = TEMPLATE_V3_CONFIG.closeups.max): DetailGroup[] {
  return pickSpots(modelFacts(model), n);
}

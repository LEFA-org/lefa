// 글자와 작품 정보 (ML-019 · ML-020 · ML-023): 데이터가 없으면 숨긴다 — 값을 지어내지 않는다. SNS 화면이 가리는 자리(안전영역) 검사
import { MEDIA_CONFIG } from '../media-config';
import type { Bounds, Box, DimensionUnit, MediaAspect, ProjectSnapshot, TextBinding, WorkInfo } from './schema';

/** 바인딩마다 실제로 쓰는 값. 없으면 그 글자는 숨는다 */
export type BindingValue =
  | { binding: 'custom'; text: string }
  | { binding: 'title'; text: string }
  | { binding: 'creator'; text: string }
  | { binding: 'part-count'; count: number }
  | { binding: 'dimensions'; length: number; width: number; height: number; unit: DimensionUnit }
  | { binding: 'build-progress'; fraction: number }
  /** 작품 페이지 주소 (https:// 없이). 영상은 링크를 걸 수 없어 글자로 보인다 — "View on Lefa" 다음 줄에 */
  | { binding: 'work-link'; address: string };
/** 화면 언어로 바꾸는 함수 (웹은 t()로 감싼다). 내보내기와 미리보기가 같은 것을 넘겨야 같은 글자가 나온다 */
export type TextFormatter = (v: BindingValue) => string;

/** 지금 장면에서만 아는 값 — 조립 진행률은 조립 애니메이션이 있는 장면에서만 */
export type LiveValues = { assembled: number | null };

export function bindingValue(text: { binding: TextBinding; content: string }, work: WorkInfo, live: LiveValues = { assembled: null }): BindingValue | null {
  const s = (v: string | null | undefined) => (v && v.trim() ? v.trim() : null);
  switch (text.binding) {
    case 'custom': { const t = s(text.content); return t ? { binding: 'custom', text: t } : null; }
    case 'title': { const t = s(work.title); return t ? { binding: 'title', text: t } : null; }
    case 'creator': { const t = s(work.creator); return t ? { binding: 'creator', text: t } : null; }
    case 'part-count': return work.partCount && work.partCount > 0 ? { binding: 'part-count', count: work.partCount } : null;
    case 'dimensions': {
      const d = work.dimensions;
      return d && d.length > 0 && d.width > 0 && d.height > 0 ? { binding: 'dimensions', length: d.length, width: d.width, height: d.height, unit: d.unit } : null;
    }
    case 'build-progress': return live.assembled === null ? null : { binding: 'build-progress', fraction: Math.max(0, Math.min(1, live.assembled)) };
    case 'work-link': { const a = s(work.link); return a ? { binding: 'work-link', address: a } : null; }
  }
}

const num = (n: number) => (Number.isInteger(n) ? n.toLocaleString('en-US') : n.toLocaleString('en-US', { maximumFractionDigits: 1 }));
/** 기본(영어) 문구 — 단위를 늘 붙인다 */
export const defaultFormat: TextFormatter = (v) => {
  switch (v.binding) {
    case 'custom': case 'title': return v.text;
    case 'creator': return `by ${v.text}`;
    case 'part-count': return `${num(v.count)} ${v.count === 1 ? 'part' : 'parts'}`;
    case 'dimensions': return `${num(v.length)} × ${num(v.width)} × ${num(v.height)} ${v.unit}`;
    case 'build-progress': return `${Math.floor(v.fraction * 100)}% built`;
    case 'work-link': return `View on Lefa\n${v.address}`;
  }
};

export function resolveText(text: { binding: TextBinding; content: string }, work: WorkInfo, live?: LiveValues, format: TextFormatter = defaultFormat): string | null {
  const v = bindingValue(text, work, live);
  return v ? format(v) : null;
}

// ── 크기 (ML-019): 직접 넣은 값이 먼저, 없으면 모델 상자(mm, +y 위)에서 잰다 — 미리보기와 내보내기가 같은 evaluate()에서 같은 값을 쓴다.
// 단위만 정하고 값은 모델에서 잴 때는 work.dimensions를 0 × 0 × 0 + 단위로 둔다 (스키마 그대로)
export type Dimensions = NonNullable<WorkInfo['dimensions']>;
/** 단위를 정하지 않았을 때. TBD — 사람이 정하지 않은 기본값 */
export const DEFAULT_SIZE_UNIT: DimensionUnit = 'cm';
/** 단위 하나가 몇 mm (스터드 간격 8 mm) */
export const MM_PER_UNIT: Record<DimensionUnit, number> = { studs: 8, mm: 1, cm: 10, in: 25.4 };
const SIZE_DECIMALS: Record<DimensionUnit, number> = { studs: 0, mm: 0, cm: 1, in: 1 };
/** 단위에 맞춰 반올림 (0이 되지 않게 가장 작은 눈금 이상) */
export function roundSize(v: number, unit: DimensionUnit): number {
  const k = 10 ** SIZE_DECIMALS[unit];
  return Math.max(1 / k, Math.round(v * k) / k);
}
/** 직접 넣은 값이 다 있으면 true (0이 하나라도 있으면 "모델에서 잰다") */
export const hasManualSize = (d: WorkInfo['dimensions']): boolean => !!d && d.length > 0 && d.width > 0 && d.height > 0;
export const sizeUnitOf = (work: WorkInfo): DimensionUnit => work.dimensions?.unit ?? DEFAULT_SIZE_UNIT;

/** 모델 상자 → 길이(긴 가로) × 폭(짧은 가로) × 높이(y). 상자가 비어 있으면 null */
export function modelSize(bounds: Bounds, unit: DimensionUnit): Dimensions | null {
  const [dx, dy, dz] = [0, 1, 2].map((i) => bounds.max[i]! - bounds.min[i]!) as [number, number, number];
  if (!(dx > 0 && dy > 0 && dz > 0) || ![dx, dy, dz].every(Number.isFinite)) return null;
  const c = (mm: number) => roundSize(mm / MM_PER_UNIT[unit], unit);
  return { length: c(Math.max(dx, dz)), width: c(Math.min(dx, dz)), height: c(dy), unit };
}
/** 같은 크기를 다른 단위로 (직접 넣은 값의 단위를 바꿀 때) */
export function convertSize(d: Dimensions, unit: DimensionUnit): Dimensions {
  if (d.unit === unit) return d;
  const c = (v: number) => roundSize((v * MM_PER_UNIT[d.unit]) / MM_PER_UNIT[unit], unit);
  return { length: c(d.length), width: c(d.width), height: c(d.height), unit };
}
/** 글자에 쓰는 작품 정보: 직접 넣은 크기가 없으면 모델 상자에서 잰 크기 (모델도 없으면 그대로 — 숨는다) */
export function sizedWork(work: WorkInfo, bounds: Bounds | null): WorkInfo {
  if (hasManualSize(work.dimensions) || !bounds) return work;
  const d = modelSize(bounds, sizeUnitOf(work));
  return d ? { ...work, dimensions: d } : work;
}
/** 프로젝트의 모델 상자: 장면 순서로 처음 쓰는 모델, 없으면 자산 목록의 첫 모델 (모델 정보를 받은 것만) */
export function projectModelBounds(s: Pick<ProjectSnapshot, 'scenes' | 'assets'>, models?: Record<string, { bounds: Bounds }>): Bounds | null {
  if (!models) return null;
  const used = [...s.scenes].sort((a, b) => a.order - b.order).filter((sc) => sc.kind === 'model').map((sc) => sc.assetRefs[0]);
  for (const id of [...used, ...s.assets.filter((a) => a.kind === 'model').map((a) => a.id)]) if (id && models[id]) return models[id]!.bounds;
  return null;
}

/** 작품 정보 중 지금 보여 줄 수 있는 것 (Inspector가 빈 칸을 "직접 입력"으로 보여 줄 때) */
export function availableBindings(work: WorkInfo): Record<Exclude<TextBinding, 'custom' | 'build-progress'>, boolean> {
  const has = (b: TextBinding) => bindingValue({ binding: b, content: '' }, work) !== null;
  return { title: has('title'), creator: has('creator'), 'part-count': has('part-count'), dimensions: has('dimensions'), 'work-link': has('work-link') };
}

/**
 * SNS 화면이 가리는 자리 (출력 px — media-config 이미지 크기 기준). TBD: 플랫폼 UI 실측 전 임시값.
 * 9:16은 Reels · Shorts · TikTok의 위 계정줄, 아래 캡션, 오른쪽 버튼 줄. 16:9는 재생 막대. 나머지는 기본 여백(safeArea)
 */
const m = MEDIA_CONFIG.safeArea;
export const SAFE_ZONE_PX: Record<MediaAspect, { top: number; bottom: number; left: number; right: number }> = {
  '9:16': { top: 220, bottom: 400, left: m, right: 160 },
  '4:5': { top: m, bottom: m, left: m, right: m },
  '1:1': { top: m, bottom: m, left: m, right: m },
  '16:9': { top: m, bottom: 140, left: m, right: m },
};

/** 안전영역 상자 (0..1) */
export function safeZoneRect(aspect: MediaAspect): Box {
  const [w, h] = MEDIA_CONFIG.image.size[aspect]; const z = SAFE_ZONE_PX[aspect];
  return { x: z.left / w, y: z.top / h, w: 1 - (z.left + z.right) / w, h: 1 - (z.top + z.bottom) / h };
}

export type SafeEdge = 'top' | 'bottom' | 'left' | 'right';
/** 상자가 안전영역을 넘는 쪽 (빈 목록이면 안전) */
export function safeZoneEdges(aspect: MediaAspect, box: Box): SafeEdge[] {
  const z = safeZoneRect(aspect); const e = 1e-9; const out: SafeEdge[] = [];
  if (box.y < z.y - e) out.push('top');
  if (box.y + box.h > z.y + z.h + e) out.push('bottom');
  if (box.x < z.x - e) out.push('left');
  if (box.x + box.w > z.x + z.w + e) out.push('right');
  return out;
}
export const textOutsideSafeZone = (aspect: MediaAspect, box: Box) => safeZoneEdges(aspect, box).length > 0;

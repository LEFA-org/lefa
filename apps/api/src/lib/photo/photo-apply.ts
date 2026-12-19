// Photo Mode 작품에 사용 (S4) · 촬영한 사진 (S5) 의 순수 규칙 (PRD v1 PM-10 · PM-11 · IA v1 6절): 적용 전에 무엇이 바뀌는지 미리 계산한다 · 카드에서 잘리는 정도 · 여러 장 선택 순서 · 설정 복원.
// 서버(lib/photo-results applyPhotoResults)가 정본이다 — 여기는 같은 규칙으로 "미리보기"만 만든다 (서버 응답과 어긋나면 서버가 이긴다). 순수 — DB · node 모듈 · three 없음.
import { PHOTO_CONFIG, type PhotoQuality } from './photo-look-config';
import type { PhotoSettings } from './photo-session';
import { PHOTO_UI_CONFIG } from './photo-ui-config';
import type { ShotSnapshot } from './shot-snapshot';

// ── S4 · 적용 계획
export type ApplyAs = 'cover' | 'gallery';
/** 작품의 지금 대표 · 갤러리 (로더 work) — 갤러리는 순서대로 사진 id */
export type ApplyWork = { coverId: string | null; galleryIds: readonly string[]; max: number };
/** 적용할 결과 (선택한 순서대로) — mediaId가 없으면(파일이 사라졌다) 쓸 수 없다 */
export type ApplyItem = { resultId: string; mediaId: string | null };
export type ApplyKind =
  | 'first_cover'    // 대표가 없다 → 갤러리에 한 번 붙이고 대표로
  | 'replace_cover'  // 대표가 있다 → 새 사진을 맨 뒤에 붙이고 대표 참조만 바꾼다 (기존 대표는 제자리)
  | 'promote'        // 이미 갤러리에 있는 사진을 대표로 (자리는 그대로)
  | 'same_cover'     // 이미 대표다 — 바꿀 게 없다
  | 'add'            // 맨 뒤에 N장
  | 'exists'         // 모두 이미 갤러리에 있다 — 바꿀 게 없다 ('갤러리에서 보기')
  | 'missing';       // 사진 파일이 사라진 결과가 있다
export type ApplyPlan = {
  as: ApplyAs; kind: ApplyKind;
  /** 이번에 갤러리 끝에 새로 붙는 결과 (선택 순서) · 이미 갤러리에 있어 건너뛰는 결과 */
  fresh: string[]; skipped: string[];
  /** 새로 붙는 사진의 갤러리 자리 (1부터) — fresh와 같은 순서 */
  positions: number[];
  /** 적용 뒤 대표가 될 결과 (바뀌지 않으면 null) */
  newCover: string | null;
  /** 갤러리에 추가했을 뿐인데 대표가 없어서 첫 사진이 대표가 된다 (appendToGallery 규칙) — 적용 전에 알린다 */
  autoCover: boolean;
  /** 갤러리에 자리가 모자란다: 새로 붙일 수 = fresh.length, 남은 자리 = room */
  full: { room: number; max: number } | null;
  /** 누를 단추를 누를 수 있나 (자리 부족 · 사진 없음 · 바꿀 게 없음이면 false) */
  canApply: boolean;
};

/** 적용하면 어떻게 되는지 (순수). 서버 applyPhotoResults와 같은 규칙: 이미 든 사진은 건너뛰고 · 새 사진은 맨 뒤에 · 대표는 참조만 */
export function planApply(as: ApplyAs, items: readonly ApplyItem[], work: ApplyWork): ApplyPlan {
  const have = new Set(work.galleryIds);
  const room = Math.max(0, work.max - work.galleryIds.length);
  const base = { as, fresh: [] as string[], skipped: [] as string[], positions: [] as number[], newCover: null as string | null, autoCover: false, full: null as ApplyPlan['full'], canApply: false };
  if (!items.length || items.some((i) => !i.mediaId)) return { ...base, kind: 'missing' };
  const fresh = items.filter((i) => !have.has(i.mediaId!));
  const skipped = items.filter((i) => have.has(i.mediaId!)).map((i) => i.resultId);
  const positions = fresh.map((_, n) => work.galleryIds.length + n + 1);
  const common = { ...base, fresh: fresh.map((i) => i.resultId), skipped, positions };
  const full = fresh.length > room ? { room, max: work.max } : null;
  if (as === 'cover') {
    const it = items[0]!;
    if (work.coverId === it.mediaId) return { ...common, kind: 'same_cover' };
    const kind: ApplyKind = !work.coverId ? 'first_cover' : have.has(it.mediaId!) ? 'promote' : 'replace_cover';
    return { ...common, kind, newCover: it.resultId, full, canApply: !full };
  }
  if (!fresh.length) return { ...common, kind: 'exists' };
  return { ...common, kind: 'add', autoCover: !work.coverId, newCover: !work.coverId ? items[0]!.resultId : null, full, canApply: !full };
}

/** 미리보기에서 쓰는 갤러리 순서: 지금 순서 뒤에 새로 붙을 것 (새 것은 resultId로 식별) */
export type OrderEntry = { kind: 'now'; mediaId: string } | { kind: 'new'; resultId: string };
export const galleryAfter = (work: ApplyWork, plan: ApplyPlan): OrderEntry[] => [
  ...work.galleryIds.map((mediaId): OrderEntry => ({ kind: 'now', mediaId })),
  ...plan.fresh.map((resultId): OrderEntry => ({ kind: 'new', resultId })),
];

// ── 카드에서 잘리는 정도
export type CardCrop = { /** 어느 쪽이 잘리나 */ axis: 'none' | 'sides' | 'top-bottom'; /** 사진이 잘려 나가는 넓이 (%, 반올림) */ lostPct: number; /** 크게 잘린다 (안내를 켠다) */ big: boolean };
/** 사진 비율(가로 / 세로)이 작품 카드(object-fit cover)에서 얼마나 잘리나. 미리보기 CSS와 같은 비율을 쓴다 */
export function cardCrop(ratio: number, card = PHOTO_UI_CONFIG.apply.card, bigPct = PHOTO_UI_CONFIG.apply.bigCropPct): CardCrop {
  if (!(ratio > 0) || !Number.isFinite(ratio)) return { axis: 'none', lostPct: 0, big: false };
  const c = card.width / card.height;
  const lost = ratio >= c ? 1 - c / ratio : 1 - ratio / c;
  const lostPct = Math.round(lost * 100);
  return { axis: lostPct === 0 ? 'none' : ratio > c ? 'sides' : 'top-bottom', lostPct, big: lostPct >= bigPct };
}

// ── S5 · 여러 장 선택 (선택 순서 = 갤러리에 붙는 순서)
/** 선택을 켜고 끈다 — 새로 고른 것은 맨 뒤. max를 넘으면 더하지 않는다 */
export function toggleSelect(order: readonly string[], id: string, max: number): string[] {
  if (order.includes(id)) return order.filter((x) => x !== id);
  return order.length >= max ? [...order] : [...order, id];
}
/** 선택 순서에서 한 칸 위(-1) · 아래(+1). 끝이면 그대로 */
export function moveSelected(order: readonly string[], id: string, dir: -1 | 1): string[] {
  const i = order.indexOf(id); const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return [...order];
  const next = [...order]; [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}
/** 지금 있는 결과만 남긴다 (지웠거나 목록에서 사라진 선택을 버린다) */
export const keepSelected = (order: readonly string[], ids: ReadonlySet<string>): string[] => order.filter((x) => ids.has(x));

// ── S5 · 카드 · 옆 패널이 읽는 상태
export type UsedIn = { cover: boolean; gallery: boolean; publishedCover: boolean; publishedGallery: boolean; edited: boolean; /** Media Lab 이미지 프로젝트가 쓴다 (D30) */ imageProject: boolean };
export const isUsed = (u: UsedIn): boolean => u.cover || u.gallery || u.publishedCover || u.publishedGallery || u.edited || u.imageProject;
/** 사용 위치 한 줄의 재료 — 문장은 화면이 만든다 (ko · ja) */
export type UseLine = { cover: boolean; galleryPos: number | null; onlyPublished: boolean; edited: boolean; imageProject: boolean };
export function useLine(u: UsedIn, mediaId: string | null, galleryIds: readonly string[]): UseLine {
  const i = mediaId ? galleryIds.indexOf(mediaId) : -1;
  return { cover: u.cover, galleryPos: i >= 0 ? i + 1 : null, onlyPublished: !u.cover && !u.gallery && (u.publishedCover || u.publishedGallery), edited: u.edited, imageProject: u.imageProject };
}
/** 모델 버전 표시: 이전 버전이면 old */
export type VersionNote = { kind: 'current'; n: number } | { kind: 'old'; n: number; current: number | null } | { kind: 'unknown' };
export function versionNote(rev: { number: number; current: boolean } | null, currentNumber: number | null): VersionNote {
  if (!rev) return { kind: 'unknown' };
  return rev.current ? { kind: 'current', n: rev.number } : { kind: 'old', n: rev.number, current: currentNumber };
}

// ── 촬영 설정으로 열기: 저장한 촬영 설정(ShotSnapshot) → 촬영 화면 설정. 쓸 수 없게 된 값(꺼진 품질)은 기본으로
export function settingsFromSnapshot(s: ShotSnapshot): PhotoSettings {
  const quality: PhotoQuality = PHOTO_CONFIG.qualities[s.quality]?.enabled ? s.quality : 'default';
  return { look: { ...s.look }, material: s.material, lens: s.lens ?? 'standard', aspect: s.frame.aspect, quality, guides: false };
}

// ── 카드의 비율 칩: 고정 비율이면 그 이름(16:9), '현재 화면'으로 찍은 것은 크기에 가장 가까운 고정 비율(1.5% 안)이거나 가로 : 세로 비율 한 자리
export function ratioLabel(aspect: string, width: number, height: number): string {
  if (aspect !== 'current') return aspect;
  if (!(width > 0 && height > 0)) return '—';
  const r = width / height;
  for (const a of ['1:1', '4:5', '16:9', '9:16'] as const) { const q = PHOTO_CONFIG.ratios[a]; if (Math.abs(r - q) / q <= 0.015) return a; }
  return `${(Math.round(r * 10) / 10).toFixed(1)}:1`;
}

// 사진 여러 장을 차례로 (Build Timelapse · Before & After — 실물 창작자 P1): 시간 → 사진 고르기 · Day n 글자 · 사진 수 한도 · 순서 바꾸기. 순수 — evaluate · 편집기 · 테스트가 같이 쓴다.
// 미리보기와 내보내기는 같은 evaluate()를 거치니 여기 규칙 하나가 둘 다를 정한다
import { PHYSICAL_CONFIG } from '../media-physical-p1-config';
import { MEDIA_CONFIG } from '../media-config';
import { safeZoneRect } from './text';
import type { AssetRef, Box, MediaAspect, MediaSequence, ProjectSnapshot, Scene, TextStyle } from './schema';

/** 장면 안 로컬 프레임 → 몇 번째 사진 (0부터). 사진 하나당 fps/hz 프레임, 마지막 사진은 장면 끝까지 (장면이 최소 길이라 더 길면 늘어난다) */
export function sequenceIndex(seq: Pick<MediaSequence, 'hz'>, count: number, localFrame: number, fps: number): number {
  if (count <= 1) return 0;
  const f = Math.max(0, Math.floor(localFrame));
  return Math.min(count - 1, Math.floor((f * seq.hz) / fps));
}

/**
 * 사진 고르기 격자에서 한 장을 누른 결과 (PhotoChooser · Steps의 사진 고르기가 같이 쓴다): 이미 고른 것은 빼고, 아니면 한도(max)에 닿기 전까지 더한다 (닿았으면 그대로 — 나머지는 잠긴다).
 * 결과는 늘 목록(order) 순서 — 고른 순서가 아니다 (영상 · 단계의 순서는 목록의 날짜순에서 시작해 편집기에서 바꾼다). 목록에 없는 id는 무시
 */
export function togglePhoto(order: readonly string[], selected: readonly string[], id: string, max: number): string[] {
  if (!order.includes(id)) return order.filter((x) => selected.includes(x));
  const on = new Set(selected);
  if (on.has(id)) on.delete(id); else if (on.size < max) on.add(id);
  return order.filter((x) => on.has(x));
}
/** 앞에서 max장 (사진이 한도 이하면 전부 — 시작할 때 미리 고르는 기본) */
export const firstPhotos = <T>(list: readonly T[], max: number): T[] => list.slice(0, Math.max(0, max));

/** 몇 번째 사진이 시작하는 로컬 프레임 (sequenceIndex의 역 — 경계 프레임 테스트 · 스토리보드가 쓴다) */
export const sequenceStartFrame = (seq: Pick<MediaSequence, 'hz'>, index: number, fps: number): number => Math.ceil((index * fps) / seq.hz - 1e-9);

/** 사진이 바뀐 뒤 디졸브가 도는 프레임 수 (사진 한 장이 이보다 짧으면 그 안에서) */
export function blendFrames(seq: Pick<MediaSequence, 'hz'>, fps: number): number {
  const each = Math.max(1, Math.round(fps / seq.hz));
  return Math.max(0, Math.min(each - 1, Math.round(PHYSICAL_CONFIG.dissolveS * fps)));
}

/**
 * 한 프레임에 그릴 사진: 지금 사진과, 디졸브 중이면 바로 앞 사진 + 진행 (0..1).
 * 첫 사진과 디졸브를 끈 장면은 앞 사진이 없다
 */
export function sequencePick(sc: Pick<Scene, 'assetRefs' | 'mediaSequence'>, localFrame: number, fps: number): { assetId: string | null; prev: string | null; progress: number } {
  const refs = sc.assetRefs; const seq = sc.mediaSequence;
  if (!seq || refs.length <= 1) return { assetId: refs[0] ?? null, prev: null, progress: 1 };
  const i = sequenceIndex(seq, refs.length, localFrame, fps);
  if (!seq.blend || i === 0) return { assetId: refs[i]!, prev: null, progress: 1 };
  const into = Math.max(0, Math.floor(localFrame)) - sequenceStartFrame(seq, i, fps); const n = blendFrames(seq, fps);
  return into < n ? { assetId: refs[i]!, prev: refs[i - 1]!, progress: into / n } : { assetId: refs[i]!, prev: null, progress: 1 };
}

// ── 날짜 · Day n ──
const DAY_MS = 86_400_000;
/** 'YYYY-MM-DD' 두 날짜 사이의 일수 (UTC 날짜끼리 — 시간대 · 서머타임에 흔들리지 않는다) */
export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`); const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / DAY_MS);
}
export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(`${v}T00:00:00Z`));

/** 사진 순서(목록)가 날짜순인가: 모두 날짜가 있고 앞에서 뒤로 줄지 않는다 (같은 날은 괜찮다) */
export function isDateOrdered(dates: (string | null | undefined)[]): boolean {
  let last: string | null = null;
  for (const d of dates) {
    if (!isDay(d)) return false;
    if (last !== null && d < last) return false;
    last = d;
  }
  return dates.length > 0;
}

/** 날짜가 하나라도 없는 사진이 있으면 Day 글자를 쓸 수 없다 (작품 사진으로 대신한 경우) */
export const hasAllDates = (dates: (string | null | undefined)[]): boolean => dates.length > 0 && dates.every(isDay);

/** Day n: 날짜 − 가장 이른 날짜 + 1 */
export const dayNumber = (date: string, first: string): number => Math.max(0, daysBetween(first, date)) + 1;

const assetById = (s: Pick<ProjectSnapshot, 'assets'>) => new Map(s.assets.map((a) => [a.id, a]));
/** Day 글자가 켜진 장면들의 사진 날짜 (순서대로 이어 붙인다) */
function labelledDates(s: Pick<ProjectSnapshot, 'assets' | 'scenes'>, label: 'day' = 'day'): { ids: string[]; dates: (string | null)[] } {
  const by = assetById(s); const seen = new Set<string>(); const ids: string[] = [];
  [...s.scenes].sort((a, b) => a.order - b.order).forEach((sc) => { if (sc.mediaSequence?.label === label) for (const id of sc.assetRefs) if (!seen.has(id)) { seen.add(id); ids.push(id); } });
  return { ids, dates: ids.map((id) => by.get(id)?.date ?? null) };
}

/**
 * 한 프레임에 보이는 사진의 Day n. 글자가 꺼져 있거나 날짜가 하나라도 없거나 사진 순서가 날짜순이 아니면 null (저절로 빠진다 — 거꾸로 세는 영상을 막는다).
 * 세는 기준 = Day 글자가 켜진 장면의 사진 중 가장 이른 날짜
 */
export function dayLabelOf(s: Pick<ProjectSnapshot, 'assets' | 'scenes'>, sc: Pick<Scene, 'mediaSequence'>, assetId: string | null): number | null {
  if (sc.mediaSequence?.label !== 'day' || !assetId) return null;
  const { dates } = labelledDates(s);
  if (!isDateOrdered(dates)) return null;
  const date = assetById(s).get(assetId)?.date; if (!isDay(date)) return null;
  return dayNumber(date, dates[0]!);
}

/** 이 프로젝트의 Day 글자를 켤 수 있는가 + 못 켜는 까닭 (화면의 안내 한 줄) */
export function dayLabelState(s: Pick<ProjectSnapshot, 'assets' | 'scenes'>, photoIds: string[]): { ok: true } | { ok: false; reason: 'no-dates' | 'not-ordered' } {
  const by = assetById(s); const dates = photoIds.map((id) => by.get(id)?.date ?? null);
  if (!hasAllDates(dates)) return { ok: false, reason: 'no-dates' };
  return isDateOrdered(dates) ? { ok: true } : { ok: false, reason: 'not-ordered' };
}

// ── 영상 위 글자 알약 (Day n · Before · After) ──
/** 알약의 상자: 왼쪽 위, 위쪽 안전영역 바로 아래 (아래쪽은 앱 단추와 겹쳐서 피했다). 폭은 안전영역 안 절반 */
export function pillBox(aspect: MediaAspect): Box {
  const P = PHYSICAL_CONFIG.pill; const z = safeZoneRect(aspect); const [w, h] = MEDIA_CONFIG.image.size[aspect];
  const u = Math.min(w, h) / 1080; const lh = (P.size * 1.3 * u) / h;
  const x = Math.max(P.leftFrac, z.x); const y = Math.max(P.topFrac, z.y);
  return { x, y, w: Math.max(0.1, Math.min(0.5, z.x + z.w - x)), h: lh };
}
export const PILL_STYLE: TextStyle = { size: PHYSICAL_CONFIG.pill.size, weight: 700, color: '#ffffff', align: 'left', background: { color: PHYSICAL_CONFIG.pill.bg, opacity: PHYSICAL_CONFIG.pill.bgOpacity, corners: 'pill' } };

// ── 사진 수 한도 · 모양 ──
export const SEQUENCE_MAX = PHYSICAL_CONFIG.maxPhotos;
/** 한 번에 고를 수 있는 사진: 앞에서부터 한도까지 고르고 나머지는 잠근다 */
export function capPhotos<T>(list: readonly T[], max: number = SEQUENCE_MAX): { picked: T[]; locked: T[] } {
  return { picked: list.slice(0, max), locked: list.slice(max) };
}

/** 사진 모양(가로 / 세로)이 중앙값에서 shapeDiff 넘게 다른 사진의 번호 (0부터). 모양을 모르는 사진은 건너뛴다 */
export function oddShapes(sizes: ({ width: number | null; height: number | null } | null | undefined)[], diff: number = PHYSICAL_CONFIG.shapeDiff): number[] {
  const ratios = sizes.map((z) => (z?.width && z?.height ? z.width / z.height : null));
  const known = ratios.filter((r): r is number => r !== null).sort((a, b) => a - b);
  if (known.length < 2) return [];
  const mid = known.length % 2 ? known[(known.length - 1) / 2]! : (known[known.length / 2 - 1]! + known[known.length / 2]!) / 2;
  return ratios.flatMap((r, i) => (r !== null && Math.abs(r - mid) / mid > diff ? [i] : []));
}

// ── 순서 바꾸기 ──
/** 목록에서 from의 것을 to 자리로 (장면 사이 순서 바꾸기와 같은 규칙) */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length || to < 0 || to >= list.length || from === to) return [...list];
  const out = [...list]; const [x] = out.splice(from, 1); out.splice(to, 0, x!); return out;
}

/** 자산 목록에서 이 id의 사진 날짜 (스냅샷 → 화면의 Day · 날짜 칩) */
export const assetDate = (s: Pick<ProjectSnapshot, 'assets'>, id: string): string | null => assetById(s).get(id)?.date ?? null;
export type { AssetRef };

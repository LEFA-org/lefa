// Studio IA v2 S6 · 작품에서 Media Lab으로 들어오는 주소 (DB 없이 — 웹도 이 파일을 읽는다)
//   /studio/media/new?source=work&work=W&intent=cover|gallery|promo&origin=showcase|publish|media[&media=M1,M2]
// 주소는 읽기만 한다: 작업은 "Create project" 단추가 만들고, 한도는 내보내기 작업만 쓴다. 모르는 값은 버리고, 돌아갈 주소는 서버가 만든다 (밖에서 받은 주소를 쓰지 않는다).
// 작품이 내 것인지 · 사진이 그 작품 갤러리에 있는지는 로더와 createProject가 DB로 다시 본다 (여기서는 모양만)
import { PHOTOS_MAX, type MediaProjectAspect, type MediaProjectKind } from './media-project-config';
import { startTemplateFor } from './media-scene/photo-templates';

/** 값은 packages/db 스키마의 MEDIA_ENTRY_INTENTS · MEDIA_ENTRY_ORIGINS와 같다 (웹 번들에 DB 패키지를 넣지 않으려고 여기 다시 적는다) */
export const ENTRY_INTENTS = ['cover', 'gallery', 'promo'] as const;
export const ENTRY_ORIGINS = ['showcase', 'publish', 'media'] as const;
export type EntryIntent = (typeof ENTRY_INTENTS)[number];
export type EntryOrigin = (typeof ENTRY_ORIGINS)[number];
/** media_projects.entry에 남기는 것 (들어온 길만 — 작품 · 버전 · 사진은 이미 work_id · model_revision_id · 자산에 있다) */
export type Entry = { intent: EntryIntent; origin: EntryOrigin };
export type EntryParams = Entry & { workId: string; mediaIds: string[] };

/**
 * 목적마다의 처음 값. TBD — 사람이 정하지 않은 임시값.
 * still: 정지 이미지(표지 · 갤러리 사진)를 만들 작업인지 — 사진이 있으면 사진 한 장을 보여 주는 템플릿으로 시작한다.
 * 정지 이미지는 1:1 (작품 카드는 4:3으로 잘라 보여서 4:5는 높이의 60%만 보인다), 홍보는 9:16
 */
export const ENTRY_PRESETS: Record<EntryIntent, { aspect: MediaProjectAspect; still: boolean; label: string }> = {
  cover: { aspect: '1:1', still: true, label: 'Cover image' },
  gallery: { aspect: '1:1', still: true, label: 'Gallery image' },
  promo: { aspect: '9:16', still: false, label: 'Promo video' },
};

/** 작품에서 들어온 목적 → 만들 종류: 정지 이미지(표지 · 갤러리)는 이미지, 홍보는 영상. 마법사가 Type 단계를 건너뛰는 근거 (이미지 모드) */
export const entryKind = (intent: EntryIntent): MediaProjectKind => (ENTRY_PRESETS[intent].still ? 'image' : 'video');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pick = <T extends string>(v: unknown, list: readonly T[]): T | null => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : null);

/** 사진 id 목록: uuid만, 겹친 것은 한 번, PHOTOS_MAX개까지 (넘는 것은 버린다). 쉼표로 이은 글 또는 배열 */
export function cleanMediaIds(v: unknown): string[] {
  const list = typeof v === 'string' ? v.split(',') : Array.isArray(v) ? v : [];
  const out: string[] = [];
  for (const x of list) {
    const id = typeof x === 'string' ? x.trim().toLowerCase() : '';
    if (UUID.test(id) && !out.includes(id)) out.push(id);
    if (out.length >= PHOTOS_MAX) break;
  }
  return out;
}

/**
 * 주소 → 진입 정보. source=work · uuid인 work · 아는 intent가 모두 있어야 진입이다 (아니면 null — 옛 주소는 지금처럼).
 * origin은 모르거나 없으면 showcase(작품 편집기의 사진 · 3D 탭이 주 진입점). flow 같은 다른 값은 보지 않는다
 */
export function parseEntry(sp: Record<string, string | undefined>): EntryParams | null {
  if (sp.source !== 'work') return null;
  const workId = typeof sp.work === 'string' && UUID.test(sp.work) ? sp.work.toLowerCase() : null;
  const intent = pick(sp.intent, ENTRY_INTENTS);
  if (!workId || !intent) return null;
  return { workId, intent, origin: pick(sp.origin, ENTRY_ORIGINS) ?? 'showcase', mediaIds: cleanMediaIds(sp.media) };
}

/** createMediaProject가 받은 entry: 둘 다 아는 값일 때만 (아니면 남기지 않는다) */
export function cleanEntry(v: unknown): Entry | null {
  if (!v || typeof v !== 'object') return null;
  const intent = pick((v as Record<string, unknown>).intent, ENTRY_INTENTS); const origin = pick((v as Record<string, unknown>).origin, ENTRY_ORIGINS);
  return intent && origin ? { intent, origin } : null;
}

/** 돌아갈 주소 (서버가 만든다): 공개 단계에서 왔으면 Publish 탭, 그 밖에는 사진 · 3D(Showcase) 탭 */
export const entryBack = (workId: string, origin: EntryOrigin) => `/studio/projects/${workId}?tab=${origin === 'publish' ? 'publish' : 'showcase'}`;

/**
 * 시작 템플릿 (null = 마법사의 기본 규칙 — 모델 쇼케이스 · 사진 · 동영상을 모두 다룬다). images = 고른 사진 중 사진(동영상 빼고) 수.
 * 고른 사진이 있을 때만 사진 템플릿: 정지 이미지(표지 · 갤러리)는 Detail Reveal(그 사진 한 장), 홍보 영상은 사진 수에 맞게(3장 이상 Build Timelapse · 2장 Before & After · 1장 Detail Reveal).
 * 고르지 않았으면 기본 규칙 — 정지 이미지면 서버가 표지 한 장만 담는다 (createProject), 동영상만 있어도 빈 장면이 되지 않는다
 */
export function entryTemplate(intent: EntryIntent, images: number): string | null {
  if (images < 1) return null;
  if (ENTRY_PRESETS[intent].still) return 'detail_reveal';
  return startTemplateFor(images)?.replace(/-/g, '_') ?? 'detail_reveal';
}

/** 고른 사진이 하나도 그 작품 갤러리에 없을 때 (createProject가 거절한다 — 다른 사진으로 바꿔 담지 않는다) */
export const ENTRY_PHOTOS_GONE = 'The photos you picked aren’t in this work anymore. Reload and pick again.';

// ── Studio IA v2 S7 · 왕복: 작품 → Media Lab → (적용) → 작품. 숫자는 TBD — 사람이 정하지 않은 임시값
export const RETURN_CONFIG = {
  /** 작품 화면이 돌아올 자리(탭 · 고른 자료 · 스크롤)를 기억하는 시간 (분) */
  restoreMinutes: 15,
  /** 사진·3D 탭의 "이 작품의 편집 작업" 줄 수 */
  jobRows: 3,
  /** 적용 화면의 지금 / 적용하면 그림 줄에 보이는 사진 수 */
  compareThumbs: 5,
};

/** 진입 주소 (작품 화면의 Edit in Media Lab · Make a promo). 값은 parseEntry가 다시 거른다 */
export function entryHref(e: EntryParams): string {
  const q = new URLSearchParams({ source: 'work', work: e.workId, intent: e.intent, origin: e.origin });
  if (e.mediaIds.length) q.set('media', e.mediaIds.join(','));
  return `/studio/media/new?${q}`;
}

/** 편집기 위 막대의 ← 작품: 들어온 길의 탭 + 어느 작업에서 왔는지 (작품 화면은 mp가 내 것이고 그 작품에 이어진 것일 때만 쓴다) */
export const workReturnHref = (workId: string, origin: EntryOrigin, mediaProjectId: string, item?: string | null) =>
  `${entryBack(workId, origin)}&from=media&mp=${mediaProjectId}${item ? `&item=${item}` : ''}`;

/** 작품 화면이 sessionStorage에 남기는 돌아올 자리 */
export const returnKey = (workId: string) => `lefa:work-return:${workId}`;
export type WorkReturn = { tab: string; sel: string | null; y: number; at: number };
/** 남긴 값 → 돌아올 자리. 모양이 틀렸거나 restoreMinutes가 지났으면 null (미래 시각도 버린다) */
export function readReturn(raw: string | null | undefined, now: number): WorkReturn | null {
  if (!raw) return null;
  let v: unknown; try { v = JSON.parse(raw); } catch { return null; }
  if (!v || typeof v !== 'object') return null;
  const { tab, sel, y, at } = v as Record<string, unknown>;
  if (typeof tab !== 'string' || !/^[a-z]{1,20}$/.test(tab) || typeof at !== 'number' || !Number.isFinite(at)) return null;
  if (at > now || now - at > RETURN_CONFIG.restoreMinutes * 60_000) return null;
  return { tab, sel: typeof sel === 'string' && sel.length <= 40 ? sel : null, y: typeof y === 'number' && Number.isFinite(y) && y > 0 ? Math.round(y) : 0, at };
}

/**
 * 적용하면 갤러리가 어떻게 되는지 (적용 화면의 Now / After — 서버 applyOutputToWork와 같은 규칙):
 * 표지로 사용 = 결과가 갤러리 맨 앞 + 표지 (옛 표지는 갤러리에 남는다). 갤러리에 추가 = 맨 뒤 (이미 있으면 그대로), 표지가 없던 작품이면 표지
 */
export function afterApply(ids: string[], coverId: string | null, resultId: string, as: 'cover' | 'gallery'): { ids: string[]; coverId: string } {
  if (as === 'cover') return { ids: [resultId, ...ids.filter((x) => x !== resultId)], coverId: resultId };
  return { ids: ids.includes(resultId) ? ids : [...ids, resultId], coverId: coverId ?? resultId };
}

/** 그림 줄에 보일 것: 앞에서 n개. 보이지 않는 곳에 결과가 있으면 마지막 칸을 결과로 바꾸고 그 앞이 생략됐다고 알린다 */
export function compareStrip(ids: string[], n: number, focus?: string): { ids: string[]; gap: boolean } {
  if (ids.length <= n) return { ids, gap: false };
  const head = ids.slice(0, n);
  if (!focus || head.includes(focus) || !ids.includes(focus)) return { ids: head, gap: false };
  return { ids: [...ids.slice(0, n - 1), focus], gap: true };
}

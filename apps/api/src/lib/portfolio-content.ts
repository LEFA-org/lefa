// 전시관(포트폴리오) 내용의 순수한 규칙 — 서버와 화면(편집 미리보기)이 같이 쓴다. DB를 읽지 않는다
import type { PortfolioContent } from '@lefa/db';
import { CREATOR_SPACE_LIMITS } from './creator-space-config';

export type SectionId = PortfolioContent['sections'][number]['id'];
/** 처음 순서 (packages/db의 PORTFOLIO_SECTION_IDS와 같다 — 화면 묶음에 DB 코드를 싣지 않으려고 여기에 적는다) */
export const SECTION_ORDER: SectionId[] = ['start', 'intro', 'featured', 'series', 'exhibitions', 'works'];
const LIMITS = CREATOR_SPACE_LIMITS.portfolio;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type GalleryWork = { id: string; title: string; description: string; category: string; year: number | null; parts: number | null; coverUrl: string | null };
export type GalleryScene = { id: string; title: string; description: string; imageUrl: string | null };
export type GallerySeries = { id: string; title: string; intro: string; coverUrl: string | null; works: number; thumbs: string[] };
export type ExhibitionStatus = 'upcoming' | 'ongoing' | 'ended';
export type GalleryExhibition = { id: string; title: string; startsOn: string | null; venue: string; role: string; works: number; status: ExhibitionStatus | null; page: boolean };
/** 남에게 보여도 되는 것만 담는다 (공개 작품 · 공개 시리즈 · 공개 전시) */
/** latestId = 가장 최근에 공개한 작품 (works의 순서는 작가가 정한 것일 수 있다) */
export type GalleryBase = { works: GalleryWork[]; latestId: string | null; scenes: Record<string, GalleryScene[]>; series: GallerySeries[]; exhibitions: GalleryExhibition[] };
export type GalleryView = GalleryBase & {
  tagline: string; philosophy: string; interests: string[]; sections: SectionId[];
  hero: { work: GalleryWork; scene: GalleryScene | null } | null; featured: GalleryWork[];
};

const text = (v: unknown) => (typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim() : '');

/** 늘 같은 칸 순서 · 모든 섹션 하나씩 (jsonb는 키 순서를 바꾸므로 비교 전에도 이것을 거친다) */
export function normalizeContent(raw: unknown): PortfolioContent {
  const r = (raw ?? {}) as Partial<Record<keyof PortfolioContent, unknown>>;
  const seen = new Set<SectionId>(); const sections: PortfolioContent['sections'] = [];
  for (const s of Array.isArray(r.sections) ? (r.sections as { id?: unknown; hidden?: unknown }[]) : []) {
    const id = s?.id as SectionId;
    if (SECTION_ORDER.includes(id) && !seen.has(id)) { seen.add(id); sections.push({ id, hidden: s.hidden === true }); }
  }
  for (const id of SECTION_ORDER) if (!seen.has(id)) sections.push({ id, hidden: false });
  const sp = r.startPoint as { projectId?: unknown; viewpointId?: unknown } | null | undefined;
  const startPoint = sp && typeof sp.projectId === 'string' && UUID.test(sp.projectId)
    ? { projectId: sp.projectId, ...(typeof sp.viewpointId === 'string' && sp.viewpointId ? { viewpointId: sp.viewpointId.slice(0, 80) } : {}) } : null;
  return {
    tagline: text(r.tagline), philosophy: text(r.philosophy),
    interests: [...new Set((Array.isArray(r.interests) ? r.interests : []).map(text).filter(Boolean))],
    startPoint,
    featuredIds: [...new Set((Array.isArray(r.featuredIds) ? r.featuredIds : []).filter((x): x is string => typeof x === 'string' && UUID.test(x)))],
    sections,
  };
}

/** 길이 · 개수 한도. 넘으면 저장하지 않고 이유를 돌려준다 */
export function contentLimitError(c: PortfolioContent): string | null {
  if (c.tagline.length > LIMITS.tagline) return 'The one-line introduction is too long.';
  if (c.philosophy.length > LIMITS.philosophy) return 'The creative philosophy is too long.';
  if (c.interests.length > LIMITS.interests || c.interests.some((i) => i.length > LIMITS.interestLength)) return 'Too many interests, or one of them is too long.';
  if (c.featuredIds.length > LIMITS.featured) return 'Too many featured works.';
  return null;
}

export const sameContent = (a: unknown, b: unknown) => JSON.stringify(normalizeContent(a)) === JSON.stringify(normalizeContent(b));

/** 고른 것 중 지금 공개된 것만 남겨 화면이 그릴 모양으로. 대표작을 정하지 않았거나 공개가 아니게 되면 가장 최근 공개작 */
export function resolveGallery(base: GalleryBase, raw: PortfolioContent): GalleryView {
  const c = normalizeContent(raw);
  const byId = new Map(base.works.map((w) => [w.id, w]));
  const picked = c.startPoint ? byId.get(c.startPoint.projectId) : undefined;
  const work = picked ?? (base.latestId ? byId.get(base.latestId) : undefined);
  const scene = picked && c.startPoint?.viewpointId ? base.scenes[picked.id]?.find((s) => s.id === c.startPoint!.viewpointId) ?? null : null;
  return {
    ...base, tagline: c.tagline, philosophy: c.philosophy, interests: c.interests,
    sections: c.sections.filter((s) => !s.hidden).map((s) => s.id),
    hero: work ? { work, scene } : null,
    featured: c.featuredIds.map((id) => byId.get(id)).filter((w): w is GalleryWork => !!w),
  };
}

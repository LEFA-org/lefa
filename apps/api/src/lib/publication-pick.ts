// B05의 항목 ↔ 서버에 보내는 selection. 화면 · 미리보기 · "수정본 있음" 판단이 같은 규칙을 쓰므로 서버 전용 import가 없다.
// '작품'에는 대표 이미지가 늘 들어가고, '사진 · 영상'을 켜면 게시한 사진 전부(상한)와 첫 영상이 들어간다
export type Picks = { author: boolean; media: boolean; story: boolean; viewer: boolean };
export type Pickable = { photos: { id: string }[]; videos: { id: string }[]; coverId: string | null; photosMax: number };
export const NO_PICKS: Picks = { author: false, media: false, story: false, viewer: false };

/** 대표 이미지가 맨 앞에 오는 게시 사진 순서 */
export const coverFirst = <T extends { id: string }>(photos: T[], coverId: string | null): T[] => [...photos].sort((x, y) => Number(y.id === coverId) - Number(x.id === coverId));

export function selectionFor(p: Picks, a: Pickable) {
  const ids = coverFirst(a.photos, a.coverId).map((m) => m.id);
  return { authorName: p.author, photos: ids.slice(0, p.media ? a.photosMax : 1), video: p.media ? a.videos[0]?.id ?? null : null, story: p.story, viewer: p.viewer };
}

export function picksOf(selection: unknown): Picks {
  const s = (selection ?? {}) as { authorName?: boolean; photos?: unknown[]; video?: unknown; story?: boolean; viewer?: boolean };
  return { author: !!s.authorName, media: (s.photos?.length ?? 0) > 1 || !!s.video, story: !!s.story, viewer: !!s.viewer };
}

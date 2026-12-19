// Photo Mode를 Media Lab 이미지 만들기에서도 쓴다 (D30): 입구는 둘, 촬영 화면은 하나.
// 이 파일은 순수 규칙만 — 출발지(origin) 해석 · 화면비 제한 · 주소. 화면은 components/photo/*, 서버 계약은 actions/photo-results.
// 숫자(화면비 목록 · 기본값)는 이미지 모드(media-project-config IMAGE_ASPECT)와 같은 값이다.
import type { PhotoAspect } from '@api/lib/photo';

/** 촬영 화면의 출발지: 작품 편집(기존) · Media Lab 새 이미지 · 이미지 편집기에서 다시 촬영 */
export type PhotoOrigin = 'work' | 'medialab';

/** Media Lab 출발 촬영의 화면비: 이미지 모드의 네 가지 (편집기가 자르지 않고 이어받는다) */
export const PHOTO_ML_ASPECTS: readonly PhotoAspect[] = ['16:9', '1:1', '4:5', '9:16'];
export const PHOTO_ML_DEFAULT_ASPECT: PhotoAspect = '4:5';

export const isMlAspect = (a: PhotoAspect): boolean => PHOTO_ML_ASPECTS.includes(a);
/** 이어받은 설정(초안)의 화면비가 네 가지 밖이면(현재 화면) 기본값으로 */
export const mlAspectOf = (a: PhotoAspect): PhotoAspect => (isMlAspect(a) ? a : PHOTO_ML_DEFAULT_ASPECT);

/** 출발지별 초안 열쇠: Media Lab 출발은 화면비가 달라서 작품 편집의 초안을 덮지 않는다 */
export const draftOwner = (workId: string, origin: PhotoOrigin): string => (origin === 'medialab' ? `${workId}~ml` : workId);

export type PhotoEntry = { origin: PhotoOrigin; /** 이미지 편집기에서 다시 촬영하러 온 프로젝트 */ editProject: string | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 주소(?origin=media[&edit=<이미지 프로젝트>])에서 출발지. Media Lab이 꺼져 있으면 origin을 무시한다 (옛 화면 그대로) */
export function parseEntry(sp: { get(k: string): string | null }, mediaOn: boolean): PhotoEntry {
  if (!mediaOn || sp.get('origin') !== 'media') return { origin: 'work', editProject: null };
  const e = sp.get('edit');
  return { origin: 'medialab', editProject: e && UUID.test(e) ? e.toLowerCase() : null };
}

/** 촬영 화면 주소 (작품 편집 경로 위의 같은 상태) */
export const shootUrl = (workId: string, editProject?: string | null): string =>
  `/studio/projects/${workId}?tab=showcase&mode=photo&origin=media${editProject ? `&edit=${editProject}` : ''}`;
/** New media › Image의 "어떻게 만들까요?" 단계 (고른 작품이 그대로 남는다) */
export const howUrl = (workId: string, sampleId?: string | null): string =>
  sampleId ? `/studio/media/new?kind=image&source=sample&sample=${sampleId}&how=1` : `/studio/media/new?kind=image&source=work&work=${workId}&how=1`;
/** 샘플 모델을 찍으려고 가져온 숨은 작품(tags의 `sample-copy:<샘플 작품 id>` — api visibility SAMPLE_COPY_TAG)이면 그 샘플 id */
export const sampleOfTags = (tags: readonly string[]): string | null => { const t = tags.find((x) => x.startsWith('sample-copy:')); return t ? t.slice('sample-copy:'.length) : null; };
export const editorUrl = (projectId: string): string => `/studio/media/projects/${projectId}/edit`;

/** 이미지 편집기 카드가 읽는 요약 · 대체 이유: 서버(로더 photoSource)와 같은 타입 */
export type { PhotoSourceReason, PhotoSourceSummary as PhotoSourceView } from '@api/actions/photo-results';

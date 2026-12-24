// Media Lab 결과로 글쓰기의 순수 규칙 (DB · node 모듈 없음 — 웹도 같은 파일을 읽는다): 글 종류 · 새 글 화면 주소 · 거절 문구.
// 서버(lib/media-outputs startPostFromOutput)가 이것으로 주소 · 문구를 만들고, 새 글 화면의 로더가 같은 종류 목록으로 ?kind=를 거른다
export const POST_KINDS = ['progress', 'showcase', 'general'] as const;
export type PostKind = (typeof POST_KINDS)[number];
export const isPostKind = (v: unknown): v is PostKind => POST_KINDS.includes(v as PostKind);

/** 새 글 화면 주소: 종류 · 미리 붙일 media · (작품에 이어진 프로젝트면) 작품. 값은 모두 서버가 만든 uuid · 고정된 종류라 따로 인코딩하지 않는다 */
export const newPostHref = (kind: PostKind, mediaId: string, workId: string | null) => `/studio/posts/new?kind=${kind}&media=${mediaId}${workId ? `&project=${workId}` : ''}`;

/** 결과를 글에 붙일 수 없는 이유 → 영어 문장(번역 키). 영상 · 이미지는 크기 한도가 다르다 (영상 100 MB · 이미지 20 MB — lib/media의 한도와 같다) */
export type PostRefusal = 'NOT_FOUND' | 'EXPIRED' | 'TOO_LARGE' | 'SAMPLE' | 'UNKNOWN_SOURCE';
export const postRefusalText = (code: PostRefusal, video = false): string => ({
  NOT_FOUND: 'We couldn’t find that image or video.',
  EXPIRED: 'The copy in your account has expired. Save it again to use it.',
  TOO_LARGE: video ? 'This video is larger than 100 MB.' : 'This image is larger than 20 MB.',
  SAMPLE: 'This was made from a sample model, so it can’t be used in a post.',
  UNKNOWN_SOURCE: 'We can’t tell what this was made from, so it can’t be used in a post.',
})[code];

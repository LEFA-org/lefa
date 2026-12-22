// 작품 편집기 사진 탭의 "기록·게시물에 붙은 사진" 모음. TBD — 사람이 정하지 않은 임시값. 이 모음은 새 데이터를 저장하지 않는다 (post_media를 읽기만 한다).
export const POST_PHOTOS = {
  /** 한 번에 보여주는 사진 수 (넘으면 "그 밖에 n장"으로 알린다). TBD */
  max: 60,
} as const;

export const CATEGORY_LABEL: Record<string, string> = {
  architecture: '건축', mech: '메카', vehicle: '차량', nature: '자연', interior: '인테리어', character: '캐릭터', other: '기타',
};
export const CATEGORIES = Object.keys(CATEGORY_LABEL);

export const RIGHTS_TYPE_LABEL: Record<string, string> = {
  original: '내가 직접 만든 오리지널',
  co_creation: '공동 창작',
  third_party_ip: '타사/타인 IP 기반 (예: 영화·게임·브랜드)',
  licensed: '권리자로부터 허락(라이선스)을 받음',
};

/** Separate permission scopes — each use is granted independently (공통 권리 원칙). */
export const SCOPE_LABEL: Record<string, string> = {
  photo_display: '사진 게시',
  model_publish: '모델 공개',
  instructions_distribution: '설명서 배포',
  paid_sale: '유료 판매',
  physical_kit: '실물 키트',
};
export const SCOPES = Object.keys(SCOPE_LABEL);

export const REASON_LABEL: Record<string, string> = {
  copyright: '저작권 침해',
  trademark: '상표권 침해',
  privacy: '개인정보 노출',
  inappropriate: '부적절한 콘텐츠',
  spam: '스팸/광고',
  safety: '안전 위험',
  other: '기타',
};

export const OBJECT_TYPE_LABEL: Record<string, string> = {
  creation: '작품', release: '릴리즈', asset: '파일', profile: '프로필', comment: '댓글', build_log: '제작일지', editorial: '매거진 글',
  build_issue: '조립 문제 신고', build_review: '완성 후기', other: '기타',
};

export const BUILD_STATUS_LABEL: Record<string, string> = { wip: '제작 중', completed: '완성', archived: '보관됨' };

export const SORT_LABEL: Record<string, string> = { recent: '최신', featured: '추천', following: '팔로잉' };

export const NOTIFICATION_PREF_LABEL: Record<string, string> = {
  follow_uploads: '팔로우한 창작자의 새 작품',
  comments: '내 작품의 댓글·내 댓글의 답글',
  follows: '새 팔로워',
  builds: '조립 문제 신고·답변, 조립 중인 작품의 새 버전, 완성 후기',
};

export const LEGAL_DOCS: { slug: string; title: string; summary: string }[] = [
  { slug: 'ugc', title: '이용자 콘텐츠(UGC) 정책', summary: '게시할 수 있는 콘텐츠와 금지 사항' },
  { slug: 'reporting', title: '신고 정책', summary: '신고 접수부터 처리까지의 절차' },
  { slug: 'copyright', title: '저작권·권리 정책', summary: '오리지널/타 IP 작품과 허락 범위' },
  { slug: 'takedown', title: '권리 침해 신고 및 게시 중단 절차', summary: '임시 조치·소명·복원/삭제' },
  { slug: 'privacy', title: '개인정보 처리 방침', summary: '수집 항목, 보존, 위치정보 제거' },
  { slug: 'escalation', title: '운영 에스컬레이션', summary: '신고 유형별 담당과 처리 단계' },
];

export const fmtDate = (s: string | null | undefined) =>
  s ? new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium' }).format(new Date(s)) : '-';

export const fmtDateTime = (s: string | null | undefined) =>
  s ? new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(s)) : '-';

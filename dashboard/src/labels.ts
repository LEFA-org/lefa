export const REASON: Record<string, string> = {
  copyright: '저작권', trademark: '상표', privacy: '개인정보', inappropriate: '부적절한 콘텐츠',
  spam: '스팸', safety: '안전', other: '기타',
};
export const OBJECT_TYPE: Record<string, string> = {
  creation: '작품', release: '릴리즈', asset: '파일', profile: '프로필', comment: '댓글', build_log: '제작일지',
  editorial: '매거진 글', other: '기타',
};

/**
 * What each case status does to the reported object (mirrors applyCaseEffect in backend/src/routes/admin.ts).
 * Missing entries mean "recorded only, no automatic content change".
 */
export const CASE_EFFECT: Record<string, Partial<Record<string, string>>> = {
  creation: {
    temporary_action: '작품이 임시 제한되어 검색·피드·직접 URL·사진에서 즉시 숨겨집니다.',
    resolved_removed: '작품이 삭제 상태가 되며 창작자도 다시 공개할 수 없습니다.',
    resolved_restored: '임시 제한된 작품이 다시 공개됩니다.',
  },
  release: {
    temporary_action: '배포 중인 릴리즈가 일시 중지되어 설명서·부품표 다운로드가 멈춥니다.',
    resolved_removed: '릴리즈가 삭제 상태가 됩니다. 이전 버전 파일은 유지됩니다.',
    resolved_restored: '일시 중지된 릴리즈가 다시 게시됩니다.',
  },
  comment: {
    temporary_action: '댓글이 보류되어 본문이 공개 목록에서 가려집니다.',
    resolved_removed: '댓글이 운영 삭제됩니다 (되돌릴 수 없음).',
    resolved_restored: '보류된 댓글이 다시 보입니다.',
  },
  build_log: {
    resolved_removed: '제작일지 항목이 삭제됩니다. 처리 이력은 감사 로그에 남습니다.',
  },
  asset: {
    temporary_action: '파일이 비공개로 전환됩니다.',
    resolved_removed: '파일이 비공개·거절 처리되어 더 이상 제공되지 않습니다.',
  },
};

export const RELEASE_STATUSES = ['in_review', 'published', 'paused', 'draft', 'removed'];
export const RELEASE_STATUS_LABEL: Record<string, string> = {
  draft: '초안', in_review: '검토 중', published: '배포 중', paused: '일시 중지', removed: '삭제됨',
};

/** Each readiness check keeps its own vocabulary (PRD S2 §6) — never collapse into one badge. */
export const READINESS_LABEL: Record<string, string> = {
  file_integrity: '파일 무결성', bom_accuracy: '부품표 정확도', instructions_consistency: '설명서 단계 일치',
  physical_build: '실물 조립', rights_scope: '권리 범위', purchase_availability: '구매 가능성',
};
export const READINESS_STATE: Record<string, [string, 'success' | 'danger' | 'warning' | 'neutral' | 'info']> = {
  pass: ['통과', 'success'], fail: ['실패', 'danger'], unknown: ['미확인', 'neutral'],
  evidenced: ['증빙 있음', 'success'], unverified: ['미검증', 'neutral'],
  approved: ['승인', 'success'], review: ['검토 중', 'info'], blocked: ['차단', 'danger'],
  checked: ['확인됨', 'success'], stale: ['오래됨', 'warning'],
};
export const READINESS_OPTIONS: Record<string, string[]> = {
  instructions_consistency: ['pass', 'fail', 'unknown'],
  physical_build: ['evidenced', 'unverified'],
};
export const READINESS_SOURCE: Record<string, string> = { system: '시스템', creator: '창작자 자기신고', staff: '운영 검토' };

export const EDITORIAL_STATE: Record<string, string> = { draft: '초안', published: '게시됨', archived: '보관됨' };
export const RIGHTS_TYPE: Record<string, string> = {
  original: '오리지널', co_creation: '공동 창작', third_party_ip: '타 IP 사용', licensed: '라이선스 보유',
};
export const SCOPES: Array<[string, string]> = [
  ['photo_display', '사진 게시'],
  ['model_publish', '모델 공개'],
  ['instructions_distribution', '설명서 배포'],
  ['paid_sale', '유료 판매'],
  ['physical_kit', '실물 키트'],
];
export const ESCALATION: Record<string, string> = { ops_lead: '운영 리드', legal: '법무', product: '제품' };

export const CASE_STATUSES = ['open', 'in_review', 'temporary_action', 'awaiting_response', 'resolved_restored', 'resolved_removed', 'dismissed'];
export const CASE_STATUS_LABEL: Record<string, string> = {
  open: '접수됨', in_review: '검토 중', temporary_action: '임시 조치', awaiting_response: '소명 대기',
  resolved_restored: '처리 완료 (복원)', resolved_removed: '처리 완료 (삭제)', dismissed: '처리 완료 (조치 없음)',
};
/** Mirrors moderation_cases_guard in backend/migrations/0002_state_rules.sql. */
export const CASE_NEXT: Record<string, string[]> = {
  open: ['in_review', 'dismissed'],
  in_review: ['temporary_action', 'dismissed', 'resolved_removed', 'resolved_restored'],
  temporary_action: ['awaiting_response', 'resolved_restored', 'resolved_removed'],
  awaiting_response: ['resolved_restored', 'resolved_removed'],
};
export const CASE_CLOSING = new Set(['resolved_restored', 'resolved_removed', 'dismissed']);
export const CASE_DESTRUCTIVE = new Set(['temporary_action', 'resolved_removed']);

export const RIGHTS_STATUSES = ['submitted', 'needs_info', 'approved', 'rejected', 'revoked', 'draft'];
export const RIGHTS_STATUS_LABEL: Record<string, string> = {
  draft: '초안', submitted: '검토 요청', needs_info: '보완 요청', approved: '승인', rejected: '반려', revoked: '철회',
};

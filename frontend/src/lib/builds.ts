// S4 Build Experience wording.
import type { IssueCategory, IssueStatus, SessionStatus } from './types';

export const SESSION_STATUS_LABEL: Record<SessionStatus, string> = { not_started: '시작 전', in_progress: '조립 중', paused: '쉬는 중', completed: '완성' };
export const ISSUE_CATEGORY_LABEL: Record<IssueCategory, string> = {
  missing_part: '부품이 모자라요', instruction_error: '설명서가 틀려요', unstable_build: '조립이 불안정해요', hard_to_read: '알아보기 어려워요', other: '기타',
};
export const ISSUE_STATUS_LABEL: Record<IssueStatus, string> = { open: '접수됨', acknowledged: '확인 중', resolved: '해결됨', wont_fix: '수정 안 함' };
export const ISSUE_STATUS_TONE: Record<IssueStatus, 'info' | 'warning' | 'success' | 'neutral'> = { open: 'info', acknowledged: 'warning', resolved: 'success', wont_fix: 'neutral' };

/** Timeline wording for issue events (state = new status, or an action keyword). */
export function eventLabel(state: string): string {
  if (state in ISSUE_STATUS_LABEL) return `상태: ${ISSUE_STATUS_LABEL[state as IssueStatus]}`;
  return ({
    comment: '댓글', response: '창작자 답변', escalated: '운영팀에 전달', hidden: '운영팀이 숨김', unhidden: '운영팀이 다시 보이게 함',
    staff_note: '운영팀 메모', 'visibility:public': '신고자가 공개를 허용', 'visibility:private': '신고자가 비공개로 바꿈',
  } as Record<string, string>)[state] ?? state;
}

export const RATING_LABEL = {
  accuracy: ['', '많이 틀려요', '조금 틀려요', '보통', '정확한 편', '아주 정확해요'],
  difficulty: ['', '아주 쉬워요', '쉬워요', '보통', '어려워요', '아주 어려워요'],
};

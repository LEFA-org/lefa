// 설명서 오류 신고 · 완성 기록의 이름과 한도 (10-07 · 08). 웹도 쓴다 — 서버 전용 import 금지

/** 설명서 오류의 종류 (신고 대화상자) */
export const INSTRUCTION_REPORT_KINDS = [
  ['wrong_part', 'A wrong part'],
  ['missing_step', 'A missing step'],
  ['wrong_color', 'A wrong colour'],
  ['unclear', 'Unclear'],
  ['other', 'Something else'],
] as const;
export type InstructionReportKind = (typeof INSTRUCTION_REPORT_KINDS)[number][0];
export const reportKindLabel = (k: string) => INSTRUCTION_REPORT_KINDS.find(([x]) => x === k)?.[1] ?? k;

/** 처리 상태: 열림 → 확인함 → 고쳤음 · 고치지 않음. 만든 사람이 바꾼다 */
export const INSTRUCTION_REPORT_STATUSES = ['open', 'acknowledged', 'fixed', 'declined'] as const;
export type InstructionReportStatus = (typeof INSTRUCTION_REPORT_STATUSES)[number];
export const REPORT_STATUS_LABEL: Record<InstructionReportStatus, string> = { open: 'Open', acknowledged: 'Acknowledged', fixed: 'Fixed', declined: 'Declined' };
/** 지금 상태에서 갈 수 있는 곳 (닫힌 것은 다시 열 수 있다) */
export const REPORT_NEXT: Record<InstructionReportStatus, InstructionReportStatus[]> = { open: ['acknowledged', 'fixed', 'declined'], acknowledged: ['fixed', 'declined'], fixed: ['open'], declined: ['open'] };

export const MAX_REPORT_TEXT = 1000;
export const MAX_REPORT_NOTE = 500;
export const MAX_PAGE_NUMBER = 9999;

/** 완성 기록 */
export const MAX_BUILD_REVIEW = 1000;
export const MAX_BUILD_PHOTOS = 6;

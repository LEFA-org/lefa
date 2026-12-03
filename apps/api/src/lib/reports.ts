// 신고 사유 (Settings › Blocked & reports, 신고 대화상자). 웹도 쓴다 — 서버 전용 import 금지
export const REPORT_REASONS = [
  ['spam', 'Spam or advertising'],
  ['harassment', 'Harassment or hate'],
  ['copyright', 'Copyright or stolen work'],
  ['inappropriate', 'Inappropriate content'],
  ['other', 'Something else'],
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number][0];
export type ReportKind = 'post' | 'project' | 'comment' | 'user' | 'build' | 'link'; // guide: 완성 기록 · link: 작품의 외부 링크 (S1)
export const reasonLabel = (r: string) => REPORT_REASONS.find(([k]) => k === r)?.[1] ?? r;

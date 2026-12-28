// 피드백 시스템의 값과 순수 함수 — 웹 · API · 시험이 같이 쓴다 (서버 전용 import 금지).
// 아래 한도 숫자는 사람이 정하지 않은 임시값(TBD)이다 — 정해지면 여기만 고친다.
const MB = 1024 * 1024;

export const FEEDBACK_LIMITS = {
  perDay: 20, // TBD 한 사람이 하루에 새로 보내는 수
  commentsPerHour: 60, // TBD
  titleMax: 120, // TBD
  descriptionMin: 10, // TBD
  descriptionMax: 4000, // TBD
  commentMax: 4000, // TBD
  linksMax: 5, // TBD
  linkMax: 500,
  filesPerSend: 5, // TBD
  filesPerFeedback: 20, // TBD
  sendMaxBytes: 100 * MB, // TBD 한 번에 보내는 첨부의 합. 서버가 모두 메모리에 올려 검사한다 (Workers 128MB)
  imageMaxBytes: 20 * MB, // TBD (lib/media MAX_IMAGE_BYTES와 같다)
  videoMaxBytes: 100 * MB, // TBD (lib/media MAX_VIDEO_BYTES와 같다)
  logLines: 20,
  logLineMax: 500,
} as const;

export const FEEDBACK_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime,.mov,.m4v';

/** 유형: [값, 이름(영어가 번역 키), 상세 내용 안내] */
export const FEEDBACK_TYPES = [
  ['bug', 'Bug report', 'What were you doing when the problem happened?'],
  ['usability', 'Usability', 'Which step felt awkward?'],
  ['feature', 'Feature request', 'Which feature would you like to see?'],
  ['media', 'Media request', 'What image or video do you want to make?'],
  ['quality', 'Output quality', 'What fell short in the result?'],
  ['other', 'Other feedback', 'Tell us anything.'],
] as const;
export type FeedbackType = (typeof FEEDBACK_TYPES)[number][0];

export const FEEDBACK_CATEGORIES = [
  ['media_lab', 'Media Lab'], ['studio', 'Studio'], ['import', 'Import'], ['viewer', 'Works and 3D viewer'],
  ['parts', 'Parts'], ['explore', 'Explore and profiles'], ['account', 'Account and settings'], ['other', 'Something else'],
] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number][0];

export type FeedbackTone = 'info' | 'warning' | 'brand' | 'success' | 'neutral';
export const FEEDBACK_STATUSES = [
  ['received', 'Submitted', 'info'], ['reviewing', 'In review', 'warning'], ['in_progress', 'Being improved', 'brand'],
  ['done', 'Shipped', 'success'], ['deferred', 'Planned for later', 'neutral'], ['declined', 'Not planned', 'neutral'],
] as const satisfies readonly (readonly [string, string, FeedbackTone])[];
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number][0];
/** "미처리" = 아직 손대지 않은 것 */
export const FEEDBACK_OPEN: readonly FeedbackStatus[] = ['received', 'reviewing'];

export const FEEDBACK_PRIORITIES = [['low', 'Low'], ['normal', 'Normal'], ['high', 'High'], ['urgent', 'Urgent']] as const;
export type FeedbackPriority = (typeof FEEDBACK_PRIORITIES)[number][0];

/** 댓글 종류: 보통 · 재테스트 결과(잘 됨 · 아직 문제) */
export const FEEDBACK_COMMENT_KINDS = ['comment', 'retest_ok', 'retest_fail'] as const;
export type FeedbackCommentKind = (typeof FEEDBACK_COMMENT_KINDS)[number];

export const typeLabel = (v: string) => FEEDBACK_TYPES.find(([k]) => k === v)?.[1] ?? v;
export const categoryLabel = (v: string) => FEEDBACK_CATEGORIES.find(([k]) => k === v)?.[1] ?? v;
export const statusOf = (v: string) => FEEDBACK_STATUSES.find(([k]) => k === v) ?? FEEDBACK_STATUSES[0];
export const priorityLabel = (v: string) => FEEDBACK_PRIORITIES.find(([k]) => k === v)?.[1] ?? v;

/** 지금 화면 → 관련 기능 (사용자가 바꿀 수 있다) */
export function categoryForPath(path: string): FeedbackCategory {
  if (/^\/(studio|tools)\/media(\/|$)/.test(path)) return 'media_lab';
  if (/^\/studio\/import(\/|$)/.test(path)) return 'import';
  if (/^\/studio(\/|$)/.test(path)) return 'studio';
  if (/^\/(parts|get-parts|library\/wanted)(\/|$)/.test(path)) return 'parts';
  if (/^\/(projects|posts|r|connect)(\/|$)/.test(path)) return 'viewer';
  if (/^\/(explore|search|creators|u|library|collections)(\/|$)/.test(path) || path.startsWith('/@') || path === '/') return 'explore';
  if (/^\/(settings|notifications|welcome|login|signup|orders|checkout)(\/|$)/.test(path)) return 'account';
  return 'other';
}

/** 주소에서 비밀이 될 수 있는 조각(재설정 · 확인 · 초대 토큰)과 검색어를 뺀다 */
export function safePage(path: string): string {
  const p = path.split(/[?#]/)[0]!.slice(0, 300);
  if (!p.startsWith('/')) return '/';
  return p.replace(/^\/(reset|verify-email|i|r)\/.+$/, '/$1/[removed]');
}

/** 오류 기록에서 메일 · 토큰 · 비밀번호 · 주소의 검색어를 지운다. 브라우저가 지우고 서버가 한 번 더 지운다 */
export function redactLog(line: string): string {
  return line
    .slice(0, FEEDBACK_LIMITS.logLineMax * 4) // 긴 줄에 정규식이 오래 걸리지 않게 먼저 자른다
    .replace(/\b(data|blob):[^\s"')]+/g, '$1:[removed]')
    .replace(/(https?:\/\/[^\s"'?#)]+|(?<=^|[\s"'(=])\/[\w\-./]+)[?#][^\s"')]*/g, '$1')
    .replace(/\/(reset|verify-email|i)\/[^\s"'/)]+/g, '/$1/[removed]')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
    .replace(/\b(bearer|basic)\s+[\w.~+/=-]+/gi, '$1 [removed]')
    .replace(/([\w-]*(?:password|passwd|token|secret|authorization|cookie|session|api[_-]?key)[\w-]*)(["']?\s*[:=]\s*["']?)[^\s"',;&}]+/gi, '$1$2[removed]')
    .replace(/\b(?:\d[ -]?){13,19}\b/g, '[number]')
    .replace(/\b(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{32,}\b/g, '[removed]')
    .slice(0, FEEDBACK_LIMITS.logLineMax);
}

export function browserOf(ua: string): { browser: string; os: string } {
  const m = /(Edg|OPR|SamsungBrowser|CriOS|Chrome|FxiOS|Firefox)\/([\d.]+)/.exec(ua) ?? (/Safari\//.test(ua) ? /(Version)\/([\d.]+)/.exec(ua) : null);
  const names: Record<string, string> = { Edg: 'Edge', OPR: 'Opera', SamsungBrowser: 'Samsung Internet', CriOS: 'Chrome', FxiOS: 'Firefox', Version: 'Safari' };
  const os = /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Unknown';
  return { browser: m ? `${names[m[1]!] ?? m[1]} ${m[2]!.split('.')[0]}` : 'Unknown', os };
}

/** 참고 링크: http(s)만 */
export function cleanLink(raw: string): string | null {
  const s = raw.trim();
  if (!s || s.length > FEEDBACK_LIMITS.linkMax) return null;
  try { const u = new URL(s); return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') && !u.username && !u.password ? u.toString() : null; } catch { return null; }
}

export type FeedbackContext = {
  page?: string; version?: string;
  diagnostics?: { userAgent: string; browser: string; os: string; viewport?: string; language?: string; errorCode?: string; logs: string[] };
  project?: { projectId?: string; mediaProjectId?: string; title?: string; settings?: Record<string, string | number | null> };
};

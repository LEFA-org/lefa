// 피드백 시스템의 값과 순수 함수 — 웹 · API · 시험이 같이 쓴다 (서버 전용 import 금지).
// 아래 한도 숫자는 사람이 정하지 않은 임시값(TBD)이다 — 정해지면 여기만 고친다.
const MB = 1024 * 1024;

export const FEEDBACK_LIMITS = {
  perDay: 20, // TBD 한 사람이 하루에 새로 보내는 수
  anonPerIpPerDay: 5, // TBD 로그인하지 않고 한 IP(IPv6는 /64)에서 하루에 새로 보내는 수
  anonAllPerDay: 200, // TBD 로그인하지 않은 사람 전체가 하루에 새로 보내는 수 (IP를 바꿔 가며 보내는 것을 막는 뚜껑)
  commentsPerHour: 60, // TBD
  titleMax: 120, // TBD
  derivedTitleMax: 60, // TBD 제목을 안 적었을 때 내용 첫 줄에서 가져오는 길이
  descriptionMax: 4000, // TBD
  commentMax: 4000, // TBD
  detailMax: 2000, // TBD 기대한 결과 · 실제 결과 · 재현 경로 한 칸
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
  ['bug', 'Bug', 'What were you doing when the problem happened?'],
  ['usability', 'Inconvenience', 'Which step felt awkward?'],
  ['feature', 'Feature request', 'Which feature would you like to see?'],
  ['media', 'A shot I want', 'What image or video do you want to make?'],
  ['quality', 'Output quality', 'What fell short in the result?'],
  ['expression', 'Work presentation', 'What should your work show differently?'],
  ['security', 'Privacy or security concern', 'What looked exposed or unsafe?'],
  ['other', 'Something else', 'Tell us anything.'],
] as const;
export type FeedbackType = (typeof FEEDBACK_TYPES)[number][0];
/** 작성 창에서 고르는 종류. 나머지(feature · quality)는 이미 받은 것을 읽고 거를 때만 쓴다 */
export const FEEDBACK_PICKS: readonly FeedbackType[] = ['bug', 'usability', 'media', 'expression', 'security', 'other'];

/** 함께 보내는 진단 정보의 항목. 끈 것은 브라우저가 보내지 않고, 서버도 include에 없는 것은 저장하지 않는다 */
export const FEEDBACK_INCLUDES = ['page', 'stage', 'browser', 'errors', 'project'] as const;
export type FeedbackInclude = (typeof FEEDBACK_INCLUDES)[number];

/** 화면 주소에 든 작품 · 프로젝트 id를 가린다 */
export const maskIds = (path: string) => path.replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, '[id]');

/** 진단 정보에 보여 주는 화면 이름 (영어가 번역 키) */
export function screenName(path: string): string {
  if (/^\/studio\/projects\/[^/]+/.test(path)) return 'Work editor';
  if (/^\/projects\/[^/]+/.test(path)) return 'Work screen';
  return categoryLabel(categoryForPath(path));
}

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

/** 제목을 안 적었으면 내용의 첫 줄에서 만든다 */
export function titleFrom(description: string): string {
  const line = Array.from(description.trim().split('\n', 1)[0]!.replace(/\s+/g, ' ').trim());
  const max = FEEDBACK_LIMITS.derivedTitleMax;
  return line.length > max ? `${line.slice(0, max - 1).join('').trimEnd()}…` : line.join('');
}

/** 접수 번호: 저장한 id의 앞 8자 (따로 저장하지 않고, 이 번호로는 아무것도 열 수 없다) */
export const receiptNo = (id: string) => `FB-${id.slice(0, 8).toUpperCase()}`;
/** 운영 검색창에 적은 접수 번호 → id 앞부분. 접수 번호 모양이 아니면 null */
export const receiptPrefix = (q: string) => /^FB-([0-9a-f]{8})$/i.exec(q.trim())?.[1]!.toLowerCase() ?? null;

// 작업 단계: 화면 주소의 정해진 검색어와, 화면에 단계 표시(aria-current=step)가 있으면 몇 번째인지. 글자 · id는 담지 않는다
const STAGE_KEYS = ['tab', 'section', 'mode', 'view', 'filter', 'step'] as const;
const STAGE_PART = new RegExp(`^(?:(?:${STAGE_KEYS.join('|')})=[a-z0-9_-]{1,20}|at=\\d{1,3}/\\d{1,3})$`);
/** 모양에 맞는 조각만 남긴다. 브라우저가 만들고 서버가 한 번 더 거른다 */
export const cleanStage = (raw: string): string | undefined => raw.slice(0, 300).split('&').filter((x) => STAGE_PART.test(x)).slice(0, 8).join('&') || undefined;
export function stageOf(search: string, at?: { n: number; of: number }): string | undefined {
  const q = new URLSearchParams(search);
  const parts = STAGE_KEYS.flatMap((k) => (q.get(k) ? [`${k}=${q.get(k)}`] : []));
  if (at) parts.push(`at=${at.n}/${at.of}`);
  return cleanStage(parts.join('&'));
}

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
  page?: string; version?: string; stage?: string;
  diagnostics?: { userAgent?: string; browser?: string; os?: string; viewport?: string; language?: string; errorCode?: string; logs: string[] };
  project?: { projectId?: string; mediaProjectId?: string; title?: string; settings?: Record<string, string | number | null> };
};

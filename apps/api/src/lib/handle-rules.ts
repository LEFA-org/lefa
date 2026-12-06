// 핸들 규칙 — 데이터베이스를 쓰지 않는 순수한 부분. 가입 칸(웹)과 서버가 같은 규칙을 쓴다.
const RESERVED = new Set(['admin', 'api', 'explore', 'studio', 'settings', 'login', 'signup', 'search', 'library', 'creators', 'notifications', 'lefa', 'help', 'about',
  'projects', 'project', 'posts', 'post', 'profile', 'welcome', 'support', 'privacy', 'terms', 'copyright', 'litor', 'official', 'staff', 'moderator', 'root', 'system', 'null', 'undefined',
  // Lefa의 공식 샘플 계정 (Media Lab 샘플 = 이 핸들이 공개한 작품, media-config). 하이픈은 규칙상 못 쓰니 lefa_samples까지
  'samples', 'lefa_samples']);
export const HANDLE_RULE = 'Handles use 3–30 letters, numbers or underscores.';
const HANDLE_RE = /^[a-z0-9_]{3,30}$/;

/** 입력을 핸들 꼴로: 앞의 @ 를 떼고 소문자로 */
export const cleanHandle = (raw: unknown): string => String(raw ?? '').trim().replace(/^@/, '').toLowerCase().slice(0, 30);

/** 규칙에 맞지 않는 이유 (맞으면 null) — 중복은 따로 */
export function handleProblem(h: string): string | null {
  if (!h) return 'Pick a handle.';
  if (!HANDLE_RE.test(h)) return HANDLE_RULE;
  if (RESERVED.has(h)) return 'That handle can’t be used. Try another one.';
  return null;
}

/** 이름(없으면 이메일 앞부분)에서 핸들 꼴을 만든다 — 영문 · 숫자만 남기고, 한글 이름처럼 남는 게 없으면 빈 문자열 */
export function handleBase(name: string, email = ''): string {
  const slug = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24);
  const fromName = slug(name);
  if (fromName.length >= 3) return fromName;
  const fromMail = slug(email.split('@')[0] ?? '');
  return fromMail.length >= 3 ? fromMail : '';
}

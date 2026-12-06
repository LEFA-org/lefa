// 화면 문구: 영어 문장이 그대로 번역 키다 (웹 lib/i18n — t(title, params)). 여기서는 {name} 자리만 남기고 값은 params로 넘긴다.
// 영어 그대로 보일 때(테스트 · 로그)는 fillCopy. 사람이 정한 이름(파일 이름 등)은 safeText를 거친다 — 토큰 · 서명 URL이 문구에 들어가지 않게 (PRD 4.4)

export type CopyParams = Record<string, string | number>;

/** {name} 자리를 값으로 채운다 (웹 useT의 fill과 같은 규칙, 수는 그대로) */
export const fillCopy = (s: string, params?: CopyParams) =>
  params ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m)) : s;

const URL_RE = /\b(?:https?|blob|data|s3|gs):[^\s"'<>]*/gi;
// Lefa 토큰 · JWT, 그리고 숫자 · 대문자 · 소문자가 섞인 24자 이상 덩어리(무작위 키) — 긴 파일 이름(단어)은 남는다
const SECRET_RE = /lefa_[A-Za-z0-9_-]{8,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|[A-Za-z0-9_-]{24,}/g;
const looksRandom = (s: string) => s.startsWith('lefa_') || s.startsWith('eyJ') || (/\d.*\d/.test(s) && /[A-Z]/.test(s) && /[a-z]/.test(s) && !/[a-z]{5,}[_-][a-z]{3,}/i.test(s));

/**
 * 문구에 넣는 사람 입력: 줄바꿈을 접고 길이를 줄이고, URL은 마지막 경로 이름만(쿼리 · 서명은 버린다), 토큰처럼 보이는 긴 값은 가린다
 */
export function safeText(v: unknown, max = 80): string {
  if (typeof v !== 'string' && typeof v !== 'number') return '';
  let s = String(v).replace(/\s+/g, ' ').trim();
  s = s.replace(URL_RE, (u) => {
    const path = u.split(/[?#]/)[0]!.replace(/\/+$/, '');
    const last = path.slice(path.lastIndexOf('/') + 1);
    return last && !/^[a-z0-9]+:$/i.test(last) ? decodeSafe(last) : 'a link';
  });
  s = s.replace(SECRET_RE, (m) => (looksRandom(m) ? '…' : m));
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}
const decodeSafe = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };

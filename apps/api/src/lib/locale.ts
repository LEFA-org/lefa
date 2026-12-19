// 화면 언어 고르기 (영어 · 한국어 · 일본어). 웹의 lib/i18n이 쓴다 — 서버 · 테스트도 같은 규칙을 쓰도록 순수 함수로 둔다.
export const LOCALES = ['en', 'ko', 'ja'] as const;
export type Locale = (typeof LOCALES)[number];
const isLocale = (v: string): v is Locale => (LOCALES as readonly string[]).includes(v);

/**
 * 잠시 보이지 않게 두는 언어 (일본어는 아직 초안). 고르는 곳에 안 나오고, 브라우저 언어 · 접속 나라 · 가입 나라로 자동 선택되지도 않는다.
 * 이미 lefa_lang 쿠키로 고른 사람과 E2E는 그대로 일본어로 본다. 다시 열려면 이 배열을 비운다 (TBD)
 */
export const PAUSED_LOCALES: readonly Locale[] = ['ja'];
export const isPaused = (l: Locale): boolean => PAUSED_LOCALES.includes(l);

/** 이 나라에서 쓰는 언어 (없으면 null) */
export const localeForCountry = (country: string | null | undefined): Locale | null => {
  const l = ({ KR: 'ko', JP: 'ja' } as Record<string, Locale>)[(country ?? '').toUpperCase()] ?? null;
  return l && !isPaused(l) ? l : null;
};

/** 가입에서 고른 나라의 화면 언어: 한국이면 한국어, 일본이면 일본어, 나머지는 모두 영어 */
export const languageForCountry = (country: string | null | undefined): Locale => localeForCountry(country) ?? 'en';

/** Accept-Language를 q 값 순(같으면 적힌 순)으로, 우리가 지원하는 언어만 */
export function acceptedLocales(acceptLanguage: string | null | undefined): Locale[] {
  const out: { l: Locale; q: number; i: number }[] = [];
  (acceptLanguage ?? '').split(',').forEach((part, i) => {
    const [tag, ...params] = part.trim().split(';');
    const l = (tag ?? '').toLowerCase().slice(0, 2);
    const q = Number(params.map((p) => p.trim()).find((p) => p.startsWith('q='))?.slice(2) ?? 1);
    if (isLocale(l) && !isPaused(l) && q > 0) out.push({ l, q, i });
  });
  return [...new Set(out.sort((a, b) => b.q - a.q || a.i - b.i).map((x) => x.l))];
}

/**
 * 고른 쿠키가 있으면 그것. 없으면 브라우저 언어 순서대로.
 * 다만 접속한 나라(Cloudflare의 CF-IPCountry)가 한국 · 일본이고 브라우저가 그 언어도 읽는다고 적어 뒀으면 그 언어 —
 * 영어 OS에 한국어를 둘째로 둔 사람이 한국에서 가입할 때 영어로 시작하지 않게. 브라우저가 그 언어를 아예 안 적었으면 영어 그대로 둔다
 */
export function pickLocale(cookieValue?: string | null, acceptLanguage?: string | null, country?: string | null): Locale {
  if (cookieValue && isLocale(cookieValue)) return cookieValue;
  const accepted = acceptedLocales(acceptLanguage);
  const here = localeForCountry(country);
  if (here && accepted.includes(here)) return here;
  return accepted[0] ?? 'en';
}

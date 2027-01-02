// 화면 언어 (영어 · 한국어 · 일본어). 영어 문장이 그대로 키다 — t('Plan purchase')는 한국어 카탈로그에서 '구매 계획'을 찾고, 없으면 영어 그대로.
// 언어는 lefa_lang 쿠키(계정 메뉴 › Language), 없으면 브라우저 언어(Accept-Language, 한국 · 일본에서 접속하면 그 언어를 먼저), 그것도 아니면 영어
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { CATALOGS, hasCatalog, loadCatalog } from '@/i18n';
import { plural as enPlural } from '@api/lib/view';

import { LOCALES, isPaused, pickLocale, type Locale } from '@api/lib/locale';
export { LOCALES, isPaused, pickLocale, type Locale };
export const LANG_COOKIE = 'lefa_lang';
/** 고르는 곳에는 그 언어의 이름으로 */
export const LOCALE_NAMES: Record<Locale, string> = { en: 'English', ko: '한국어', ja: '日本語' };

type Vars = Record<string, string | number>;
const fill = (s: string, vars?: Vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? (typeof vars[k] === 'number' ? (vars[k] as number).toLocaleString() : String(vars[k])) : m)) : s);

export type T = ((s: string, vars?: Vars) => string) & {
  locale: Locale;
  /** 수 + 단위: 영어는 "3 pieces", 한국어 · 일본어는 카탈로그의 'unit:piece' 모양("{n}개")으로 */
  plural: (n: number, word: string, many?: string) => string;
  /** 얼마 전 (now · 5m · 3h · 2d · 날짜). 한국어 · 일본어는 '5분 전' · '5分前'처럼 '전'까지 붙는다 — 그래서 '{time} ago'는 그 언어에서 '{time}' */
  ago: (iso: string, now?: number) => string;
  /** 날짜 (Dec 1 · 12월 1일 · 12月1日) */
  date: (iso: string | Date, opts?: Intl.DateTimeFormatOptions) => string;
  num: (n: number) => string;
  /** 같은 영어가 자리마다 다르게 번역될 때: 카탈로그 키 '영어|맥락', 영어로는 영어 그대로 */
  ctx: (s: string, context: string, vars?: Vars) => string;
};

const BCP: Record<Locale, string> = { en: 'en', ko: 'ko-KR', ja: 'ja-JP' };

/** now: "얼마 전"의 기준 — 서버가 그린 시각을 브라우저도 쓴다 (분이 바뀌는 순간 하이드레이션이 어긋나지 않게) */
export function makeT(locale: Locale, base = Date.now()): T {
  const cat = locale === 'en' ? null : CATALOGS[locale];
  const t = ((s: string, vars?: Vars) => fill(cat?.[s] ?? s, vars)) as T;
  t.locale = locale;
  t.num = (n) => n.toLocaleString(BCP[locale]);
  t.ctx = (s, context, vars) => fill(cat?.[`${s}|${context}`] ?? cat?.[s] ?? s, vars);
  t.plural = (n, word, many) => {
    const unit = cat?.[`unit:${word}`];
    return unit ? fill(unit, { n }) : enPlural(n, word, many);
  };
  t.date = (iso, opts = { month: 'short', day: 'numeric' }) => new Date(iso).toLocaleDateString(BCP[locale], opts);
  t.ago = (iso, now = base) => {
    const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
    const short = { ko: ['방금', '분 전', '시간 전', '일 전'], ja: ['今', '分前', '時間前', '日前'], en: ['now', 'm', 'h', 'd'] }[locale];
    if (s < 60) return short[0]!;
    if (s < 3600) return `${Math.floor(s / 60)}${short[1]}`;
    if (s < 86400) return `${Math.floor(s / 3600)}${short[2]}`;
    if (s < 86400 * 7) return `${Math.floor(s / 86400)}${short[3]}`;
    const sameYear = new Date(iso).getFullYear() === new Date(now).getFullYear();
    return t.date(iso, { month: 'short', day: 'numeric', year: sameYear ? undefined : 'numeric' });
  };
  return t;
}

const LocaleCtx = createContext<{ locale: Locale; now: number; loaded: number }>({ locale: 'en', now: 0, loaded: 0 });
export function I18nProvider({ locale, now, children }: { locale: Locale; now: number; children: ReactNode }) {
  // 새로 고침 없이 언어가 바뀌는 길(가입 직후 welcome)에서는 브라우저가 그 언어의 카탈로그를 마저 받고 다시 그린다
  const [loaded, setLoaded] = useState(0);
  // 없었는지는 그릴 때 본다: 그린 뒤 · 효과가 돌기 전에 도착해도 다시 그려야 한다
  const missing = !hasCatalog(locale);
  useEffect(() => { if (missing) loadCatalog(locale).then(() => setLoaded((n) => n + 1), () => {}); }, [locale, missing]);
  const value = useMemo(() => ({ locale, now, loaded }), [locale, now, loaded]);
  return <LocaleCtx.Provider value={value}>{children}</LocaleCtx.Provider>;
}
export const useLocale = () => useContext(LocaleCtx).locale;
export function useT(): T {
  const { locale, now, loaded } = useContext(LocaleCtx);
  return useMemo(() => makeT(locale, now || undefined), [locale, now, loaded]);
}

/** 언어를 바꾼다 — 쿠키에 적고 다시 그린다 (서버가 그리는 첫 HTML도 같은 언어로) */
export function setLocale(locale: Locale) {
  document.cookie = `${LANG_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
  location.reload();
}

// 루트 데이터 (로그인한 사람 · 안 읽은 알림 · 테마 · 언어 · 테스트 모드 · 직접 판매) — 어느 컴포넌트에서나
import { useRouteLoaderData } from 'react-router';
import type { Viewer } from '@api/lib/auth';
import type { ThemePref } from '@api/lib/theme';
import type { Locale } from './i18n';

export type RootData = { viewer: Viewer | null; unread: number; testMode: boolean; commerce: boolean; litor: boolean; mediaLab: boolean; mediaV2: boolean; photoMode: boolean; creatorSpace: boolean; theme: ThemePref; lang: Locale; now: number; origin: string };
export function useRoot(): RootData {
  return useRouteLoaderData('root') as RootData | undefined ?? { viewer: null, unread: 0, testMode: true, commerce: false, litor: false, mediaLab: true, mediaV2: false, photoMode: false, creatorSpace: false, theme: 'system', lang: 'en', now: 0, origin: '' };
}

/** 화면에 글자로 적는 사이트 주소 (https:// 없이): APP_URL에서 온 root.origin의 호스트 ("lefa.pics", 개발은 "localhost:3000"). 모르면 lefa.pics */
export function siteHost(origin: string): string {
  try { return new URL(origin).host || 'lefa.pics'; } catch { return 'lefa.pics'; }
}
export const useSiteHost = () => siteHost(useRoot().origin);

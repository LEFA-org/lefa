// 루트 데이터 (로그인한 사람 · 안 읽은 알림 · 테마 · 언어 · 테스트 모드 · 직접 판매) — 어느 컴포넌트에서나
import { useRouteLoaderData } from 'react-router';
import type { Viewer } from '@api/lib/auth';
import type { ThemePref } from '@api/lib/theme';
import type { Locale } from './i18n';

export type RootData = { viewer: Viewer | null; unread: number; testMode: boolean; commerce: boolean; litor: boolean; mediaLab: boolean; mediaV2: boolean; theme: ThemePref; lang: Locale; now: number; origin: string };
export function useRoot(): RootData {
  return useRouteLoaderData('root') as RootData | undefined ?? { viewer: null, unread: 0, testMode: true, commerce: false, litor: false, mediaLab: true, mediaV2: false, theme: 'system', lang: 'en', now: 0, origin: '' };
}

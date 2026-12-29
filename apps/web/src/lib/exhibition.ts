// 전시 화면(X01 · X02)이 함께 쓰는 글자: 날짜 · 기간 · 역할 · 상태
import type { T } from '@/lib/i18n';
import { EXHIBITION_ROLES, type ExhibitionStatus } from '@api/lib/creator-series-rules';

/** YYYY-MM-DD는 그 날짜 그대로 (보는 사람의 시간대로 밀리지 않게 UTC로 읽고 쓴다) */
export const dayText = (t: T, day: string) => t.date(`${day}T00:00:00Z`, { year: 'numeric', month: t.locale === 'en' ? 'short' : 'numeric', day: 'numeric', timeZone: 'UTC' });
export const exhibitionPeriod = (t: T, from: string | null, to: string | null) =>
  from && to && from !== to ? `${dayText(t, from)} – ${dayText(t, to)}` : from || to ? dayText(t, (from || to)!) : '';
export const roleText = (t: T, role: string) => ((EXHIBITION_ROLES as readonly string[]).includes(role) ? t(role) : role);
export const STATUS_TEXT: Record<ExhibitionStatus, string> = { upcoming: 'Upcoming', ongoing: 'On now', ended: 'Ended' };

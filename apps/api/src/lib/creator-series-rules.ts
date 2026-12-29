// 시리즈 · 전시의 순수한 규칙 (DB 없음 — 웹도 그대로 쓴다): 전시 상태 · 날짜 · 바깥 링크 · 역할
export type ExhibitionStatus = 'upcoming' | 'ongoing' | 'ended';

/** 예정 · 진행 중 · 종료 (날짜는 YYYY-MM-DD, 끝나는 날까지 진행 중). 날짜가 하나도 없으면 상태를 말하지 않는다 */
export function exhibitionStatus(startsOn: string | null, endsOn: string | null, today: string): ExhibitionStatus | null {
  if (!startsOn && !endsOn) return null;
  if (startsOn && today < startsOn) return 'upcoming';
  if (endsOn && today > endsOn) return 'ended';
  return 'ongoing';
}

/** 그 시간대의 오늘 (YYYY-MM-DD) */
export const dayIn = (timeZone: string, now = new Date()): string => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

/** 달력에 있는 날짜인지 */
export function isDay(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** 바깥 링크는 http · https만 (javascript: · data: 등은 null). 사용자 이름 · 비밀번호가 든 주소도 받지 않는다 */
export function webUrl(raw: string): string | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username || u.password || !u.hostname.includes('.')) return null;
  return u.href;
}

/** 고를 수 있는 역할 (저장하는 값이자 번역 키). 그 밖의 값은 적은 그대로 보여 준다 */
export const EXHIBITION_ROLES = ['Solo exhibitor', 'Participating creator', 'Group exhibitor', 'Organizer'] as const;

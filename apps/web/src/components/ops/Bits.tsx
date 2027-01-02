import type { ReactNode } from 'react';
import { Tag } from '@/ui';

// Today · Testers · Inbox가 함께 쓰는 작은 조각. 운영 화면은 영어만이다 (번역 카탈로그를 쓰지 않는다)

const CHIP: Record<string, 'success' | 'warning' | 'danger' | 'info'> = {
  Failed: 'danger', 'Parts missing': 'warning', Approved: 'success', Ready: 'success', Invited: 'info', Applied: 'warning', Waiting: 'warning',
  'Reply owed': 'warning', 'New reply': 'warning', 'Waiting on Lefa': 'warning', Reviewing: 'info', Pending: 'warning', 'Waiting for review': 'warning',
};
/** 상태 칩: 색은 상태 · 종류에만 (시안 v3). 정해지지 않은 말은 무채색 */
export function Chip({ label, kind }: { label: string; kind?: boolean }) {
  const c = CHIP[label] ?? 'neutral';
  return <Tag color={c} dot={c !== 'neutral' && !kind}>{label}</Tag>;
}
/** 문의 · 피드백 같은 종류 표시 (점 없음) */
export const KindChip = ({ kind }: { kind: 'support' | 'feedback' }) => <Tag color={kind === 'support' ? 'info' : 'neutral'} dot={false}>{kind === 'support' ? 'Support' : 'Feedback'}</Tag>;

const D = (d: Date | string) => new Date(d);
/** "12 min" · "3 h" · "yesterday" · "2 d" · "5 Jan" — 목록의 오른쪽 */
export function short(d: Date | string, now = Date.now()): string {
  const ms = now - D(d).getTime();
  if (ms < 60_000) return 'now';
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)} min`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)} h`;
  if (ms < 2 * 86_400_000) return 'yesterday';
  if (ms < 14 * 86_400_000) return `${Math.floor(ms / 86_400_000)} d`;
  return D(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
/** "2h ago" · "yesterday" · "3 days ago" — 표 안 */
export function ago(d: Date | string, now = Date.now()): string {
  const ms = now - D(d).getTime();
  if (ms < 60_000) return 'just now';
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)} min ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  if (ms < 2 * 86_400_000) return 'yesterday';
  if (ms < 14 * 86_400_000) return `${Math.floor(ms / 86_400_000)} days ago`;
  return D(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
/** "oldest 3 days" · "oldest 6 hours" */
export function oldest(d: Date | string | null, now = Date.now()): string {
  if (!d) return '';
  const ms = Math.max(0, now - D(d).getTime());
  const h = Math.floor(ms / 3_600_000), days = Math.floor(ms / 86_400_000);
  if (h < 1) return 'oldest < 1 hour';
  if (days < 1) return `oldest ${h} hour${h === 1 ? '' : 's'}`;
  return `oldest ${days} day${days === 1 ? '' : 's'}`;
}
/** "30 Dec, 11:02" */
export const stamp = (d: Date | string) => `${D(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${D(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
export const day = (d: Date | string) => D(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function Stat({ label, n, sub, tone }: { label: string; n: number | string; sub?: string; tone?: 'danger' | 'warning' | '' }) {
  return <div className="ops-stat" data-tone={tone || undefined}><span className="ops-stat__n">{n}</span><span className="ops-stat__l">{label}</span>{sub && <span className="ops-stat__s">{sub}</span>}</div>;
}

/** 화면 제목 (스크린리더용 h1). 본문에 제목이 따로 보이지 않는 두 칸 화면에서 쓴다 */
export const SrTitle = ({ children }: { children: ReactNode }) => <h1 className="ops-sr">{children}</h1>;

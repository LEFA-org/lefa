import { Check } from 'lucide-react';
import { useState } from 'react';
import Link from '@/components/Link';
import { useRouter } from '@/lib/navigation';
import { SearchInput, Tag } from '@/ui';

// Ops › Applications · Entitlements · Feedback (S2)이 함께 쓰는 것: 상태 거르기 칩 · 찾기 칸 · 상태 태그. 운영 화면은 영어만 (다른 Ops 화면과 같다)

/** 거르기 칩 — 고른 것은 체크. 주소의 ?s= */
export function FilterChips({ base, tab, chips, keep = {} }: { base: string; tab: string; chips: [string, string, number | null][]; keep?: Record<string, string> }) {
  const href = (s: string) => { const q = new URLSearchParams(Object.entries(keep).filter(([, v]) => v)); q.set('s', s); return `${base}?${q}`; };
  return (
    <div className="lf-cm-filterchips" role="list">{chips.map(([x, label, n]) => (
      <Link key={x} role="listitem" href={href(x)} className="lf-cm-fchip" aria-current={tab === x ? 'page' : undefined}>{tab === x && <Check size={14} aria-hidden />}{label}{n !== null && <span>· {n}</span>}</Link>
    ))}</div>
  );
}

/** 찾기 칸: 엔터로 ?q= */
export function OpsSearch({ base, q, placeholder, keep = {} }: { base: string; q: string; placeholder: string; keep?: Record<string, string> }) {
  const [v, setV] = useState(q); const router = useRouter();
  return (
    <form role="search" className="lf-ops-search" onSubmit={(e) => { e.preventDefault(); const p = new URLSearchParams(Object.entries(keep).filter(([, x]) => x)); if (v.trim()) p.set('q', v.trim()); router.push(`${base}${p.size ? `?${p}` : ''}`); }}>
      <SearchInput value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </form>
  );
}

export const APP_STATE: Record<string, [string, 'info' | 'success' | 'danger' | 'warning' | 'neutral']> = { received: ['Received', 'info'], approved: ['Approved', 'success'], rejected: ['Rejected', 'danger'], duplicate: ['Duplicate', 'warning'], withdrawn: ['Withdrawn', 'neutral'] };
export const ENT_STATE: Record<string, [string, 'info' | 'success' | 'danger' | 'warning' | 'neutral']> = { active: ['Active', 'success'], ends_soon: ['Ends soon', 'warning'], scheduled: ['Starts later', 'info'], expired: ['Expired', 'neutral'], revoked: ['Revoked', 'danger'] };
export const StateTag = ({ map, s }: { map: typeof APP_STATE; s: string }) => { const [l, c] = map[s] ?? [s, 'neutral']; return <Tag color={c} dot>{l}</Tag>; };
export const shortDate = (iso: string | Date) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).replace(/^(\d+) (\w+)$/, '$2 $1');
/** "Dec 30, 11:02" — 이력 줄 */
export const when = (iso: string | Date) => `${shortDate(iso)}, ${new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;

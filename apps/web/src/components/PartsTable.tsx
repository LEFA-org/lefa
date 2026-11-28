'use client';
import { useMemo, useState } from 'react';
import { SearchInput, SegmentedControl, Tag } from 'ultima-ds';
import type { BomLine } from '@/lib/queries/project';
import type { Status } from '@/lib/parts/compare';
import { plural } from '@/lib/view';

export type LineStatus = { status: Status; have: number; missing: number };
type View = 'all' | 'have' | 'missing';

function StatusTag({ s }: { s: LineStatus }) {
  if (s.status === 'have') return <Tag color="success" dot>Have all</Tag>;
  if (s.status === 'check') return <Tag color="warning" dot>Check · {s.missing}</Tag>;
  return <Tag color="danger" dot>Missing {s.missing}</Tag>;
}

// status가 있으면(로그인 · 내 부품과 견줌) 상태 칸과 보기 전환이 생긴다
export function PartsTable({ lines, total, status }: { lines: BomLine[]; total: number; status?: Record<string, LineStatus> }) {
  const [q, setQ] = useState(''); const [view, setView] = useState<View>('all');
  const st = (l: BomLine) => status?.[`${l.designation.toLowerCase()}:${l.color.code}`];
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return lines.filter((l) => (!t || `${l.name} ${l.designation} ${l.color.name} ${l.category}`.toLowerCase().includes(t))
      && (view === 'all' || !status || (view === 'have' ? st(l)?.status === 'have' : st(l)?.status !== 'have')));
  }, [lines, q, view, status]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="lf-stack">
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <p className="lf-caption"><b style={{ color: 'var(--color-text-primary)', fontWeight: 500 }}>{plural(total, 'part')}</b> · {plural(lines.length, 'kind')}</p>
        <div className="lf-row lf-row--wrap" style={{ gap: 8 }}>
          {status && <SegmentedControl aria-label="Show" size="sm" value={view} onValueChange={(v) => setView(v as View)} options={[{ value: 'all', label: 'All parts' }, { value: 'have', label: 'I have' }, { value: 'missing', label: 'Missing' }]} />}
          <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a part or colour" aria-label="Find a part" className="lf-parts-search" />
        </div>
      </div>
      <table className="lf-table">
        <thead><tr><th>Part</th><th>Colour</th><th className="lf-num">Need</th>{status && <th>Status</th>}</tr></thead>
        <tbody>
          {shown.map((l) => { const s = st(l); return (
            <tr key={`${l.designation}:${l.color.code}`}>
              <td><a href={`/parts/${encodeURIComponent(l.designation.toLowerCase())}`} className="lf-partname">{l.name}</a><div className="lf-caption">{l.designation && `#${l.designation}`}{l.category && ` · ${l.category}`}</div></td>
              <td><span className="lf-row" style={{ gap: 8 }}><span className="lf-swatch lf-swatch--sm" style={{ background: l.color.rgb, opacity: l.color.alpha ?? 1 }} />{l.color.name}</span></td>
              <td className="lf-num">{l.count}</td>
              {status && <td>{s && <StatusTag s={s} />}</td>}
            </tr>
          ); })}
          {shown.length === 0 && <tr><td colSpan={status ? 4 : 3} className="lf-caption" style={{ textAlign: 'center', padding: 24 }}>{q ? `No parts match “${q}”.` : view === 'have' ? 'You don’t have any of these yet.' : 'Nothing missing — you have every part.'}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

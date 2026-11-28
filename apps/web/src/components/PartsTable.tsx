'use client';
import { useMemo, useState } from 'react';
import { SearchInput } from 'ultima-ds';
import type { BomLine } from '@/lib/queries/project';
import { plural } from '@/lib/view';

export function PartsTable({ lines, total }: { lines: BomLine[]; total: number }) {
  const [q, setQ] = useState('');
  const shown = useMemo(() => { const t = q.trim().toLowerCase(); return t ? lines.filter((l) => `${l.name} ${l.designation} ${l.color.name} ${l.category}`.toLowerCase().includes(t)) : lines; }, [lines, q]);
  return (
    <div className="lf-stack">
      <div className="lf-row lf-row--between lf-row--wrap">
        <p className="lf-caption"><b style={{ color: 'var(--color-text-primary)', fontWeight: 500 }}>{plural(total, 'part')}</b> · {plural(lines.length, 'kind')}</p>
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a part or colour" aria-label="Find a part" className="lf-parts-search" />
      </div>
      <table className="lf-table">
        <thead><tr><th>Part</th><th>Colour</th><th className="lf-num">Qty</th></tr></thead>
        <tbody>
          {shown.map((l) => (
            <tr key={`${l.designation}:${l.color.code}`}>
              <td><div style={{ fontWeight: 500 }}>{l.name}</div><div className="lf-caption">{l.designation && `#${l.designation}`}{l.category && ` · ${l.category}`}</div></td>
              <td><span className="lf-row" style={{ gap: 8 }}><span className="lf-swatch lf-swatch--sm" style={{ background: l.color.rgb, opacity: l.color.alpha ?? 1 }} />{l.color.name}</span></td>
              <td className="lf-num">{l.count}</td>
            </tr>
          ))}
          {shown.length === 0 && <tr><td colSpan={3} className="lf-caption" style={{ textAlign: 'center', padding: 24 }}>No parts match “{q}”.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

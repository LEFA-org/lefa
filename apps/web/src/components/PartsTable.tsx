import { Box, SlidersHorizontal } from 'lucide-react';
import { useMemo, useState } from 'react';
import { IconButton, NativeSelect, SearchInput, Tag } from 'ultima-ds';
import Link from '@/components/Link';
import type { PartsView } from '@/components/parts/BuildThis';
import type { BomLine } from '@api/lib/queries/project';
import type { Status } from '@api/lib/parts/compare';

export type LineStatus = { status: Status; have: number; missing: number };
type Sort = 'qty' | 'name' | 'id' | 'color';
const COLLAPSED = 10;
// LDraw 투명 색 (alpha가 0–255 또는 0–1로 온다)
const trans = (a: number | null) => a != null && (a > 1 ? a < 255 : a < 1);

function StatusTag({ s }: { s: LineStatus }) {
  if (s.status === 'have') return <Tag color="success" dot>Have all</Tag>;
  if (s.status === 'check') return <Tag color="warning" dot>Check part ID</Tag>;
  return <Tag color="danger" dot>Missing {s.missing}</Tag>;
}

// 부품 표 (Figma P02 Parts · M17). status가 있으면(로그인 · 내 부품과 견줌) Status 칸이 생기고 view로 거른다
// threeDHref가 있으면 줄마다 "3D에서 보기"
export function PartsTable({ lines, status, view = 'all', threeDHref }: { lines: BomLine[]; status?: Record<string, LineStatus>; view?: PartsView; threeDHref?: (l: BomLine) => string }) {
  const [q, setQ] = useState(''); const [color, setColor] = useState(''); const [type, setType] = useState(''); const [sort, setSort] = useState<Sort>('qty');
  const [all, setAll] = useState(false); const [filters, setFilters] = useState(false);
  const st = (l: BomLine) => status?.[`${l.designation.toLowerCase()}:${l.color.code}`];
  const colors = useMemo(() => [...new Map(lines.map((l) => [l.color.code, l.color.name])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [lines]);
  const types = useMemo(() => [...new Set(lines.map((l) => l.category).filter(Boolean))].sort(), [lines]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const out = lines.filter((l) => (!t || `${l.name} ${l.designation} ${l.color.name} ${l.category}`.toLowerCase().includes(t))
      && (!color || String(l.color.code) === color) && (!type || l.category === type)
      && (view === 'all' || !status || (view === 'have' ? st(l)?.status === 'have' : st(l)?.status !== 'have')));
    const by: Record<Sort, (a: BomLine, b: BomLine) => number> = {
      qty: (a, b) => b.count - a.count || a.name.localeCompare(b.name), name: (a, b) => a.name.localeCompare(b.name),
      id: (a, b) => a.designation.localeCompare(b.designation, 'en', { numeric: true }), color: (a, b) => a.color.name.localeCompare(b.color.name) || b.count - a.count,
    };
    return out.sort(by[sort]);
  }, [lines, q, color, type, sort, view, status]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = all || shown.length <= COLLAPSED + 1 ? shown : shown.slice(0, COLLAPSED);
  const cols = 4 + (status ? 1 : 0) + (threeDHref && !status ? 1 : 0);
  return (
    <div className="lf-stack lf-ptable">
      <div className="lf-ptable__tools">
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search parts or IDs" aria-label="Search parts or IDs" className="lf-ptable__search" />
        <IconButton className="lf-ptable__filterbtn" variant="ghost" icon={<SlidersHorizontal size={18} />} aria-label="Filters" aria-pressed={filters} onClick={() => setFilters(!filters)} />
        <div className="lf-ptable__filters" data-open={filters || undefined}>
          <NativeSelect aria-label="Colour" value={color} onChange={(e) => setColor(e.target.value)}>
            <option value="">All colors</option>{colors.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
          </NativeSelect>
          <NativeSelect aria-label="Type" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All types</option>{types.map((t) => <option key={t} value={t}>{t}</option>)}
          </NativeSelect>
          <label className="lf-ptable__sort"><span className="lf-caption">Sort by</span>
            <NativeSelect aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="qty">Quantity</option><option value="name">Name</option><option value="id">Part ID</option><option value="color">Color</option>
            </NativeSelect>
          </label>
        </div>
      </div>
      <div className="lf-ptable__wrap">
        <table className="lf-table">
          <thead><tr><th>Part</th><th className="lf-ptable__id">Part ID</th><th className="lf-ptable__color">Color</th><th className="lf-num">{status ? 'Need' : 'Qty'}</th>{status && <th className="lf-num">Status</th>}{threeDHref && !status && <th><span className="lf-sr">Show in 3D</span></th>}</tr></thead>
          <tbody>
            {rows.map((l) => { const s = st(l); return (
              <tr key={`${l.designation}:${l.color.code}`}>
                <td>
                  <span className="lf-row" style={{ gap: 12, flexWrap: 'nowrap' }}>
                    <span className="lf-ptable__tile" style={{ background: l.color.rgb, opacity: trans(l.color.alpha) ? 0.6 : 1 }} aria-hidden />
                    <span style={{ minWidth: 0 }}>
                      <Link href={`/parts/${encodeURIComponent(l.designation.toLowerCase())}`} className="lf-partname">{l.name}</Link>
                      <span className="lf-ptable__sub">{l.designation} · {l.color.name}</span>
                    </span>
                  </span>
                </td>
                <td className="lf-ptable__id lf-muted">{l.designation}</td>
                <td className="lf-ptable__color"><span className="lf-row" style={{ gap: 8, flexWrap: 'nowrap' }}><span className="lf-ptable__dot" style={{ background: l.color.rgb }} />{l.color.name}</span></td>
                <td className="lf-num lf-nowrap">× {l.count}</td>
                {status && <td className="lf-num">{s && <StatusTag s={s} />}</td>}
                {threeDHref && !status && <td className="lf-num"><Link href={threeDHref(l)} className="lf-ptable__3d" aria-label={`Show ${l.name} in 3D`} title="Show in 3D"><Box size={16} /></Link></td>}
              </tr>
            ); })}
            {rows.length < shown.length && <tr className="lf-ptable__more"><td colSpan={cols}><button type="button" onClick={() => setAll(true)}>Show all {shown.length.toLocaleString('en')} parts</button></td></tr>}
            {shown.length === 0 && <tr><td colSpan={cols} className="lf-caption" style={{ textAlign: 'center', padding: 24 }}>{q || color || type ? 'No parts match these filters.' : view === 'have' ? 'You don’t have any of these yet.' : 'Nothing missing — you have every part.'}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

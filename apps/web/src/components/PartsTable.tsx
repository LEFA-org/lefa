import { Box, CircleCheck, SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { IconButton, NativeSelect, SearchInput, Tag } from 'ultima-ds';
import Link from '@/components/Link';
import type { PartsView } from '@/components/parts/BuildThis';
import type { BomLine } from '@api/lib/queries/project';
import type { Status } from '@api/lib/parts/compare';
import type { PublicCheck } from '@api/lib/queries/part-checks';
import { reasonShort } from '@/components/parts/PartChecks';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';

export type LineStatus = { status: Status; have: number; missing: number; /** 색을 정해야 하는 줄 (09-04 · 09-06) — 내가 고르면 비운다 */ colour?: 'unknown' | 'nomatch' | null };
type Sort = 'qty' | 'name' | 'id' | 'color';
const COLLAPSED = 10;
// LDraw 투명 색 (alpha가 0–255 또는 0–1로 온다)
const trans = (a: number | null) => a != null && (a > 1 ? a < 255 : a < 1);

/**
 * 부품 그림 (BrickLink 카탈로그): 그 색의 그림이 있으면 그림, 없거나 못 받으면 예전처럼 색 네모.
 * 그림이 하이드레이션 전에 이미 실패했을 수 있어 처음에도 한 번 확인한다 (그때는 onError를 놓친다)
 */
function PartTile({ src, rgb, alpha }: { src?: string; rgb: string; alpha: number | null }) {
  const [bad, setBad] = useState(false); const img = useRef<HTMLImageElement>(null);
  useEffect(() => { const el = img.current; if (el && el.complete && el.naturalWidth === 0) setBad(true); }, []);
  if (src && !bad) return <span className="lf-ptable__tile lf-ptable__tile--img" aria-hidden><img ref={img} src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBad(true)} /></span>;
  return <span className="lf-ptable__tile" style={{ background: rgb, opacity: trans(alpha) ? 0.6 : 1 }} aria-hidden />;
}

/** unconfirmed: 창작자가 아직 확인하지 않은 줄 (PT07) — 그 줄의 "확인" 표시는 Unconfirmed로 하나로 쓴다 */
function StatusTag({ s, unconfirmed }: { s: LineStatus; unconfirmed?: boolean }) {
  const t = useT();
  if (s.status === 'have') return <Tag color="success" dot>{t('Have all')}</Tag>;
  if (s.status === 'check' && s.colour) return <Tag color="warning" dot>{t('Choose a colour')}</Tag>;
  if (s.status === 'check') return <Tag color="warning" dot>{t(unconfirmed ? 'Unconfirmed' : 'Check part ID')}</Tag>;
  return <Tag color="danger" dot>{t('Missing {n}', { n: s.missing })}</Tag>;
}

/** 창작자의 확인 (PT07): Unconfirmed · 이유, BrickLink에 없음, 창작자가 확인함. 맞은 줄은 비운다 */
function CheckCell({ c }: { c: PublicCheck | undefined }) {
  const t = useT();
  if (!c) return null;
  if (c.state === 'checked') return <span className="lf-pc__checked"><CircleCheck size={14} aria-hidden />{t('Checked by the creator')}</span>;
  if (c.state === 'missing') return <span className="lf-pc__check"><Tag color="danger">{t('Not found')}</Tag><span className="lf-caption">{t('Left out of the downloads')}</span></span>;
  const why = c.could.length > 1 ? t('Could be {a} or {b}', { a: c.could[0]!, b: c.could[1]! }) : reasonShort(t, c.reasons, c.could);
  return <span className="lf-pc__check"><Tag color="warning" dot>{t('Unconfirmed')}</Tag>{why && <span className="lf-caption">{why}</span>}</span>;
}

// 부품 표 (Figma P02 Parts · M17). status가 있으면(로그인 · 내 부품과 견줌) Status 칸이 생기고 view로 거른다
// threeDHref가 있으면 줄마다 "3D에서 보기". checks가 있으면(창작자가 확인하지 않은 줄이 있을 때) Check 칸 (PT07)
export function PartsTable({ lines, status, view = 'all', threeDHref, extra, checks, images, detailHref, credit, viewControl }: { lines: BomLine[]; /** 보기 전환(모든 · 가진 · 부족) — 검색 위 (넓은 화면은 도구 줄 오른쪽 끝) */ viewControl?: ReactNode; /** 그림의 출처 (그림이 있을 때) */ credit?: { name: string; href: string } | null; /** 줄마다 부품 그림 주소 ("부품:색") */ images?: Record<string, string>; /** 줄을 누르면 가는 부품 자세히 보기 */ detailHref?: (l: BomLine) => string; status?: Record<string, LineStatus>; view?: PartsView; threeDHref?: (l: BomLine) => string; /** 줄 이름 밑에 더 붙일 것 (색 고르기) */ extra?: (l: BomLine) => ReactNode; checks?: Record<string, PublicCheck> }) {
  const [q, setQ] = useState(''); const [color, setColor] = useState(''); const [type, setType] = useState(''); const [sort, setSort] = useState<Sort>('qty');
  const [all, setAll] = useState(false); const [filters, setFilters] = useState(false); const t = useT(); const router = useRouter();
  const st = (l: BomLine) => status?.[`${l.designation.toLowerCase()}:${l.color.code}`];
  const ck = (l: BomLine) => checks?.[`${l.designation.toLowerCase()}:${l.color.code}`];
  const colors = useMemo(() => [...new Map(lines.map((l) => [l.color.code, l.color.name])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [lines]);
  const types = useMemo(() => [...new Set(lines.map((l) => l.category).filter(Boolean))].sort(), [lines]);
  const shown = useMemo(() => {
    const qq = q.trim().toLowerCase();
    const out = lines.filter((l) => (!qq || `${l.name} ${l.designation} ${l.color.name} ${l.category}`.toLowerCase().includes(qq))
      && (!color || String(l.color.code) === color) && (!type || l.category === type)
      && (view === 'all' || !status || (view === 'have' ? st(l)?.status === 'have' : st(l)?.status !== 'have')));
    const by: Record<Sort, (a: BomLine, b: BomLine) => number> = {
      qty: (a, b) => b.count - a.count || a.name.localeCompare(b.name), name: (a, b) => a.name.localeCompare(b.name),
      id: (a, b) => a.designation.localeCompare(b.designation, 'en', { numeric: true }), color: (a, b) => a.color.name.localeCompare(b.color.name) || b.count - a.count,
    };
    return out.sort(by[sort]);
  }, [lines, q, color, type, sort, view, status]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = all || shown.length <= COLLAPSED + 1 ? shown : shown.slice(0, COLLAPSED);
  const cols = 4 + (status ? 1 : 0) + (checks ? 1 : 0) + (threeDHref && !status ? 1 : 0);
  return (
    <div className="lf-stack lf-ptable">
      <div className="lf-ptable__tools">
        {viewControl && <div className="lf-ptable__view">{viewControl}</div>}
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search parts or IDs')} aria-label={t('Search parts or IDs')} className="lf-ptable__search" />
        <IconButton className="lf-ptable__filterbtn" variant="ghost" icon={<SlidersHorizontal size={18} />} aria-label={t('Filters')} aria-pressed={filters} onClick={() => setFilters(!filters)} />
        <div className="lf-ptable__filters" data-open={filters || undefined}>
          <NativeSelect aria-label={t('Colour')} value={color} onChange={(e) => setColor(e.target.value)}>
            <option value="">{t('All colors')}</option>{colors.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
          </NativeSelect>
          <NativeSelect aria-label={t('Type')} value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">{t('All types')}</option>{types.map((ty) => <option key={ty} value={ty}>{ty}</option>)}
          </NativeSelect>
          <label className="lf-ptable__sort"><span className="lf-caption">{t('Sort by')}</span>
            <NativeSelect aria-label={t('Sort by')} value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="qty">{t('Quantity')}</option><option value="name">{t('Name')}</option><option value="id">{t('Part ID')}</option><option value="color">{t('Color')}</option>
            </NativeSelect>
          </label>
        </div>
      </div>
      <div className="lf-ptable__wrap">
        <table className="lf-table">
          <thead><tr><th>{t('Part')}</th><th className="lf-ptable__id">{t('Part ID')}</th><th className="lf-ptable__color">{t('Color')}</th><th className="lf-num">{t(status ? 'Need' : 'Qty')}</th>{checks && <th className="lf-ptable__check">{t('Check')}</th>}{status && <th className="lf-num">{t('Status')}</th>}{threeDHref && !status && <th className="lf-ptable__3dcol"><span className="lf-sr">{t('Show in 3D')}</span></th>}</tr></thead>
          <tbody>
            {rows.map((l) => { const s = st(l); return (
              <tr key={`${l.designation}:${l.color.code}`} className={detailHref ? 'lf-ptable__row--go' : undefined}
                onClick={detailHref ? (e) => { if (!(e.target as HTMLElement).closest('a,button,select,input')) router.push(detailHref(l)); } : undefined}>
                <td>
                  <span className="lf-row" style={{ gap: 12, flexWrap: 'nowrap' }}>
                    <PartTile src={images?.[`${l.designation.toLowerCase()}:${l.color.code}`]} rgb={l.color.rgb} alpha={l.color.alpha} />
                    <span style={{ minWidth: 0 }}>
                      <Link href={detailHref ? detailHref(l) : `/parts/${encodeURIComponent(l.designation.toLowerCase())}`} className="lf-partname">{l.name}</Link>
                      <span className="lf-ptable__sub">{l.designation} · {l.color.name}</span>
                      {extra?.(l)}
                    </span>
                  </span>
                </td>
                <td className="lf-ptable__id lf-muted">{l.designation}</td>
                <td className="lf-ptable__color"><span className="lf-row" style={{ gap: 8, flexWrap: 'nowrap' }}><span className="lf-ptable__dot" style={{ background: l.color.rgb }} />{l.color.name}</span></td>
                <td className="lf-num lf-nowrap lf-ptable__qty">× {l.count}</td>
                {checks && <td className="lf-ptable__check"><CheckCell c={ck(l)} /></td>}
                {status && <td className="lf-num lf-ptable__status">{s && <StatusTag s={s} unconfirmed={ck(l)?.state === 'unconfirmed'} />}</td>}
                {threeDHref && !status && <td className="lf-ptable__3dcol"><Link href={threeDHref(l)} className="lf-ptable__3d" aria-label={t('Show {name} in 3D', { name: l.name })} title={t('Show in 3D')}><Box size={16} /></Link></td>}
              </tr>
            ); })}
            {rows.length < shown.length && <tr className="lf-ptable__more"><td colSpan={cols}><button type="button" onClick={() => setAll(true)}>{t('Show all {n} parts', { n: t.num(shown.length) })}</button></td></tr>}
            {shown.length === 0 && <tr><td colSpan={cols} className="lf-caption" style={{ textAlign: 'center', padding: 24 }}>{t(q || color || type ? 'No parts match these filters.' : view === 'have' ? 'You don’t have any of these yet.' : 'Nothing missing — you have every part.')}</td></tr>}
          </tbody>
        </table>
      </div>
      {credit && <p className="lf-caption lf-ptable__credit">{t('Picture source')}: <a href={credit.href} target="_blank" rel="noopener noreferrer">{credit.name}</a></p>}
    </div>
  );
}

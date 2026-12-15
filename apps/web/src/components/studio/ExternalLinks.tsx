import { Download, GripVertical, Link2, Plus, ShoppingBag, X } from 'lucide-react';
import { useState } from 'react';
import { Button, Field, IconButton, Input, NativeSelect, Tag } from 'ultima-ds';
import { appealDecision } from '@/actions/moderation';
import { AppealDialog } from '@/components/Moderation';
import { useSortable } from '@/components/studio/Portfolio';
import { useT, type T } from '@/lib/i18n';
import type { OwnerLink } from '@api/lib/external-links';
import { checkExternalLink, MAX_EXTERNAL_LINKS } from '@api/lib/link-policy';

// 판매 · 받기 링크 (S1 · EXT-01 ~ 03 · 06, Figma D1 WE04 · WE04empty · WEM02): 줄마다 이름 · 주소 · 판매 상태를 바로 고치고, 손잡이로 순서를 바꾼다.
// 저장은 편집기의 저장 막대가 한 번에 한다(actions/external-links의 saveExternalLinks) — 이 칸은 고치는 줄만 들고 있다. 주소 규칙은 lib/link-policy (서버가 같은 규칙으로 다시 본다)
type Kind = OwnerLink['kind']; type Status = OwnerLink['saleStatus'];
export const linkIcon = (k: Kind) => (k === 'free' ? Download : k === 'paid' ? ShoppingBag : Link2);
/** 종류 · 상태 한 줄 (Studio와 공개 페이지가 같은 말을 쓴다) */
export const linkState = (t: T, kind: Kind, status: Status) => kind === 'other' ? t.ctx('Not for sale', 'link') : kind === 'free' ? t('Free download')
  : status === 'available' ? t('Paid') : `${t('Paid')} · ${status === 'sold_out' ? t('Sold out') : t.ctx('Not for sale', 'link')}`;

/** 판매 상태 칸 하나가 고르는 종류 · 상태 (WE04: Free · Paid · Not for sale, 그리고 품절) */
const SALE: [string, Kind, Status, (t: T) => string][] = [
  ['free:available', 'free', 'available', (t) => t('Free')],
  ['paid:available', 'paid', 'available', (t) => t('Paid')],
  ['paid:sold_out', 'paid', 'sold_out', (t) => t('Sold out')],
  ['other:not_for_sale', 'other', 'not_for_sale', (t) => t.ctx('Not for sale', 'link')],
];

/** 편집 중인 줄. id가 없으면 새 줄, saved는 저장된 모습(누른 수 · 숨김) */
export type LinkRow = { key: string; id: string | null; label: string; url: string; kind: Kind; saleStatus: Status; saved: OwnerLink | null };
export const rowsOf = (links: OwnerLink[]): LinkRow[] => links.map((l) => ({ key: l.id, id: l.id, label: l.label, url: l.url, kind: l.kind, saleStatus: l.saleStatus, saved: l }));
export const rowInput = (r: LinkRow) => ({ id: r.id, kind: r.kind, saleStatus: r.saleStatus, label: r.label, url: r.url });
export const sameRows = (a: LinkRow[], b: LinkRow[]) => JSON.stringify(a.map(rowInput)) === JSON.stringify(b.map(rowInput));
/** 이 줄이 저장될 수 없는 이유 (없으면 null) */
export const rowError = (r: LinkRow) => { const c = checkExternalLink(rowInput(r)); return c.ok ? null : c.error; };

let fresh = 0;
export function ExternalLinks({ rows, onChange, errors, onBlurRow, onAdd }: {
  rows: LinkRow[]; onChange: (rows: LinkRow[]) => void;
  /** 보여 줄 줄 오류 (key → 이유). 칸을 떠났거나 저장을 눌렀거나 서버가 돌려보낸 줄만 */ errors: Record<string, string>;
  onBlurRow: (key: string) => void; onAdd?: (key: string) => void;
}) {
  const t = useT();
  const [appealing, setAppealing] = useState<OwnerLink | null>(null);
  const s = useSortable('work-links', rows, onChange);
  const set = (key: string, p: Partial<LinkRow>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const full = rows.length >= MAX_EXTERNAL_LINKS;
  const add = () => { const key = `new-${++fresh}`; onChange([...rows, { key, id: null, label: '', url: '', kind: 'free', saleStatus: 'available', saved: null }]); onAdd?.(key); };
  return (
    <section className="lf-panel lf-stack lf-se__card" aria-label={t('Sales and download links')}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <h2 className="lf-h2">{rows.length ? t('Links · {n}', { n: rows.length }) : t('Sales and download links')}</h2>
        {rows.length > 0 && <span className="lf-se__xl-add"><Button size="sm" variant="secondary" leadingIcon={<Plus size={14} />} disabled={full} onClick={add}>{t('Add link')}</Button></span>}
      </div>
      {rows.length > 0 && (
        <ol className="lf-se__xl-rows" aria-label={t('Your links')}>
          {rows.map((r, i) => {
            const name = r.label.trim() || t('Link {n}', { n: i + 1 });
            const value = `${r.kind}:${r.saleStatus}`;
            const err = errors[r.key];
            return (
              <li key={r.key} {...s.row(i)} className="lf-se__xl-row" data-invalid={err ? true : undefined} aria-label={name}>
                <button {...s.grip(i, t('Move {name}', { name }))}><GripVertical size={16} aria-hidden /></button>
                <Field label={t('Name')}><Input value={r.label} maxLength={40} placeholder={t('Rebrickable, my store…')} onChange={(e) => set(r.key, { label: e.currentTarget.value })} /></Field>
                <Field label={t('Link')} error={err ? t(err) : undefined}>
                  <Input inputMode="url" autoComplete="url" spellCheck={false} value={r.url} placeholder="https://" data-link-url={r.key}
                    onChange={(e) => set(r.key, { url: e.currentTarget.value })} onBlur={() => onBlurRow(r.key)} />
                </Field>
                <Field label={t('Sale status')}>
                  <NativeSelect value={value} onChange={(e) => { const o = SALE.find(([v]) => v === e.currentTarget.value); if (o) set(r.key, { kind: o[1], saleStatus: o[2] }); }}>
                    {SALE.map(([v, , , label]) => <option key={v} value={v}>{label(t)}</option>)}
                    {/* 예전 편집기에서 고른 다른 조합(받기 · 품절 같은)은 그대로 둔다 */}
                    {!SALE.some(([v]) => v === value) && <option value={value}>{linkState(t, r.kind, r.saleStatus)}</option>}
                  </NativeSelect>
                </Field>
                <IconButton size="sm" variant="ghost" className="lf-se__xl-x" icon={<X size={16} />} aria-label={t.ctx('Remove {name}', 'list', { name })} onClick={() => onChange(rows.filter((x) => x.key !== r.key))} />
                {r.saved && (r.saved.hidden || r.saved.clicks > 0) && (
                  <p className="lf-caption lf-se__xl-note">
                    {r.saved.hidden ? <span className="lf-se__xl-hidden"><Tag color="warning" dot>{t('Hidden')}</Tag> {t('Hidden by Lefa — {reason}', { reason: t(r.saved.hidden.reason) })}{r.saved.hidden.message ? ` “${r.saved.hidden.message}”` : ''}
                      {' '}{r.saved.hidden.appeal === 'open' ? t('Your appeal is with us — a different person will look at it.') : r.saved.hidden.appeal === 'rejected' ? t('Your appeal was reviewed and the decision stands.')
                        : <button type="button" className="lf-link" onClick={() => setAppealing(r.saved)}>{t('Appeal')}</button>}</span>
                      : <span title={t('People who opened the link. Bots and your own clicks aren’t counted — this isn’t a sales number.')}>{t.plural(r.saved.clicks, 'click')}</span>}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {/* 휴대폰 (WEM02): 줄 아래에 넓은 Add link */}
      {rows.length > 0 && !full && <div className="lf-se__xl-addm"><Button variant="secondary" fullWidth leadingIcon={<Plus size={16} />} onClick={add}>{t('Add link')}</Button></div>}
      {/* 비었을 때 (D1 WE04empty) */}
      {rows.length === 0 && (
        <div className="lf-se__empty">
          <span className="lf-fw__icon" aria-hidden><Link2 size={18} /></span>
          <b>{t('No links yet')}</b>
          <span className="lf-caption">{t('Link to your store, Rebrickable page or anywhere else people can get the instructions. Skip it if there’s nothing to link — the page works without.')}</span>
          <Button variant="primary" leadingIcon={<Link2 size={14} />} onClick={add}>{t('Add a link')}</Button>
        </div>
      )}
      <p className="lf-caption" style={{ color: 'var(--color-text-tertiary)' }}>
        {full ? t('That’s the most a work can have ({n}). Remove one to add another.', { n: MAX_EXTERNAL_LINKS }) : t('Up to {n} links. They show on your work page in this order, and visitors are told they’re leaving Lefa.', { n: MAX_EXTERNAL_LINKS })}
      </p>
      {appealing?.hidden && <AppealDialog open onOpenChange={(o) => { if (!o) setAppealing(null); }} reason={appealing.hidden.reason} kind="link" send={(body) => appealDecision('link', appealing.id, body)} />}
    </section>
  );
}

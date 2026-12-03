import { ChevronDown, ChevronUp, Download, Link2, Pencil, ShoppingBag, X } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Button, Field, IconButton, Input, NativeSelect, Tag, useToast } from 'ultima-ds';
import { addExternalLink, removeExternalLink, reorderExternalLinks, updateExternalLink, type LinkState } from '@/actions/external-links';
import { appealDecision } from '@/actions/moderation';
import { AppealDialog } from '@/components/Moderation';
import { useConfirm } from '@/components/Confirm';
import { useRouter } from '@/lib/navigation';
import { useT, type T } from '@/lib/i18n';
import type { OwnerLink } from '@api/lib/external-links';
import { checkLinkUrl, EXTERNAL_LINK_KINDS, MAX_EXTERNAL_LINKS, SALE_STATUSES } from '@api/lib/link-policy';

// 판매 · 받기 링크 (S1 · EXT-01 ~ 03 · 06, Figma D1 Work editor › Links): 여러 곳, 이름 · 순서 · 판매 상태, 누른 수.
// 편집기가 탭으로 나뉠 때 그대로 옮겨 갈 수 있게 혼자 서는 칸이다 — 데이터는 studio-project 로더의 externalLinks
type Kind = OwnerLink['kind']; type Status = OwnerLink['saleStatus'];
const KIND: Record<Kind, string> = { free: 'Free download', paid: 'Paid', other: 'Other link' };
const STATUS: Record<Status, string> = { available: 'Available', sold_out: 'Sold out', not_for_sale: 'Not for sale' };
export const linkIcon = (k: Kind) => (k === 'free' ? Download : k === 'paid' ? ShoppingBag : Link2);
/** 종류 · 상태 한 줄 (Studio와 공개 페이지가 같은 말을 쓴다) */
export const linkState = (t: T, kind: Kind, status: Status) => kind === 'other' ? t.ctx('Not for sale', 'link') : kind === 'free' ? t('Free download')
  : status === 'available' ? t('Paid') : `${t('Paid')} · ${status === 'sold_out' ? t('Sold out') : t.ctx('Not for sale', 'link')}`;

type Draft = { kind: Kind; saleStatus: Status; label: string; url: string };
const EMPTY: Draft = { kind: 'free', saleStatus: 'available', label: '', url: '' };

export function ExternalLinks({ projectId, links }: { projectId: string; links: OwnerLink[] }) {
  const t = useT(); const { toast } = useToast(); const router = useRouter(); const ask = useConfirm();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [appealing, setAppealing] = useState<OwnerLink | null>(null);
  const run = (f: () => Promise<LinkState>, after?: () => void) => start(async () => {
    const r = await f();
    if (r?.error) { toast({ title: t(r.error), tone: 'danger' }); return; }
    if (r?.message) toast({ title: t(r.message), tone: 'success' });
    after?.(); router.refresh();
  });
  const move = (i: number, by: -1 | 1) => {
    const ids = links.map((l) => l.id); const j = i + by;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    run(() => reorderExternalLinks(projectId, ids));
  };
  const full = links.length >= MAX_EXTERNAL_LINKS;
  return (
    <section className="lf-panel lf-stack lf-se__card" aria-label={t('Sales and download links')}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
        <h2 className="lf-h2">{links.length ? t('Links · {n}', { n: links.length }) : t('Sales and download links')}</h2>
        {editing !== 'new' && links.length > 0 && <Button size="sm" variant="secondary" leadingIcon={<Link2 size={14} />} disabled={full || pending} onClick={() => setEditing('new')}>{t('Add a link')}</Button>}
      </div>
      {editing === 'new' && <LinkForm initial={EMPTY} busy={pending} submit={t('Add link')} onCancel={() => setEditing(null)}
        onSave={(d) => run(() => addExternalLink(projectId, d), () => setEditing(null))} />}
      {links.length > 0 && (
        <ul className="lf-stack lf-se__links" style={{ gap: 8 }} aria-label={t('Your links')}>
          {links.map((l, i) => {
            const Icon = linkIcon(l.kind);
            if (editing === l.id) return <li key={l.id}><LinkForm initial={l} busy={pending} submit={t('Save link')} onCancel={() => setEditing(null)} onSave={(d) => run(() => updateExternalLink(l.id, d), () => setEditing(null))} /></li>;
            return (
              <li key={l.id} className="lf-row lf-se__link" aria-label={l.label}>
                <span className="lf-se__linkicon" aria-hidden><Icon size={16} /></span>
                <span className="lf-stack lf-grow" style={{ gap: 2, minWidth: 0 }}>
                  <b className="lf-clamp1">{l.label}</b>
                  <span className="lf-caption lf-clamp1">{[l.host, linkState(t, l.kind, l.saleStatus)].join(' · ')}</span>
                  {l.hidden && <span className="lf-caption lf-se__xl-hidden">{t('Hidden by Lefa — {reason}', { reason: t(l.hidden.reason) })}{l.hidden.message ? ` “${l.hidden.message}”` : ''}
                    {' '}{l.hidden.appeal === 'open' ? t('Your appeal is with us — a different person will look at it.') : l.hidden.appeal === 'rejected' ? t('Your appeal was reviewed and the decision stands.')
                      : <button type="button" className="lf-link" onClick={() => setAppealing(l)}>{t('Appeal')}</button>}</span>}
                </span>
                {l.hidden ? <Tag color="warning" dot>{t('Hidden')}</Tag> : <span className="lf-caption lf-nowrap" title={t('People who opened the link. Bots and your own clicks aren’t counted — this isn’t a sales number.')}>{t.plural(l.clicks, 'click')}</span>}
                <span className="lf-row" style={{ gap: 0, flexWrap: 'nowrap' }}>
                  <IconButton size="sm" variant="ghost" icon={<ChevronUp size={16} />} aria-label={t('Move {name} up', { name: l.label })} disabled={pending || i === 0} onClick={() => move(i, -1)} />
                  <IconButton size="sm" variant="ghost" icon={<ChevronDown size={16} />} aria-label={t('Move {name} down', { name: l.label })} disabled={pending || i === links.length - 1} onClick={() => move(i, 1)} />
                  <IconButton size="sm" variant="ghost" icon={<Pencil size={16} />} aria-label={t('Edit {name}', { name: l.label })} disabled={pending} onClick={() => setEditing(l.id)} />
                  <IconButton size="sm" variant="ghost" icon={<X size={16} />} aria-label={t('Remove {name}', { name: l.label })} disabled={pending}
                    onClick={async () => { if (await ask(t('Remove “{name}”?', { name: l.label }))) run(() => removeExternalLink(l.id)); }} />
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {/* 비었을 때 (D1 WE04empty) */}
      {links.length === 0 && editing !== 'new' && (
        <div className="lf-se__empty">
          <span className="lf-fw__icon" aria-hidden><Link2 size={18} /></span>
          <b>{t('No links yet')}</b>
          <span className="lf-caption">{t('Link to your store, Rebrickable page or anywhere else people can get the instructions. Skip it if there’s nothing to link — the page works without.')}</span>
          <Button variant="primary" leadingIcon={<Link2 size={14} />} disabled={pending} onClick={() => setEditing('new')}>{t('Add a link')}</Button>
        </div>
      )}
      <p className="lf-caption" style={{ color: 'var(--color-text-tertiary)' }}>
        {full ? t('That’s the most a project can have ({n}). Remove one to add another.', { n: MAX_EXTERNAL_LINKS }) : t('Up to {n} links. They show on your project page in this order, and visitors are told they’re leaving Lefa.', { n: MAX_EXTERNAL_LINKS })}
      </p>
      {appealing?.hidden && <AppealDialog open onOpenChange={(o) => { if (!o) setAppealing(null); }} reason={appealing.hidden.reason} kind="link" send={(body) => appealDecision('link', appealing.id, body)} />}
    </section>
  );
}

function LinkForm({ initial, busy, submit, onSave, onCancel }: { initial: Draft; busy: boolean; submit: string; onSave: (d: Draft) => void; onCancel: () => void }) {
  const t = useT();
  const [d, setD] = useState<Draft>({ kind: initial.kind, saleStatus: initial.saleStatus, label: initial.label, url: initial.url });
  const [error, setError] = useState<string | null>(null);
  const set = (p: Partial<Draft>) => { setD((x) => ({ ...x, ...p })); if (p.url !== undefined) setError(null); };
  const save = () => { const c = checkLinkUrl(d.url); if (!c.ok) { setError(c.error); return; } onSave(d); };
  return (
    <form className="lf-stack lf-se__xl-form" style={{ gap: 12 }} aria-label={submit} onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="lf-se__xl-grid">
        <Field label={t('Type')}>
          <NativeSelect value={d.kind} onChange={(e) => { const kind = e.currentTarget.value as Kind; set({ kind, saleStatus: kind === 'other' ? 'not_for_sale' : d.kind === 'other' ? 'available' : d.saleStatus }); }}>
            {EXTERNAL_LINK_KINDS.map((k) => <option key={k} value={k}>{t(KIND[k])}</option>)}
          </NativeSelect>
        </Field>
        {d.kind !== 'other' && (
          <Field label={t('Status')}>
            <NativeSelect value={d.saleStatus} onChange={(e) => set({ saleStatus: e.currentTarget.value as Status })}>
              {SALE_STATUSES.map((s) => <option key={s} value={s}>{t.ctx(STATUS[s], 'link')}</option>)}
            </NativeSelect>
          </Field>
        )}
        <Field label={t('Name')} optional helper={t('Shown on the button, like “Gumroad” or “Rebrickable”')}>
          <Input value={d.label} maxLength={40} onChange={(e) => set({ label: e.currentTarget.value })} />
        </Field>
      </div>
      <Field label={t('Link')} error={error ? t(error) : undefined}>
        <Input inputMode="url" autoComplete="url" spellCheck={false} value={d.url} onChange={(e) => set({ url: e.currentTarget.value })} placeholder="https://" leadingIcon={<Link2 size={16} />} />
      </Field>
      <div className="lf-row" style={{ gap: 8 }}>
        <Button type="submit" variant="primary" size="sm" loading={busy} disabled={!d.url.trim()}>{submit}</Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>{t('Cancel')}</Button>
      </div>
    </form>
  );
}

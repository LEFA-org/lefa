import { GripVertical, ImageIcon, Plus, Search, X } from 'lucide-react';
import { useRef, useState, type DragEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { Button, Checkbox, Dialog, Field, IconButton, Input, NativeSelect, SegmentedControl, Tag } from 'ultima-ds';
import { CollectionDialog } from '@/components/Collections';
import { CreatorAvatar } from '@/components/CreatorChip';
import { KIND, ProfileLinkList } from '@/components/ProfileLinks';
import { useT } from '@/lib/i18n';
import { checkLinkUrl, MAX_PROFILE_LINKS, PROFILE_KINDS } from '@api/lib/link-policy';
import type { CollectionSummary } from '@api/lib/collections';
import type { WorkState } from '@api/loaders/studio-portfolio';
import type { Tone } from '@api/lib/view';
import type { ProfileLink } from '@lefa/db';

// Studio › Portfolio의 칸들 (Figma PF01 · PF02 · PFM01 · PFM02). 저장은 화면(routes/studio-portfolio)이 한 번에 한다

export type Work = { id: string; title: string; category: string; coverUrl: string | null; state: WorkState };
export type LinkRow = ProfileLink & { key: number };
export const MAX_FEATURED = 3;

/**
 * 줄 순서 바꾸기: 손잡이를 끌어 다른 줄에 놓거나(마우스), 손잡이를 누른 채 움직이거나(터치), 손잡이에 포커스하고 ↑ ↓ (← →).
 * 줄 전체를 늘 draggable로 두면 안의 입력 칸에서 글자를 고르기 어려워서 손잡이를 누를 때만 끌 수 있게 한다
 */
export function useSortable<T>(group: string, items: T[], onChange: (next: T[]) => void) {
  const from = useRef<number | null>(null); const touch = useRef<number | null>(null);
  const [armed, setArmed] = useState<number | null>(null);
  const move = (i: number, j: number) => {
    if (j < 0 || j >= items.length || i === j) return;
    const c = [...items]; const [x] = c.splice(i, 1); c.splice(j, 0, x!); onChange(c);
  };
  const end = () => { from.current = null; setArmed(null); };
  return {
    row: (i: number) => ({
      'data-sort': group, 'data-index': i, draggable: armed === i,
      onDragStart: (e: DragEvent) => { from.current = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); },
      onDragOver: (e: DragEvent) => { if (from.current !== null) e.preventDefault(); },
      onDrop: (e: DragEvent) => { if (from.current === null) return; e.preventDefault(); move(from.current, i); end(); },
      onDragEnd: end,
    }),
    grip: (i: number, label: string) => ({
      type: 'button' as const, className: 'lf-pf-grip', 'aria-label': label, title: label,
      onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
        if (e.pointerType !== 'touch') { setArmed(i); return; }
        e.currentTarget.setPointerCapture(e.pointerId); touch.current = i;
      },
      onPointerMove: (e: PointerEvent) => {
        if (touch.current === null) return;
        const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(`[data-sort="${group}"]`);
        const j = over ? Number(over.dataset.index) : NaN;
        if (Number.isInteger(j) && j !== touch.current) { move(touch.current, j); touch.current = j; }
      },
      onPointerUp: () => { touch.current = null; if (from.current === null) setArmed(null); },
      onPointerCancel: () => { touch.current = null; },
      onKeyDown: (e: KeyboardEvent) => {
        const d = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : 0;
        if (d) { e.preventDefault(); move(i, i + d); }
      },
    }),
  };
}

const Thumb = ({ src, className = 'lf-pf-thumb' }: { src: string | null; className?: string }) =>
  <span className={className}>{src ? <img src={src} alt="" /> : <ImageIcon size={16} aria-hidden />}</span>;

// ── 링크 (PF01 · PFM02): 종류 · 이름 · 주소, 끌어서 순서. 주소 규칙은 lib/link-policy (서버가 같은 규칙으로 다시 본다)

export function LinksEditor({ rows, onChange, errors, onErrors, nextKey }: { rows: LinkRow[]; onChange: (r: LinkRow[]) => void; errors: Record<number, string>; onErrors: (e: Record<number, string>) => void; nextKey: () => number }) {
  const t = useT();
  const s = useSortable('links', rows, onChange);
  const set = (key: number, p: Partial<ProfileLink>) => { onChange(rows.map((x) => (x.key === key ? { ...x, ...p } : x))); if (p.url !== undefined && errors[key]) onErrors({ ...errors, [key]: '' }); };
  const check = (key: number, url: string) => { const c = url.trim() ? checkLinkUrl(url) : null; onErrors({ ...errors, [key]: c && !c.ok ? c.error : '' }); };
  return (
    <section className="lf-panel lf-pf-card" aria-labelledby="pf-links" data-pf-view="links">
      <div className="lf-row lf-row--between" style={{ alignItems: 'flex-start' }}>
        <div className="lf-stack" style={{ gap: 2 }}>
          <h2 id="pf-links" className="lf-pf-card__title">{t('Links · {n} of {max}', { n: rows.length, max: MAX_PROFILE_LINKS })}</h2>
          <p className="lf-caption">{t('Shown on your profile in this order. https only.')}</p>
        </div>
        <Button size="sm" variant="secondary" leadingIcon={<Plus size={14} />} disabled={rows.length >= MAX_PROFILE_LINKS} onClick={() => onChange([...rows, { kind: 'website', label: '', url: '', key: nextKey() }])}>{t('Add link')}</Button>
      </div>
      {rows.length === 0 && <p className="lf-caption">{t('No links yet. Add your website, shop or social pages.')}</p>}
      <ol className="lf-pf-links" aria-label={t('Your profile links')}>
        {rows.map((r, i) => (
          <li key={r.key} {...s.row(i)} className="lf-pf-link" data-invalid={errors[r.key] ? true : undefined} aria-label={t('Link {n}', { n: i + 1 })}>
            <button {...s.grip(i, t('Move link {n}', { n: i + 1 }))}><GripVertical size={16} aria-hidden /></button>
            <Field label={t('Kind')}><NativeSelect value={r.kind} onChange={(e) => set(r.key, { kind: e.currentTarget.value as ProfileLink['kind'] })}>
              {PROFILE_KINDS.map((k) => <option key={k} value={k}>{t(KIND[k])}</option>)}
            </NativeSelect></Field>
            <Field label={t('Label')}><Input value={r.label} maxLength={40} placeholder={t('My shop')} onChange={(e) => set(r.key, { label: e.currentTarget.value })} /></Field>
            <Field label={t('Link')} error={errors[r.key] ? t(errors[r.key]!) : undefined}>
              <Input inputMode="url" autoComplete="url" spellCheck={false} value={r.url} placeholder="https://" onChange={(e) => set(r.key, { url: e.currentTarget.value })} onBlur={(e) => check(r.key, e.currentTarget.value)} />
            </Field>
            <IconButton size="sm" variant="ghost" className="lf-pf-link__x" icon={<X size={16} />} aria-label={t('Remove link {n}', { n: i + 1 })} onClick={() => onChange(rows.filter((y) => y.key !== r.key))} />
          </li>
        ))}
      </ol>
    </section>
  );
}

// ── 대표 작품 (PF01 · PF02): 목록에 공개한 내 작품 중 3개까지, 끌어서 순서

// 링크 공개(unlisted)는 Studio의 다른 곳과 같은 이름 'Link-only'로
const STATE_LABEL: Record<WorkState, string> = { public: 'Public', draft: 'Draft', unlisted: 'Link-only', private: 'Private' };
const STATE_NOTE: Record<Exclude<WorkState, 'public'>, string> = { draft: 'Publish it first', unlisted: 'Link-only works aren’t shown on your profile', private: 'Only you can see it' };

export function FeaturedEditor({ works, featured, onChange }: { works: Work[]; featured: string[]; onChange: (ids: string[]) => void }) {
  const t = useT(); const [picking, setPicking] = useState(false);
  const byId = new Map(works.map((w) => [w.id, w]));
  const s = useSortable('featured', featured, onChange);
  const canPick = works.some((w) => w.state === 'public');
  return (
    <section className="lf-panel lf-pf-card" aria-labelledby="pf-featured" data-pf-view="links">
      <div className="lf-stack" style={{ gap: 2 }}>
        <h2 id="pf-featured" className="lf-pf-card__title">{t('Featured works · {n} of {max}', { n: featured.length, max: MAX_FEATURED })}</h2>
        <p className="lf-caption">{t('Shown first on your profile. Only public works can be featured.')}</p>
      </div>
      <ol className="lf-pf-featured" aria-label={t('Featured works')}>
        {featured.map((id, i) => {
          const w = byId.get(id); if (!w) return null;
          return (
            <li key={id} {...s.row(i)} className="lf-pf-feat" aria-label={w.title}>
              <Thumb src={w.coverUrl} className="lf-pf-feat__img" />
              <div className="lf-row" style={{ gap: 4, alignItems: 'flex-start' }}>
                <button {...s.grip(i, t('Move {title}', { title: w.title }))}><GripVertical size={14} aria-hidden /></button>
                <span className="lf-grow lf-stack" style={{ gap: 0, minWidth: 0 }}><b className="lf-clamp1 lf-pf-name">{w.title}</b>{w.category && <span className="lf-caption lf-clamp1">{t(w.category)}</span>}</span>
                <IconButton size="sm" variant="ghost" icon={<X size={14} />} aria-label={t('Remove {title} from featured', { title: w.title })} onClick={() => onChange(featured.filter((x) => x !== id))} />
              </div>
            </li>
          );
        })}
        {featured.length < MAX_FEATURED && (
          <li className="lf-pf-feat lf-pf-feat--add">
            <button type="button" className="lf-pf-pick" onClick={() => setPicking(true)} disabled={!canPick}><Plus size={18} aria-hidden /><span>{t('Pick a work')}</span></button>
          </li>
        )}
      </ol>
      {!canPick && <p className="lf-caption">{t('Publish a work to feature it on your profile.')}</p>}
      {picking && <PickWorkDialog works={works} initial={featured} onDone={(ids) => { onChange(ids); setPicking(false); }} onCancel={() => setPicking(false)} />}
    </section>
  );
}

/** PF02: 내 작품 전부를 보여 주고, 공개한 것만 고를 수 있다. 고른 순서를 지키고 새로 고른 것은 뒤에 */
function PickWorkDialog({ works, initial, onDone, onCancel }: { works: Work[]; initial: string[]; onDone: (ids: string[]) => void; onCancel: () => void }) {
  const t = useT(); const [picked, setPicked] = useState(initial); const [q, setQ] = useState('');
  const shown = works.filter((w) => !q.trim() || w.title.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (id: string, on: boolean) => setPicked((x) => (on ? (x.length >= MAX_FEATURED || x.includes(id) ? x : [...x, id]) : x.filter((y) => y !== id)));
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onCancel(); }} size="md" className="lf-pf-pickdlg" title={t('Pick a featured work')}
      description={t('Only public works can be featured. {n} of {max} picked.', { n: picked.length, max: MAX_FEATURED })}
      footer={<><Button variant="ghost" onClick={onCancel}>{t('Cancel')}</Button><Button variant="primary" onClick={() => onDone(picked)}>{t('Done')}</Button></>}>
      <div className="lf-stack" style={{ gap: 10 }}>
        <Input value={q} onChange={(e) => setQ(e.currentTarget.value)} placeholder={t('Search your works')} aria-label={t('Search your works')} leadingIcon={<Search size={14} aria-hidden />} />
        <ul className="lf-pf-picklist" aria-label={t('Your works')}>
          {shown.map((w) => {
            const on = picked.includes(w.id); const ok = w.state === 'public';
            return (
              <li key={w.id} className="lf-pf-pickrow" data-on={on || undefined} data-off={!ok || undefined}>
                <Checkbox label={<span className="lf-row" style={{ gap: 10, minWidth: 0 }}><Thumb src={w.coverUrl} /><span className="lf-stack" style={{ gap: 0, minWidth: 0 }}><b className="lf-clamp1 lf-pf-name">{w.title}</b><span className="lf-caption lf-clamp1">{ok ? t(w.category) : t(STATE_NOTE[w.state as Exclude<WorkState, 'public'>])}</span></span></span>}
                  checked={on} disabled={!ok || (!on && picked.length >= MAX_FEATURED)} onChange={(e) => toggle(w.id, e.currentTarget.checked)} />
                <Tag color={ok ? 'success' : 'neutral'}>{t(STATE_LABEL[w.state])}</Tag>
              </li>
            );
          })}
          {!shown.length && <li className="lf-caption">{q ? t('No works match “{q}”.', { q }) : t('You haven’t made any works yet.')}</li>}
        </ul>
      </div>
    </Dialog>
  );
}

// ── 작품 순서 (PF01): 최신순 또는 직접. 고정한 작품은 늘 앞에 — 이 목록에는 나머지 공개 작품만

export function WorksOrder({ works, sort, onSort, order, onOrder }: { works: Work[]; sort: 'recent' | 'custom'; onSort: (s: 'recent' | 'custom') => void; order: string[]; onOrder: (ids: string[]) => void }) {
  const t = useT();
  const byId = new Map(works.map((w) => [w.id, w]));
  const s = useSortable('works', order, onOrder);
  const list = sort === 'custom' ? order : [...order].sort((a, b) => works.findIndex((w) => w.id === a) - works.findIndex((w) => w.id === b));
  return (
    <section className="lf-panel lf-pf-card" aria-labelledby="pf-order" data-pf-view="main">
      <div className="lf-stack" style={{ gap: 2 }}>
        <h2 id="pf-order" className="lf-pf-card__title">{t('Order of works')}</h2>
        <p className="lf-caption">{t('Featured works always come first. The rest follow this order.')}</p>
      </div>
      <div><SegmentedControl aria-label={t('Order of works')} size="sm" value={sort} onValueChange={(v) => onSort(v as 'recent' | 'custom')} options={[{ value: 'recent', label: t('Newest first') }, { value: 'custom', label: t('Custom') }]} /></div>
      {list.length === 0 ? <p className="lf-caption">{t('Other public works show up here.')}</p> : (
        <ol className="lf-pf-rows" aria-label={t('Works in order')}>
          {list.map((id, i) => {
            const w = byId.get(id)!;
            return (
              <li key={id} {...(sort === 'custom' ? s.row(i) : {})} className="lf-pf-row" aria-label={w.title}>
                {sort === 'custom' && <button {...s.grip(i, t('Move {title}', { title: w.title }))}><GripVertical size={16} aria-hidden /></button>}
                <Thumb src={w.coverUrl} />
                <span className="lf-stack" style={{ gap: 0, minWidth: 0 }}><b className="lf-clamp1 lf-pf-name">{w.title}</b>{w.category && <span className="lf-caption lf-clamp1">{t(w.category)}</span>}</span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

// ── 컬렉션 (PF01): 프로필에 보이는 순서. 고치기 · 새로 만들기는 바로 저장된다 (Collections의 대화상자)

export function CollectionsOrder({ list, onOrder }: { list: CollectionSummary[]; onOrder: (ids: string[]) => void }) {
  const t = useT(); const [creating, setCreating] = useState(false); const [editing, setEditing] = useState<CollectionSummary | null>(null);
  const s = useSortable('collections', list, (next) => onOrder(next.map((c) => c.id)));
  return (
    <section className="lf-panel lf-pf-card" aria-labelledby="pf-collections" data-pf-view="main">
      <div className="lf-row lf-row--between">
        <h2 id="pf-collections" className="lf-pf-card__title">{t('Collections · {n}', { n: list.length })}</h2>
        <Button size="sm" variant="secondary" leadingIcon={<Plus size={14} />} onClick={() => setCreating(true)}>{t('New collection')}</Button>
      </div>
      {list.length === 0 ? <p className="lf-caption">{t('Group works you saved into collections. Public ones show on your profile.')}</p> : (
        <ol className="lf-pf-rows" aria-label={t('Collections in order')}>
          {list.map((c, i) => (
            <li key={c.id} {...s.row(i)} className="lf-pf-row" aria-label={c.name}>
              <button {...s.grip(i, t('Move {title}', { title: c.name }))}><GripVertical size={16} aria-hidden /></button>
              <span className="lf-grow lf-stack" style={{ gap: 0, minWidth: 0 }}><b className="lf-clamp1 lf-pf-name">{c.name}</b><span className="lf-caption">{t.plural(c.count, 'work')}</span></span>
              <Tag color="neutral">{c.visibility === 'public' ? t('Public') : t('Private')}</Tag>
              <Button size="sm" variant="ghost" aria-label={t('Edit {title}', { title: c.name })} onClick={() => setEditing(c)}>{t('Edit')}</Button>
            </li>
          ))}
        </ol>
      )}
      <CollectionDialog open={creating} onOpenChange={setCreating} />
      {editing && <CollectionDialog key={editing.id} open onOpenChange={(o) => { if (!o) setEditing(null); }} edit={editing} />}
    </section>
  );
}

// ── 공개 미리보기 (PF01 오른쪽 · PFM01 위): 공개 프로필 머리와 같은 것 — 배너 · 사진 · 이름 · 핸들 · 나라 · 소개 · 링크 · 대표 작품

export function PortfolioPreview({ me, name, handle, country, bio, avatarUrl, banner, links, featured }: {
  me: { id: string; tone: Tone }; name: string; handle: string; country: string; bio: string; avatarUrl: string | null; banner: string | null; links: ProfileLink[]; featured: Work[];
}) {
  const t = useT();
  const place = country ? new Intl.DisplayNames([t.locale], { type: 'region' }).of(country) : '';
  return (
    <div className="lf-pf-preview" aria-label={t('Public preview')} role="region">
      <div className="lf-pf-preview__banner" data-empty={!banner || undefined}>{banner && <img src={banner} alt="" />}</div>
      <div className="lf-stack lf-pf-preview__body">
        <div className="lf-row" style={{ gap: 12, minWidth: 0 }}>
          <CreatorAvatar c={{ id: me.id, tone: me.tone, handle: handle || null, displayName: name || '?', avatarUrl }} size="lg" />
          <div className="lf-stack" style={{ gap: 2, minWidth: 0 }}>
            <b className="lf-pf-preview__name lf-clamp1">{name}</b>
            <span className="lf-caption lf-clamp1">{[handle && `@${handle}`, place].filter(Boolean).join(' · ')}</span>
          </div>
        </div>
        {bio && <p className="lf-pf-preview__bio">{bio}</p>}
        <ProfileLinkList userId={me.id} links={links} />
        {featured.length > 0 && <div className="lf-pf-preview__works">{featured.map((w) => <Thumb key={w.id} src={w.coverUrl} className="lf-pf-preview__work" />)}</div>}
      </div>
    </div>
  );
}

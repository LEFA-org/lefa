import { ArrowDown, ArrowUp, EyeOff, ImageIcon, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { Button, Checkbox, Dialog, Field, IconButton, Input, Tag } from 'ultima-ds';
import { useT, type T } from '@/lib/i18n';
import type { MyWork } from '@api/lib/creator-works';

// 시리즈(A04) · 전시(X02)의 작품 고르기와 순서: 위 · 아래 단추, 빼기, 작품마다 한 줄 글. 빼도 작품은 지워지지 않는다

export type Picked = { id: string; note: string };

export const workMeta = (t: T, w: { year: number | null; has3d: boolean }) => [w.year ? String(w.year) : '', w.has3d ? t('3D model') : ''].filter(Boolean).join(' · ');

export const Thumb = ({ src, className = 'lf-cs-thumb' }: { src: string | null; className?: string }) =>
  <span className={className}>{src ? <img src={src} alt="" /> : <ImageIcon size={18} aria-hidden />}</span>;

export function OrderedWorks({ works, value, onChange, noteLabel, notePlaceholder, noteMax, max, titleId, title, hint, readyNote }: {
  works: MyWork[]; value: Picked[]; onChange: (v: Picked[]) => void; noteLabel: string; notePlaceholder?: string; noteMax: number; max: number;
  titleId: string; title: string; hint: string; readyNote?: string;
}) {
  const t = useT(); const [picking, setPicking] = useState(false);
  const byId = new Map(works.map((w) => [w.id, w]));
  const rows = value.flatMap((v) => { const w = byId.get(v.id); return w ? [{ ...v, w }] : []; });
  const move = (i: number, d: -1 | 1) => { const c = [...value]; [c[i], c[i + d]] = [c[i + d]!, c[i]!]; onChange(c); };
  return (
    <section className="lf-cs-works" aria-labelledby={titleId}>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 8 }}>
        <h2 id={titleId} className="lf-cs-h2">{title}</h2>
        <Button variant="secondary" leadingIcon={<Plus size={16} />} onClick={() => setPicking(true)}>{t('Add works')}</Button>
      </div>
      <p className="lf-caption">{hint}</p>
      {!rows.length && <p className="lf-caption lf-cs-empty">{t('No works here yet.')}</p>}
      <ol className="lf-cs-rows">
        {rows.map((r, i) => (
          <li key={r.id} className="lf-cs-row" data-hidden={!r.w.public || undefined} aria-label={r.w.title}>
            <Thumb src={r.w.coverUrl} />
            <div className="lf-cs-row__name">
              <b className="lf-clamp1">{i + 1}. {r.w.title}</b>
              <span className="lf-caption">{readyNote && r.w.public ? readyNote : workMeta(t, r.w)}</span>
            </div>
            <div className="lf-cs-row__tools">
              <IconButton variant="ghost" icon={<ArrowUp size={18} />} aria-label={t('Move {title} up', { title: r.w.title })} disabled={i === 0} onClick={() => move(i, -1)} />
              <IconButton variant="ghost" icon={<ArrowDown size={18} />} aria-label={t('Move {title} down', { title: r.w.title })} disabled={i === rows.length - 1} onClick={() => move(i, 1)} />
              <IconButton variant="ghost" icon={<X size={18} />} aria-label={t('Take {title} out', { title: r.w.title })} onClick={() => onChange(value.filter((v) => v.id !== r.id))} />
            </div>
            {!r.w.public && <p className="lf-cs-row__warn"><EyeOff size={16} aria-hidden />{t('This work isn’t public. Visitors skip it and it isn’t counted.')}</p>}
            {r.w.public && (
              <div className="lf-cs-row__note">
                <Field label={noteLabel}><Input value={r.note} maxLength={noteMax} placeholder={notePlaceholder} onChange={(e) => { const note = e.currentTarget.value; onChange(value.map((v) => (v.id === r.id ? { ...v, note } : v))); }} /></Field>
              </div>
            )}
          </li>
        ))}
      </ol>
      {picking && <WorkPicker works={works} value={value} max={max} onClose={() => setPicking(false)} onPick={(ids) => {
        // 남긴 것은 순서 · 글 그대로, 새로 고른 것은 뒤에
        onChange([...value.filter((v) => ids.includes(v.id)), ...ids.filter((id) => !value.some((v) => v.id === id)).map((id) => ({ id, note: '' }))]);
        setPicking(false);
      }} />}
    </section>
  );
}

function WorkPicker({ works, value, max, onClose, onPick }: { works: MyWork[]; value: Picked[]; max: number; onClose: () => void; onPick: (ids: string[]) => void }) {
  const t = useT(); const [ids, setIds] = useState(() => value.map((v) => v.id));
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }} size="md" title={t('Pick works')} description={t('Only your own works. Works that aren’t public are skipped for visitors.')}
      footer={<><Button variant="ghost" onClick={onClose}>{t('Cancel')}</Button><Button variant="primary" onClick={() => onPick(ids)}>{t('Done')}</Button></>}>
      {!works.length && <p className="lf-caption">{t('You have no works yet.')}</p>}
      <ul className="lf-cs-pick">
        {works.map((w) => {
          const on = ids.includes(w.id);
          return (
            <li key={w.id}>
              <Checkbox checked={on} disabled={!on && ids.length >= max} onChange={() => setIds(on ? ids.filter((x) => x !== w.id) : [...ids, w.id])}
                label={<span className="lf-cs-pick__label"><Thumb src={w.coverUrl} /><span className="lf-clamp1">{w.title}</span>{!w.public && <Tag color="neutral">{t('Not public')}</Tag>}</span>} />
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}

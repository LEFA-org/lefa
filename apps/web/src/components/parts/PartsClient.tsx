import { ListPlus, Plus, Trash2, Upload } from 'lucide-react';
import { useRouter } from '@/lib/navigation';
import { startTransition, useActionState, useEffect, useRef, useState, useTransition, type FormEvent } from 'react';
import { Alert, Button, Checkbox, Dialog, Field, IconButton, Input, NativeSelect, NumberStepper, SegmentedControl, Tag, Textarea, useToast } from 'ultima-ds';
import { addPart, addToWanted, confirmPart, importParts, setPartQty, type PartsState } from '@/actions/parts';
import type { InventoryRow } from '@api/lib/queries/parts';
import { useT } from '@/lib/i18n';
import { checkNote } from '@/lib/parts-check-note';
import { wantedName } from '@/lib/wanted-name';

function useDone(state: PartsState, close: () => void) {
  const { toast } = useToast(); const router = useRouter();
  useEffect(() => { if (state?.ok) { if (state.message) toast({ title: state.message, tone: 'success' }); close(); router.refresh(); } }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** 파일 고르기: 브라우저 기본 모양(영어 "Choose File") 대신 다른 단추와 같은 모양. id · aria는 Field가 붙인다 */
function FilePick({ name, accept, ...field }: { name: string; accept: string; id?: string; invalid?: boolean; 'aria-describedby'?: string }) {
  const input = useRef<HTMLInputElement>(null); const [picked, setPicked] = useState(''); const t = useT();
  return (
    <div className="lf-row" style={{ gap: 10, minWidth: 0 }}>
      <input ref={input} id={field.id} type="file" name={name} accept={accept} hidden onChange={(e) => setPicked(e.target.files?.[0]?.name ?? '')} />
      <Button type="button" variant="secondary" leadingIcon={<Upload size={16} />} aria-describedby={field['aria-describedby']} onClick={() => input.current?.click()}>{t('Choose a file')}</Button>
      <span className="lf-caption lf-clamp1" aria-live="polite">{picked || t('No file chosen')}</span>
    </div>
  );
}

export function ImportParts() {
  const [open, setOpen] = useState(false); const [format, setFormat] = useState<'bricklink' | 'rebrickable'>('bricklink');
  const [state, action, pending] = useActionState(importParts, undefined); useDone(state, () => setOpen(false)); const t = useT();
  // 직접 보낸다 — 폼 액션이 끝나면 React가 폼을 비워서, "다시 가져오기"를 고를 때 파일을 다시 골라야 하게 된다
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); };
  return (<>
    <Button variant="primary" leadingIcon={<Upload size={16} />} onClick={() => setOpen(true)}>{t('Import')}</Button>
    <Dialog open={open} onOpenChange={setOpen} title={t('Import parts')} description={t('Add a list you already have. Parts we can’t match for sure are marked “Needs a check” and don’t count until you confirm them.')} size="md">
      <form onSubmit={submit} className="lf-stack" style={{ gap: 14 }}>
        {state?.error && <Alert tone={state.duplicate ? 'warning' : 'danger'} title={state.duplicate ? t('You imported this list before') : state.error}>{state.duplicate ? state.error : null}</Alert>}
        {state?.duplicate && <Checkbox name="again" label={t('Import it again anyway')} />}
        <SegmentedControl aria-label={t('Format')} value={format} onValueChange={(v) => setFormat(v as typeof format)} options={[{ value: 'bricklink', label: 'BrickLink XML' }, { value: 'rebrickable', label: 'Rebrickable CSV' }]} />
        <input type="hidden" name="format" value={format} />
        <Field label={t('File')} helper={format === 'bricklink' ? t('A Wanted List or store inventory exported from BrickLink (.xml).') : t('A parts list CSV from Rebrickable with Part, Color and Quantity columns.')}>
          <FilePick name="file" accept={format === 'bricklink' ? '.xml,text/xml' : '.csv,text/csv'} />
        </Field>
        <Field label={t('Or paste it')} optional><Textarea name="text" rows={4} placeholder={format === 'bricklink' ? '<INVENTORY><ITEM>…</ITEM></INVENTORY>' : 'Part,Color,Quantity'} /></Field>
        <div className="lf-row" style={{ justifyContent: 'flex-end', gap: 8 }}><Button variant="ghost" onClick={() => setOpen(false)}>{t('Cancel')}</Button><Button type="submit" variant="primary" loading={pending}>{t('Import')}</Button></div>
      </form>
    </Dialog>
  </>);
}

export function AddPart({ colors, part, label = 'Add a part', variant = 'secondary' }: { colors: { code: number; name: string }[]; part?: string; label?: string; variant?: 'primary' | 'secondary' }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(addPart, undefined); useDone(state, () => setOpen(false)); const t = useT();
  return (<>
    <Button variant={variant} leadingIcon={<Plus size={16} />} onClick={() => setOpen(true)}>{t(label)}</Button>
    <Dialog open={open} onOpenChange={setOpen} title={part ? t('Add #{part} to My parts', { part }) : t('Add a part')}>
      <form action={action} className="lf-stack" style={{ gap: 14 }}>
        {state?.error && <Alert tone="danger" title={state.error} />}
        {part ? <input type="hidden" name="part" value={part} /> : <Field label={t('Part number')} helper={t('LDraw or BrickLink number, e.g. 3004')}><Input name="part" required autoComplete="off" /></Field>}
        <Field label={t('Colour')}><NativeSelect name="color" defaultValue="" required><option value="" disabled>{t('Choose…')}</option>{colors.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</NativeSelect></Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label={t('Quantity')}><Input name="qty" type="number" min={1} defaultValue={1} required /></Field>
          <Field label={t('Condition')}><NativeSelect name="condition" defaultValue="new"><option value="new">{t.ctx('New', 'condition')}</option><option value="used">{t('Used')}</option></NativeSelect></Field>
        </div>
        <div className="lf-row" style={{ justifyContent: 'flex-end', gap: 8 }}><Button variant="ghost" onClick={() => setOpen(false)}>{t('Cancel')}</Button><Button type="submit" variant="primary" loading={pending}>{t('Add')}</Button></div>
      </form>
    </Dialog>
  </>);
}

const SOURCE: Record<string, string> = { bricklink: 'BrickLink import', rebrickable: 'Rebrickable import', project: 'Built', manual: 'Added by hand', wanted: 'Wanted List' };

export function InventoryTable({ rows }: { rows: InventoryRow[] }) {
  const router = useRouter(); const { toast } = useToast(); const [pending, start] = useTransition();
  // 수량은 누를 때마다가 아니라 멈춘 뒤 한 번 저장한다
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const later = (id: string, fn: () => void) => { clearTimeout(timers.current.get(id)); timers.current.set(id, setTimeout(fn, 600)); };
  const run = (fn: () => Promise<PartsState>) => start(async () => { const r = await fn(); if (r?.error) toast({ title: r.error, tone: 'danger' }); else if (r?.message) toast({ title: r.message, tone: 'success' }); router.refresh(); });
  const t = useT();
  return (
    <table className="lf-table lf-inv lf-inv--mine" aria-busy={pending || undefined}>
      <thead><tr><th>{t('Part')}</th><th>{t('Colour')}</th><th>{t('Quantity')}</th><th>{t.ctx('From', 'source')}</th><th><span className="lf-visually-hidden">{t('Actions')}</span></th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} data-check={r.needsCheck ? '' : undefined}>
            <td>{r.known ? <a href={`/parts/${encodeURIComponent(r.part)}`} className="lf-partname">{r.name}</a> : <div style={{ fontWeight: 500 }}>{r.name}</div>}<div className="lf-caption">#{r.part} · {r.condition === 'used' ? t('Used') : t.ctx('New', 'condition')}{r.needsCheck && <> · <span style={{ color: 'var(--color-feedback-warning)' }}>{checkNote(t, r.needsCheck)}</span></>}</div></td>
            <td className="lf-nowrap"><span className="lf-row" style={{ gap: 8 }}><span className="lf-swatch lf-swatch--sm" style={{ background: r.rgb }} />{r.colorName}</span></td>
            <td><NumberStepper aria-label={t('Quantity of {name}', { name: r.name })} defaultValue={r.qty} min={0} max={100000} width={112} onChange={(n) => later(r.id, () => { if (n !== r.qty) run(() => setPartQty(r.id, n)); })} /></td>
            <td>{r.needsCheck ? <Tag color="warning" dot>{t('Needs a check')}</Tag> : <span className="lf-caption">{SOURCE[r.source] ? t.ctx(SOURCE[r.source]!, 'source') : r.source}{r.sourceRef && r.source !== 'bricklink' && r.source !== 'rebrickable' ? ` · ${r.sourceRef}` : ''}</span>}</td>
            <td className="lf-num"><span className="lf-row" style={{ gap: 4, justifyContent: 'flex-end' }}>
              {r.needsCheck && r.color !== 16 && r.candidates.map((c) => <Button key={c} size="sm" variant="secondary" onClick={() => run(() => confirmPart(r.id, c))}>{t('It’s #{part}', { part: c })}</Button>)}
              {r.needsCheck && r.color !== 16 && !r.candidates.length && r.known && <Button size="sm" variant="secondary" onClick={() => run(() => confirmPart(r.id, null))}>{t('It’s #{part}', { part: r.part })}</Button>}
              <IconButton aria-label={t.ctx('Remove {name}', 'inventory', { name: r.name })} size="sm" icon={<Trash2 size={16} />} onClick={() => run(() => setPartQty(r.id, 0))} />
            </span></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function AddToWanted({ part, colors, lists }: { part: string; colors: { code: number; name: string }[]; lists: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(addToWanted, undefined); useDone(state, () => setOpen(false)); const t = useT();
  return (<>
    <Button variant="secondary" leadingIcon={<ListPlus size={16} />} onClick={() => setOpen(true)}>{t('Add to Wanted List')}</Button>
    <Dialog open={open} onOpenChange={setOpen} title={t('Add #{part} to a Wanted List', { part })}>
      <form action={action} className="lf-stack" style={{ gap: 14 }}>
        {state?.error && <Alert tone="danger" title={state.error} />}
        <input type="hidden" name="part" value={part} />
        <Field label={t('Colour')}><NativeSelect name="color" defaultValue="" required><option value="" disabled>{t('Choose…')}</option>{colors.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</NativeSelect></Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label={t('Quantity')}><Input name="qty" type="number" min={1} defaultValue={1} required /></Field>
          <Field label={t('List')}><NativeSelect name="list" defaultValue={lists[0]?.id ?? ''}>{lists.map((l) => <option key={l.id} value={l.id}>{wantedName(t, l.name)}</option>)}<option value="">{t('New list')}</option></NativeSelect></Field>
        </div>
        <div className="lf-row" style={{ justifyContent: 'flex-end', gap: 8 }}><Button variant="ghost" onClick={() => setOpen(false)}>{t('Cancel')}</Button><Button type="submit" variant="primary" loading={pending}>{t('Add')}</Button></div>
      </form>
    </Dialog>
  </>);
}

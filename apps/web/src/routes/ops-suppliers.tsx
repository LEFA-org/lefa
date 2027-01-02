import { ChevronDown, Plus } from 'lucide-react';
import { useState, useTransition } from 'react';
import { useLoaderData } from 'react-router';
import { addSupplier, importOffers, setSupplierStatus } from '@/actions/commerce';
import { CommerceForm } from '@/components/commerce/Form';
import { ActionButton } from '@/components/studio/ActionButton';
import { apiClientLoader, type Loaded } from '@/lib/api';
import { title } from '@/lib/meta';
import { Alert, Button, Dialog, Dropzone, EmptyState, Field, FileChip, Input, Tag, Textarea, useToast } from '@/ui';
import { timeAgo } from '@api/lib/view';
import type { load } from '@api/loaders/ops-suppliers';
import '@/styles/ops-pages.css';

export const clientLoader = apiClientLoader<typeof load>('ops-suppliers');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => title('Suppliers · Ops');

type Row = Loaded<typeof load>['list'][number];

export default function OpsSuppliers() {
  const { list } = useLoaderData<typeof clientLoader>();
  const [open, setOpen] = useState<string | null>(list[0]?.s.id ?? null);
  const [adding, setAdding] = useState(false);
  return (
    <div className="lf-stack" style={{ gap: 16 }}>
      <div className="lf-row lf-row--between" style={{ gap: 16, alignItems: 'flex-start' }}>
        <p className="ops-meta lf-cm-intro" style={{ maxWidth: 720 }}>Only confirmed offers that are still valid are used for quotes. Import a supplier’s stock as CSV: <code className="lf-code">sku, part, color, condition, qty, cost_krw, lead_days, valid_hours</code> — LDraw part numbers and colour codes.</p>
        <Button variant="secondary" leadingIcon={<Plus size={16} />} onClick={() => setAdding(true)}>Add supplier</Button>
      </div>
      {list.length ? list.map((row) => <Supplier key={row.s.id} row={row} open={open === row.s.id} onToggle={() => setOpen(open === row.s.id ? null : row.s.id)} />)
        : <EmptyState title="No suppliers yet" description="Add a contracted supplier, then import their stock as CSV." actions={<Button variant="primary" onClick={() => setAdding(true)}>Add supplier</Button>} />}
      <Dialog open={adding} onOpenChange={setAdding} title="Add supplier" description="A contracted supplier that sells exact LEGO® parts to Lefa. Their offers count only after you import them.">
        <CommerceForm action={addSupplier} submit="Add supplier" onDone={() => setAdding(false)}>
          <Field label="Name" required><Input name="name" maxLength={80} required autoFocus /></Field>
          <Field label="Contact" optional><Input name="contact" type="email" maxLength={120} placeholder="orders@supplier.kr" /></Field>
          <div className="lf-cm-grid3">
            <Field label="Lead time (days)"><Input name="leadDays" type="number" min={0} defaultValue={3} /></Field>
            <Field label="Inbound shipping ₩"><Input name="inbound" type="number" min={0} step={100} defaultValue={3000} /></Field>
            <Field label="Minimum order ₩"><Input name="minOrder" type="number" min={0} step={1000} defaultValue={0} /></Field>
          </div>
          <Field label="Note" optional><Textarea name="note" rows={2} maxLength={300} /></Field>
        </CommerceForm>
      </Dialog>
    </div>
  );
}

function Supplier({ row: { s, offers, live, checkedAt }, open, onToggle }: { row: Row; open: boolean; onToggle: () => void }) {
  const paused = s.status !== 'active';
  return (
    <section className="lf-panel lf-stack lf-cm-supplier" style={{ gap: 14 }} aria-label={s.name}>
      <button type="button" className="lf-cm-supplier__head" aria-expanded={open} onClick={onToggle}>
        <span className="lf-stack" style={{ gap: 4, textAlign: 'left' }}><span style={{ fontWeight: 500 }}>{s.name}</span><span className="lf-caption">{s.contact || 'no contact'} · lead {s.leadDays} d · inbound ₩{s.inboundShippingKrw.toLocaleString('en')}{s.minOrderKrw ? ` · min ₩${s.minOrderKrw.toLocaleString('en')}` : ''}{s.note ? ` · ${s.note}` : ''}</span></span>
        <span className="lf-row lf-row--wrap" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <Tag color={live ? 'success' : 'warning'} dot>{live.toLocaleString('en')} live of {offers.toLocaleString('en')}{!live && offers ? ' · offers expired' : ''}</Tag>
          {checkedAt && <span className="lf-caption">checked {timeAgo(new Date(checkedAt).toISOString())}</span>}
          <Tag color={paused ? 'danger' : 'neutral'}>{paused ? 'paused' : 'active'}</Tag>
          <ChevronDown size={16} className="lf-cm-supplier__chev" aria-hidden />
        </span>
      </button>
      {open && <>
        <ImportOffers supplierId={s.id} />
        <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
          <span className="lf-caption">{paused ? 'Paused — their offers aren’t used for new quotes.' : 'Pause a supplier to stop using their offers for new quotes.'}</span>
          <ActionButton action={setSupplierStatus.bind(null, s.id, paused ? 'active' : 'suspended')} variant="ghost" size="sm">{paused ? 'Resume' : 'Pause'}</ActionButton>
        </div>
      </>}
    </section>
  );
}

/** CSV를 끌어다 놓거나 골라서 가져온다 (2만 줄까지, 수식으로 시작하는 줄은 거른다) */
function ImportOffers({ supplierId }: { supplierId: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const { toast } = useToast();
  const send = () => start(async () => {
    if (!file) { setError('Choose a CSV file first.'); return; }
    const f = new FormData(); f.set('file', file);
    const r = await importOffers(supplierId, undefined, f);
    if (r?.error) setError(r.error); else { setError(null); setFile(null); if (r?.message) toast({ title: r.message, tone: 'success' }); }
  });
  return (
    <div className="lf-cm-import">
      <div className="lf-stack" style={{ gap: 8, minWidth: 0 }}>
        {error && <Alert tone="danger" title={error} />}
        <Dropzone accept=".csv,text/csv" maxSize={20 * 1024 * 1024} onFiles={(fs) => { setFile(fs[0] ?? null); setError(null); }} onReject={(_, why) => setError(why === 'size' ? 'The file is over 20 MB.' : 'Choose a .csv file.')}
          title="Drop a CSV file or browse" hint="Up to 20,000 lines · formulas are rejected" />
        {file && <FileChip name={file.name} size={file.size} onRemove={() => setFile(null)} />}
      </div>
      <Button variant="secondary" onClick={send} loading={pending} disabled={!file}>Import offers</Button>
    </div>
  );
}

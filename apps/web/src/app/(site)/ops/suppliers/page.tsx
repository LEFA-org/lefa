import type { Metadata } from 'next';
import { requireStaff } from '@/lib/auth';
import { importOffers } from '@/app/actions/commerce';
import { ActionForm } from '@/components/studio/Forms';
import { opsSuppliers } from '@/lib/commerce/queries';
import { timeAgo } from '@/lib/view';
import { EmptyState, Field, Tag, Textarea } from '@/ui';

export const metadata: Metadata = { title: 'Suppliers · Ops' };
export default async function OpsSuppliers() {
  await requireStaff(); // 레이아웃과 페이지는 함께 렌더된다 — 페이지에서도 막는다
  const list = await opsSuppliers();
  if (!list.length) return <EmptyState title="No suppliers yet" description="Add contracted suppliers in the database for now; this page imports their offers." />;
  return (
    <div className="lf-stack" style={{ gap: 16 }}>
      <p className="lf-caption">Only confirmed offers that are still valid are used for quotes. Import a supplier’s stock as CSV: <code className="lf-code">sku,part,color,condition,qty,cost_krw,lead_days,valid_hours</code> — LDraw part numbers and colour codes.</p>
      {list.map(({ s, offers, live, checkedAt }) => (
        <section key={s.id} className="lf-panel lf-stack" style={{ gap: 12 }} aria-label={s.name}>
          <div className="lf-row lf-row--between lf-row--wrap" style={{ gap: 12 }}>
            <div className="lf-stack" style={{ gap: 4 }}><span style={{ fontWeight: 500 }}>{s.name}</span><span className="lf-caption">{s.contact || 'no contact'} · lead {s.leadDays} d · inbound ₩{s.inboundShippingKrw.toLocaleString('en')}{s.note ? ` · ${s.note}` : ''}</span></div>
            <span className="lf-row" style={{ gap: 8 }}><Tag color={live ? 'success' : 'warning'} dot>{live} live of {offers}</Tag>{checkedAt && <span className="lf-caption">checked {timeAgo(new Date(checkedAt).toISOString())}</span>}<Tag color={s.status === 'active' ? 'neutral' : 'danger'}>{s.status}</Tag></span>
          </div>
          <ActionForm action={importOffers.bind(null, s.id)} submit="Import offers" encType="multipart/form-data">
            <Field label="CSV file" optional><input type="file" name="file" accept=".csv,text/csv" className="lf-file-input" /></Field>
            <Field label="Or paste it" optional><Textarea name="text" rows={3} placeholder="sku,part,color,condition,qty,cost_krw,lead_days,valid_hours" /></Field>
          </ActionForm>
        </section>
      ))}
    </div>
  );
}

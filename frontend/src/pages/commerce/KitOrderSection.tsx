import { Alert, Badge, Button, Field, Panel, Select, Textarea, UploadWidget } from '@lefa/ui';
import { useState } from 'react';
import { Loading } from '@/components/Loading';
import { useApi, useRefresh } from '@/lib/api';
import { apiFetch, errorText } from '@/lib/client';
import { SHIPMENT_STATE_LABEL, SUPPORT_ISSUE_LABEL, SUPPORT_SCOPE_LABEL, SUPPORT_STATE_LABEL } from '@/lib/kits';
import { fmtDateTime } from '@/lib/labels';
import type { KitOrderInfo } from '@/lib/types';

/** Physical side of a kit order (KIT-06, KIT-08): shipments with tracking, and missing/damaged-part cases. */
export function KitOrderSection({ orderId, paid }: { orderId: string; paid: boolean }) {
  const r = useApi<KitOrderInfo>(`/orders/${orderId}/kit`);
  if (!r) return <Loading />;
  if (!r.ok || !r.data.kit) return null;
  const { kit, shipments, cases } = r.data;
  return (
    <div className="two-col" style={{ marginTop: 'var(--lefa-space-4)' }}>
      <Panel>
        <h2>배송</h2>
        <ul className="list">
          {shipments.map((s) => (
            <li key={s.id} className="list-item">
              <span>{s.kind === 'replacement' ? '재발송' : '주문'} · {s.shipTo.name} · {s.shipTo.address1}</span>
              <span className="lefa-row" style={{ gap: 'var(--lefa-space-1)' }}>
                <Badge tone={s.state === 'delivered' ? 'success' : s.state === 'cancelled' ? 'neutral' : 'info'}>{SHIPMENT_STATE_LABEL[s.state] ?? s.state}</Badge>
                {s.trackingNo && <span className="mono" style={{ fontSize: 'var(--lefa-text-xs)' }}>{s.carrier} {s.trackingNo}</span>}
              </span>
            </li>
          ))}
        </ul>
        <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>배송·누락 문의: {SUPPORT_SCOPE_LABEL[kit.partner.supportScope]} · {kit.partner.supportContact}</p>
      </Panel>
      <Panel>
        <h2>키트 문제</h2>
        {cases.map((c) => (
          <div key={c.id} className="lefa-stack" style={{ gap: 'var(--lefa-space-1)', marginBottom: 'var(--lefa-space-3)' }}>
            <span><strong>{SUPPORT_ISSUE_LABEL[c.issueType]}</strong> <Badge tone={c.state === 'closed' ? 'neutral' : 'info'}>{SUPPORT_STATE_LABEL[c.state]}</Badge>{c.lotNo && <span className="lefa-muted"> · 로트 {c.lotNo}</span>}</span>
            {c.parts.length > 0 && <span style={{ fontSize: 'var(--lefa-text-sm)' }}>{c.parts.map((p) => `${p.bagNo ? `${p.bagNo}번 봉투 ` : ''}${p.partId}/${p.colorId} ×${p.qty}`).join(', ')}</span>}
            <ol className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)', margin: 0 }}>
              {c.events.map((e) => <li key={e.id}>{fmtDateTime(e.createdAt)} · {SUPPORT_STATE_LABEL[e.state] ?? e.state}{e.comment && ` — ${e.comment}`}</li>)}
            </ol>
          </div>
        ))}
        {paid ? <SupportForm orderId={orderId} bags={kit.bags.map((b) => b.bagNo)} /> : <p className="lefa-muted">결제가 끝난 뒤 접수할 수 있어요.</p>}
      </Panel>
    </div>
  );
}

function SupportForm({ orderId, bags }: { orderId: string; bags: number[] }) {
  const refresh = useRefresh();
  const [photo, setPhoto] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const partId = String(f.get('partId') ?? '').trim();
    try {
      await apiFetch(`/orders/${orderId}/kit-support`, {
        body: {
          issueType: f.get('issueType'), description: f.get('description'), mediaAssetId: photo,
          parts: partId ? [{ partId, colorId: Number(f.get('colorId') || 0), qty: Number(f.get('qty') || 1), bagNo: f.get('bagNo') ? Number(f.get('bagNo')) : null }] : [],
        },
      });
      form.reset(); setPhoto(null);
      setMsg({ tone: 'success', text: '접수했어요. 처리 과정은 이곳에서 볼 수 있어요.' });
      refresh();
    } catch (err) { setMsg({ tone: 'danger', text: errorText(err) }); }
  }
  return (
    <form className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }} onSubmit={submit}>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <Field label="무슨 문제인가요?">{(id) => <Select id={id} name="issueType">{Object.entries(SUPPORT_ISSUE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
      <div className="lefa-row" style={{ alignItems: 'flex-end' }}>
        <Field label="봉투">{(id) => <Select id={id} name="bagNo"><option value="">모름</option>{bags.map((b) => <option key={b} value={b}>{b}번</option>)}</Select>}</Field>
        <Field label="부품 번호">{(id) => <input id={id} name="partId" className="lefa-input" style={{ maxWidth: 110 }} />}</Field>
        <Field label="색 번호">{(id) => <input id={id} name="colorId" className="lefa-input" inputMode="numeric" style={{ maxWidth: 80 }} />}</Field>
        <Field label="개수">{(id) => <input id={id} name="qty" type="number" min={1} defaultValue={1} className="lefa-input" style={{ maxWidth: 70 }} />}</Field>
      </div>
      <Field label="자세히">{(id) => <Textarea id={id} name="description" rows={2} required minLength={5} maxLength={2000} />}</Field>
      {photo ? <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>사진을 붙였어요.</span> : <UploadWidget purpose="kit_support" label="사진 올리기 (선택)" onUploaded={(a) => setPhoto(a.id)} />}
      <div><Button size="sm" type="submit">접수하기</Button></div>
    </form>
  );
}

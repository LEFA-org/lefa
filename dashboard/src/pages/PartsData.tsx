import { Alert, Badge, Button, EmptyState, Field, Input, Panel, Select, Textarea } from '@lefa/ui';
import { useState } from 'react';
import { api, errorText, fmtDate } from '../api';
import { useLoad } from '../useLoad';

interface Seller {
  id: string; name: string; country: string; website: string | null; shipsTo: string[]; currency: string;
  minOrderMinor: number | null; shippingState: 'confirmed' | 'estimated' | 'unknown'; shippingMinor: number | null;
  dataSource: string; isDemo: boolean; active: boolean; offers: number; staleOffers: number; lastCapturedAt: string | null;
}

const SHIPPING_LABEL = { confirmed: '확정', estimated: '추정', unknown: '미확인' } as const;
const won = (n: number | null) => (n == null ? '—' : `₩${n.toLocaleString('ko-KR')}`);

/**
 * Permitted market data for Smart Parts (PRD S3 PRT-07): sellers LEFA may show, offer snapshots with an
 * expiry, and external part-id mappings. Only data with a recorded permission/contract source goes in.
 */
export function PartsDataPage() {
  const { data, error, loading, reload } = useLoad(() => api<{ items: Seller[] }>('/admin/part-sellers'), []);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const sellers = data?.items ?? [];
  const done = (text: string) => { setMsg({ tone: 'success', text }); void reload(); };
  const fail = (e: unknown) => setMsg({ tone: 'danger', text: errorText(e) });

  return (
    <>
      <div className="ops-head"><h1>부품 데이터</h1></div>
      <p className="lefa-muted">
        약관·계약으로 사용이 허락된 판매처 데이터만 등록합니다. 무단 수집 금지. 배송비를 모르면 ‘미확인’으로 두세요 — 0원으로 넣지 않습니다.
        가격 스냅샷을 적용하면 공개 릴리즈의 ‘구매 가능성’ 검사가 다시 계산됩니다.
      </p>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
      {loading && !data && <p className="lefa-muted">불러오는 중…</p>}
      {data && (sellers.length === 0 ? <EmptyState title="등록된 판매처가 없습니다" /> : (
        <div className="lefa-table-wrap">
          <table className="lefa-table">
            <thead><tr><th>판매처</th><th>배송 지역</th><th>배송비</th><th>최소 주문</th><th>가격 스냅샷</th><th>데이터 출처</th><th>상태</th></tr></thead>
            <tbody>
              {sellers.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.name}</strong> {s.isDemo && <Badge tone="warning">테스트 데이터</Badge>}<br /><span className="lefa-muted">{s.country} · {s.currency}</span></td>
                  <td>{s.shipsTo.join(', ') || '—'}</td>
                  <td>{s.shippingState === 'unknown' ? <Badge>미확인</Badge> : `${won(s.shippingMinor)} (${SHIPPING_LABEL[s.shippingState]})`}</td>
                  <td>{won(s.minOrderMinor)}</td>
                  <td>{s.offers}건{s.staleOffers > 0 && <> · <Badge tone="warning">만료 {s.staleOffers}</Badge></>}<br /><span className="lefa-muted">{fmtDate(s.lastCapturedAt)}</span></td>
                  <td style={{ maxWidth: 220 }}>{s.dataSource}</td>
                  <td>
                    <Button size="sm" variant="secondary" onClick={() => api(`/admin/part-sellers/${s.id}`, { method: 'PATCH', body: { active: !s.active } }).then(() => done(s.active ? '판매처를 숨겼습니다.' : '판매처를 다시 켰습니다.'), fail)}>
                      {s.active ? '사용 중 · 끄기' : '꺼짐 · 켜기'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <div className="ops-grid" style={{ display: 'grid', gap: 'var(--lefa-space-4)', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))', marginTop: 'var(--lefa-space-5)' }}>
        <SellerForm onDone={done} onError={fail} />
        <OfferImport sellers={sellers} onDone={done} onError={fail} />
        <IdentifierImport onDone={done} onError={fail} />
      </div>
    </>
  );
}

function SellerForm({ onDone, onError }: { onDone: (t: string) => void; onError: (e: unknown) => void }) {
  const [shipping, setShipping] = useState<'confirmed' | 'estimated' | 'unknown'>('unknown');
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const num = (k: string) => (String(f.get(k) ?? '').trim() === '' ? null : Number(f.get(k)));
    try {
      await api('/admin/part-sellers', {
        method: 'POST',
        body: {
          name: f.get('name'), country: String(f.get('country')).toUpperCase(), website: String(f.get('website') ?? '').trim() || null,
          shipsTo: String(f.get('shipsTo')).split(',').map((x) => x.trim().toUpperCase()).filter(Boolean), currency: String(f.get('currency')).toUpperCase(),
          minOrderMinor: num('minOrder'), shippingState: shipping, shippingMinor: shipping === 'unknown' ? null : num('shipping'),
          dataSource: f.get('dataSource'), isDemo: f.get('isDemo') === 'on',
        },
      });
      form.reset();
      setShipping('unknown');
      onDone('판매처를 등록했습니다.');
    } catch (err) { onError(err); }
  }
  return (
    <Panel>
      <h2>판매처 등록</h2>
      <form className="lefa-stack" onSubmit={submit}>
        <Field label="이름">{(id) => <Input id={id} name="name" required maxLength={100} />}</Field>
        <div className="lefa-row">
          <Field label="국가">{(id) => <Input id={id} name="country" defaultValue="KR" required pattern="[A-Za-z]{2}" style={{ maxWidth: 80 }} />}</Field>
          <Field label="통화">{(id) => <Input id={id} name="currency" defaultValue="KRW" required pattern="[A-Za-z]{3}" style={{ maxWidth: 90 }} />}</Field>
          <Field label="배송 지역 (쉼표)">{(id) => <Input id={id} name="shipsTo" defaultValue="KR" />}</Field>
        </div>
        <Field label="웹사이트 (https)">{(id) => <Input id={id} name="website" type="url" pattern="https://.*" />}</Field>
        <div className="lefa-row" style={{ alignItems: 'flex-end' }}>
          <Field label="배송비 상태">
            {(id) => <Select id={id} value={shipping} onChange={(e) => setShipping(e.target.value as typeof shipping)}>{Object.entries(SHIPPING_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}
          </Field>
          {shipping !== 'unknown' && <Field label="배송비 (원)">{(id) => <Input id={id} name="shipping" type="number" min={0} required style={{ maxWidth: 120 }} />}</Field>}
          <Field label="최소 주문 (원)">{(id) => <Input id={id} name="minOrder" type="number" min={0} style={{ maxWidth: 120 }} />}</Field>
        </div>
        <Field label="데이터 사용 근거" hint="계약번호, API 약관 버전 등">{(id, d) => <Input id={id} aria-describedby={d} name="dataSource" required maxLength={300} />}</Field>
        <label className="lefa-checkbox"><input type="checkbox" name="isDemo" /><span>테스트 데이터 (화면에 ‘실제 판매처 아님’ 표시)</span></label>
        <div><Button type="submit" size="sm">등록</Button></div>
      </form>
    </Panel>
  );
}

function OfferImport({ sellers, onDone, onError }: { sellers: Seller[]; onDone: (t: string) => void; onError: (e: unknown) => void }) {
  const [sellerId, setSellerId] = useState('');
  const [csv, setCsv] = useState('');
  const [ttl, setTtl] = useState(72);
  const [preview, setPreview] = useState<{ rows: number; errors: Array<{ line: number; message: string }>; expiresAt: string } | null>(null);
  const target = sellerId || sellers[0]?.id || '';
  const send = (apply: boolean) =>
    api<typeof preview & object>('/admin/part-offers/import', { method: 'POST', body: { sellerId: target, csv, ttlHours: ttl, apply } })
      .then((r) => { if (apply) { setPreview(null); setCsv(''); onDone(`가격 스냅샷 ${r.rows}건을 적용했습니다.`); } else setPreview(r); }, onError);
  return (
    <Panel>
      <h2>가격·재고 스냅샷 가져오기</h2>
      <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)', overflowWrap: 'anywhere' }}>
        판매처의 기존 스냅샷을 통째로 바꿉니다. 머리행: <code>part_id,color_id,condition,unit_price,price_state,stock</code> (가격은 원 단위 정수, price_state = confirmed/estimated).
      </p>
      <div className="lefa-stack">
        <Field label="판매처">{(id) => <Select id={id} value={target} onChange={(e) => { setSellerId(e.target.value); setPreview(null); }}>{sellers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}</Field>
        <Field label="유효 시간 (시간)" hint="이 시간이 지나면 ‘오래된 정보’로 표시하고 추정치로만 씁니다.">
          {(id, d) => <Input id={id} aria-describedby={d} type="number" min={1} max={720} value={ttl} onChange={(e) => { setTtl(Number(e.target.value)); setPreview(null); }} style={{ maxWidth: 120 }} />}
        </Field>
        <Field label="CSV">{(id) => <Textarea id={id} rows={6} value={csv} onChange={(e) => { setCsv(e.target.value); setPreview(null); }} />}</Field>
        {preview && (
          <Alert tone={preview.errors.length ? 'warning' : 'info'}>
            {preview.rows}건 · 만료 {fmtDate(preview.expiresAt)}
            {preview.errors.map((e) => <div key={e.line}>{e.line}행: {e.message}</div>)}
          </Alert>
        )}
        <div className="lefa-row">
          <Button size="sm" variant="secondary" disabled={!csv.trim() || !target} onClick={() => send(false)}>미리 보기</Button>
          <Button size="sm" disabled={!preview || preview.errors.length > 0} onClick={() => send(true)}>적용</Button>
        </div>
      </div>
    </Panel>
  );
}

function IdentifierImport({ onDone, onError }: { onDone: (t: string) => void; onError: (e: unknown) => void }) {
  const [csv, setCsv] = useState('');
  const [preview, setPreview] = useState<{ rows: number; errors: Array<{ line: number; message: string }> } | null>(null);
  const send = (apply: boolean) =>
    api<typeof preview & object>('/admin/part-identifiers/import', { method: 'POST', body: { csv, apply } })
      .then((r) => { if (apply) { setPreview(null); setCsv(''); onDone(`부품 번호 대응 ${r.rows}건을 적용했습니다.`); } else setPreview(r); }, onError);
  return (
    <Panel>
      <h2>부품 번호 대응표</h2>
      <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)', overflowWrap: 'anywhere' }}>
        머리행: <code>part_id,namespace,external_code,confidence,source</code>. namespace = bricklink / lego_element / rebrickable / brickowl, confidence = exact / probable / unverified.
        사용권이 확인된 출처만 넣고, 출처를 반드시 적습니다.
      </p>
      <div className="lefa-stack">
        <Field label="CSV">{(id) => <Textarea id={id} rows={6} value={csv} onChange={(e) => { setCsv(e.target.value); setPreview(null); }} />}</Field>
        {preview && (
          <Alert tone={preview.errors.length ? 'warning' : 'info'}>
            {preview.rows}건{preview.errors.map((e, i) => <div key={i}>{e.line ? `${e.line}행: ` : ''}{e.message}</div>)}
          </Alert>
        )}
        <div className="lefa-row">
          <Button size="sm" variant="secondary" disabled={!csv.trim()} onClick={() => send(false)}>미리 보기</Button>
          <Button size="sm" disabled={!preview || preview.errors.length > 0} onClick={() => send(true)}>적용</Button>
        </div>
      </div>
    </Panel>
  );
}

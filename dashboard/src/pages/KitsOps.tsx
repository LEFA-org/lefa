import { Alert, Badge, Button, EmptyState, Field, Input, Select, Textarea } from '@lefa/ui';
import { useState } from 'react';
import { api, errorText, FRONTEND_URL } from '../api';
import { useLoad } from '../useLoad';

interface Kit {
  id: string; skuCode: string; title: string; status: string; pauseReason: string | null; isDemo: boolean; contents: string; partsOrigin: string;
  price: { amount: number }; shipping: { amount: number }; ageLabel: string; returnPolicy: string; safety: { state: string; label: string; ref: string | null };
  partner: { displayName: string; contractRef?: string | null }; bom: { locked: boolean; diff: { identical: boolean } | null };
  bags: Array<{ bagNo: number; label: string; firstPage: number; lastPage: number }>;
  availability: { available: number; pilotLeft: number | null }; royaltyBps: number; pilotLimit: number | null; sold: number;
  blockers: Array<{ code: string; text: string }>;
  lots: Array<{ id: string; lotNo: string; packedBy: string; packedQty: number; available: number; allocated: number; qcState: string }>;
}
interface Partner { id: string; display_name: string; legal_name: string; contract_ref: string | null; seller_of_record: string; support_scope: string; support_contact: string; is_demo: boolean; active: boolean }
interface Shipment { id: string; orderId: string; kind: string; state: string; skuCode: string; lotNo: string | null; partner: string; carrier: string | null; trackingNo: string | null; shipTo: Record<string, string> }
interface Case { id: string; orderId: string; issueType: string; parts: Array<{ partId: string; colorId: number; qty: number; bagNo: number | null }>; description: string; state: string; handledBy: string; lotNo: string | null; events: Array<{ id: number; state: string; comment: string; source: string }> }

const NEXT_SHIPMENT: Record<string, string[]> = { preparing: ['packed', 'cancelled'], packed: ['shipped', 'cancelled'], shipped: ['delivered', 'returned'], delivered: ['returned'] };

/**
 * Partner kit operations (PRD S6 §4): partners → locked production BOM with bags → SKU with safety review
 * → packed lots with bag-by-bag QC → pilot / sale. The DB refuses a sale while any requirement is missing.
 */
export function KitsOpsPage() {
  const kits = useLoad(() => api<{ items: Kit[] }>('/admin/kits'), []);
  const partners = useLoad(() => api<{ items: Partner[] }>('/admin/kit-partners'), []);
  const shipments = useLoad(() => api<{ items: Shipment[] }>('/admin/kit-shipments'), []);
  const cases = useLoad(() => api<{ items: Case[] }>('/admin/kit-support'), []);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger' | 'info'; text: string } | null>(null);
  const reload = () => { void kits.reload(); void partners.reload(); void shipments.reload(); void cases.reload(); };
  const done = (text: string) => { setMsg({ tone: 'success', text }); reload(); };
  const fail = (e: unknown) => setMsg({ tone: 'danger', text: errorText(e) });
  return (
    <>
      <div className="ops-head"><h1>키트 운영</h1></div>
      <p className="lefa-muted">KC 적용 여부는 전문가·시험기관 검토 결과로만 기록합니다(연령 표기로 대신하지 않음). 계약·물류 전에는 테스트 데이터로만 운영합니다.</p>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      <h2>키트 상품</h2>
      {kits.error && <Alert tone="danger">{kits.error}</Alert>}
      {kits.data?.items.length === 0 && <EmptyState title="키트가 없습니다" />}
      {kits.data?.items.map((k) => <KitCard key={k.id} k={k} onDone={done} onError={fail} />)}

      <div className="ops-grid" style={{ display: 'grid', gap: 'var(--lefa-space-4)', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', marginTop: 'var(--lefa-space-5)' }}>
        <SnapshotForm onDone={done} onError={fail} />
        <SkuForm partners={partners.data?.items ?? []} onDone={done} onError={fail} />
      </div>

      <h2 style={{ marginTop: 'var(--lefa-space-6)' }}>제휴 판매사</h2>
      <div className="lefa-table-wrap">
        <table className="lefa-table">
          <thead><tr><th>판매사</th><th>계약</th><th>판매 주체</th><th>고객 지원</th><th /></tr></thead>
          <tbody>{partners.data?.items.map((p) => (
            <tr key={p.id}>
              <td>{p.display_name} ({p.legal_name}) {p.is_demo && <Badge tone="warning">테스트</Badge>}</td>
              <td>{p.contract_ref ?? <Badge tone="warning">계약 없음</Badge>}</td>
              <td>{p.seller_of_record === 'lefa' ? 'LEFA' : '판매사'}</td>
              <td>{p.support_scope} · {p.support_contact}</td>
              <td><Button size="sm" variant="secondary" onClick={() => api(`/admin/kit-partners/${p.id}`, { method: 'PATCH', body: { active: !p.active } }).then(() => done('판매사 상태를 바꿨습니다.'), fail)}>{p.active ? '중지' : '재개'}</Button></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <PartnerForm onCreated={(secret) => { setMsg({ tone: 'info', text: `판매사 웹훅 비밀값(한 번만 표시): ${secret}` }); reload(); }} onError={fail} />

      <h2 style={{ marginTop: 'var(--lefa-space-6)' }}>배송</h2>
      {shipments.data?.items.length === 0 && <EmptyState title="배송이 없습니다" />}
      {shipments.data && shipments.data.items.length > 0 && (
        <div className="lefa-table-wrap">
          <table className="lefa-table">
            <thead><tr><th>주문</th><th>상품·로트</th><th>받는 곳</th><th>상태</th><th>처리</th></tr></thead>
            <tbody>{shipments.data.items.map((s) => (
              <tr key={s.id}>
                <td className="mono">{s.orderId.slice(0, 8)} {s.kind === 'replacement' && <Badge>재발송</Badge>}</td>
                <td>{s.skuCode} · {s.lotNo ?? '—'}</td>
                <td>{s.shipTo.name} · {s.shipTo.postcode}</td>
                <td>{s.state}{s.trackingNo && <div className="mono">{s.carrier} {s.trackingNo}</div>}</td>
                <td><ShipmentAction s={s} onDone={done} onError={fail} /></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}

      <h2 style={{ marginTop: 'var(--lefa-space-6)' }}>키트 문제 접수</h2>
      {cases.data?.items.length === 0 && <EmptyState title="열린 접수가 없습니다" />}
      {cases.data?.items.map((c) => <CaseCard key={c.id} c={c} onDone={done} onError={fail} />)}
    </>
  );
}

function KitCard({ k, onDone, onError }: { k: Kit; onDone: (t: string) => void; onError: (e: unknown) => void }) {
  const [note, setNote] = useState('');
  const [safety, setSafety] = useState({ state: k.safety.state, ref: k.safety.ref ?? '' });
  const patch = (body: object, t: string) => api(`/admin/kit-skus/${k.id}`, { method: 'PATCH', body }).then(() => onDone(t), onError);
  return (
    <div className="lefa-panel" style={{ marginBottom: 'var(--lefa-space-3)' }}>
      <div className="lefa-row" style={{ justifyContent: 'space-between' }}>
        <strong><a href={`${FRONTEND_URL}/kits/${k.skuCode}`} target="_blank" rel="noreferrer">{k.title}</a> · {k.skuCode} · ₩{k.price.amount.toLocaleString('ko-KR')} + 배송 ₩{k.shipping.amount.toLocaleString('ko-KR')}</strong>
        <span className="lefa-row" style={{ gap: 'var(--lefa-space-1)' }}>
          <Badge tone={k.status === 'active' ? 'success' : k.status === 'pilot' ? 'info' : 'neutral'}>{k.status}</Badge>
          {k.isDemo && <Badge tone="warning">테스트</Badge>}
        </span>
      </div>
      <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
        {k.partner.displayName} (계약 {k.partner.contractRef ?? '없음'}) · {k.contents} · {k.partsOrigin} · 로열티 {k.royaltyBps / 100}% · 판매 {k.sold}
        {k.pilotLimit && ` / 시범 한도 ${k.pilotLimit}`} · 재고 {k.availability.available} · 생산 BOM {k.bom.locked ? '잠김' : '미잠금'}{k.bom.diff && !k.bom.diff.identical && ' (릴리즈와 다름, 창작자 승인)'}
      </p>
      {k.pauseReason && <Alert tone="warning">{k.pauseReason}</Alert>}
      {k.blockers.length > 0 && <Alert tone="warning">판매 전 필요한 것: {k.blockers.map((b) => b.text).join(' · ')}</Alert>}
      <div className="lefa-row" style={{ alignItems: 'flex-end' }}>
        <Field label="안전 검토">{(id) => (
          <Select id={id} value={safety.state} onChange={(e) => setSafety({ ...safety, state: e.target.value })}>
            <option value="unreviewed">검토 전</option><option value="kc_certified">KC 인증</option><option value="kc_not_applicable">KC 적용 대상 아님(전문가 검토)</option><option value="blocked">판매 불가</option>
          </Select>
        )}</Field>
        <Field label="인증번호·검토 문서">{(id) => <Input id={id} value={safety.ref} onChange={(e) => setSafety({ ...safety, ref: e.target.value })} />}</Field>
        <Button size="sm" variant="secondary" onClick={() => patch({ safety: { state: safety.state, ref: safety.ref || null } }, '안전 검토를 기록했습니다.')}>기록</Button>
      </div>
      <h3 style={{ fontSize: 'var(--lefa-text-md)' }}>로트·QC</h3>
      <ul style={{ fontSize: 'var(--lefa-text-sm)' }}>
        {k.lots.map((l) => (
          <li key={l.id}>
            {l.lotNo} · {l.packedBy} · 포장 {l.packedQty} / 재고 {l.available} / 배정 {l.allocated} · <Badge tone={l.qcState === 'passed' ? 'success' : l.qcState === 'failed' ? 'danger' : 'neutral'}>QC {l.qcState}</Badge>
            {l.qcState === 'pending' && <QcForm lotId={l.id} bags={k.bags.map((b) => b.bagNo)} onDone={onDone} onError={onError} />}
          </li>
        ))}
      </ul>
      <LotForm skuId={k.id} onDone={onDone} onError={onError} />
      <div className="lefa-row" style={{ alignItems: 'flex-end', marginTop: 'var(--lefa-space-3)' }}>
        <Field label="상태 변경 메모">{(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        {['draft', 'paused'].includes(k.status) && <Button size="sm" disabled={!note} onClick={() => patch({ status: 'pilot', note }, '시범 판매를 시작했습니다.')}>시범 판매</Button>}
        {['pilot', 'paused'].includes(k.status) && <Button size="sm" disabled={!note} onClick={() => patch({ status: 'active', note }, '본판매를 승인했습니다.')}>본판매 승인</Button>}
        {['pilot', 'active'].includes(k.status) && <Button size="sm" variant="secondary" disabled={!note} onClick={() => patch({ status: 'paused', note }, '판매를 중지했습니다.')}>중지</Button>}
        {k.status !== 'discontinued' && <Button size="sm" variant="danger" disabled={!note} onClick={() => patch({ status: 'discontinued', note }, '단종 처리했습니다.')}>단종</Button>}
      </div>
    </div>
  );
}

function QcForm({ lotId, bags, onDone, onError }: { lotId: string; bags: number[]; onDone: (t: string) => void; onError: (e: unknown) => void }) {
  const [sample, setSample] = useState(1);
  const [counted, setCounted] = useState<Record<number, string>>({});
  return (
    <div className="lefa-row" style={{ gap: 'var(--lefa-space-1)', margin: 'var(--lefa-space-1) 0' }}>
      <Input aria-label="표본 수" type="number" min={1} value={sample} onChange={(e) => setSample(Number(e.target.value))} style={{ maxWidth: 70 }} />
      {bags.map((b) => <Input key={b} aria-label={`${b}번 봉투 센 개수`} placeholder={`${b}번 봉투`} value={counted[b] ?? ''} onChange={(e) => setCounted({ ...counted, [b]: e.target.value })} style={{ maxWidth: 100 }} />)}
      <Button size="sm" onClick={() => api<{ result: string }>(`/admin/kit-lots/${lotId}/qc`, { method: 'POST', body: { sampleSize: sample, counted: bags.map((b) => ({ bagNo: b, counted: Number(counted[b] ?? -1) })) } })
        .then((r) => onDone(`QC 결과: ${r.result === 'pass' ? '통과' : '불합격 (수량 불일치)'}`), onError)}>QC 기록</Button>
    </div>
  );
}

function LotForm({ skuId, onDone, onError }: { skuId: string; onDone: (t: string) => void; onError: (e: unknown) => void }) {
  const [lot, setLot] = useState({ lotNo: '', packedBy: '', packedQty: 10 });
  return (
    <div className="lefa-row" style={{ alignItems: 'flex-end' }}>
      <Field label="새 로트 번호">{(id) => <Input id={id} value={lot.lotNo} onChange={(e) => setLot({ ...lot, lotNo: e.target.value.toUpperCase() })} style={{ maxWidth: 140 }} />}</Field>
      <Field label="포장 담당">{(id) => <Input id={id} value={lot.packedBy} onChange={(e) => setLot({ ...lot, packedBy: e.target.value })} />}</Field>
      <Field label="수량">{(id) => <Input id={id} type="number" min={1} value={lot.packedQty} onChange={(e) => setLot({ ...lot, packedQty: Number(e.target.value) })} style={{ maxWidth: 90 }} />}</Field>
      <Button size="sm" variant="secondary" disabled={!lot.lotNo || !lot.packedBy} onClick={() => api(`/admin/kit-skus/${skuId}/lots`, { method: 'POST', body: lot }).then(() => onDone('로트를 등록했습니다. QC를 기록해 주세요.'), onError)}>로트 등록</Button>
    </div>
  );
}

/** Production BOM from a published release: prefilled from its BOM, one bag per line, page ranges per bag. */
function SnapshotForm({ onDone, onError }: { onDone: (t: string) => void; onError: (e: unknown) => void }) {
  const [releaseId, setReleaseId] = useState('');
  const [lines, setLines] = useState<Array<{ partId: string; colorId: number; qty: number; bagNo: number }>>([]);
  const [bags, setBags] = useState('1:1-1');
  const [snapshot, setSnapshot] = useState<{ id: string; diff: { identical: boolean }; locked: boolean } | null>(null);
  const load = () => api<{ rows: Array<{ partId: string; colorId: number; quantity: number }> }>(`/releases/${releaseId}/bom`)
    .then((r) => setLines(r.rows.map((x) => ({ partId: x.partId, colorId: x.colorId, qty: x.quantity, bagNo: 1 }))), onError);
  const parsedBags = bags.split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
    const [n, range] = s.split(':'); const [a, b] = (range ?? '').split('-');
    return { bagNo: Number(n), label: '', firstPage: Number(a), lastPage: Number(b ?? a) };
  });
  return (
    <div className="lefa-panel">
      <h2>생산 BOM 스냅샷</h2>
      <div className="lefa-row" style={{ alignItems: 'flex-end' }}>
        <Field label="릴리즈 ID">{(id) => <Input id={id} value={releaseId} onChange={(e) => setReleaseId(e.target.value.trim())} />}</Field>
        <Button size="sm" variant="secondary" disabled={!releaseId} onClick={load}>부품표 불러오기</Button>
      </div>
      {lines.length > 0 && (
        <table className="lefa-table" style={{ marginTop: 'var(--lefa-space-2)' }}>
          <thead><tr><th>부품</th><th>색</th><th>수량</th><th>봉투</th></tr></thead>
          <tbody>{lines.map((l, i) => (
            <tr key={`${l.partId}-${l.colorId}`}>
              <td>{l.partId}</td><td>{l.colorId}</td>
              <td><Input aria-label="수량" type="number" value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) } : x)))} style={{ maxWidth: 80 }} /></td>
              <td><Input aria-label="봉투" type="number" min={1} value={l.bagNo} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, bagNo: Number(e.target.value) } : x)))} style={{ maxWidth: 70 }} /></td>
            </tr>
          ))}</tbody>
        </table>
      )}
      <Field label="봉투별 설명서 쪽 (예: 1:1-2, 2:3-5)">{(id) => <Input id={id} value={bags} onChange={(e) => setBags(e.target.value)} />}</Field>
      <div className="lefa-row" style={{ marginTop: 'var(--lefa-space-2)' }}>
        <Button size="sm" disabled={!lines.length} onClick={() => api<{ id: string; diff: { identical: boolean }; locked: boolean }>('/admin/kit-snapshots', { method: 'POST', body: { releaseId, lines, bags: parsedBags } })
          .then((s) => { setSnapshot(s); onDone(s.diff.identical ? '스냅샷을 만들었습니다 (릴리즈와 동일).' : '스냅샷을 만들었습니다. 릴리즈와 달라 창작자 승인이 필요합니다.'); }, onError)}>스냅샷 만들기</Button>
        {snapshot && !snapshot.locked && <Button size="sm" variant="secondary" onClick={() => api(`/admin/kit-snapshots/${snapshot.id}/lock`, { method: 'POST', body: {} }).then(() => onDone(`스냅샷 ${snapshot.id.slice(0, 8)}를 잠갔습니다.`), onError)}>잠그기</Button>}
      </div>
      {snapshot && <p className="mono" style={{ fontSize: 'var(--lefa-text-xs)' }}>스냅샷 ID: {snapshot.id}</p>}
    </div>
  );
}

function SkuForm({ partners, onDone, onError }: { partners: Partner[]; onDone: (t: string) => void; onError: (e: unknown) => void }) {
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    api('/admin/kit-skus', {
      method: 'POST',
      body: {
        skuCode: f.get('skuCode'), snapshotId: f.get('snapshotId'), partnerId: f.get('partnerId'), title: f.get('title'),
        contents: f.get('contents'), partsOrigin: f.get('partsOrigin'), priceMinor: Number(f.get('price')), shippingMinor: Number(f.get('shipping')),
        ageLabel: f.get('ageLabel'), warnings: String(f.get('warnings') ?? '').split('\n').map((s) => s.trim()).filter(Boolean),
        returnPolicy: f.get('returnPolicy'), royaltyBps: Number(f.get('royalty')) * 100, pilotLimit: Number(f.get('pilotLimit')) || null,
      },
    }).then(() => onDone('키트 상품 초안을 만들었습니다.'), onError);
  }
  return (
    <form className="lefa-panel lefa-stack" onSubmit={submit}>
      <h2>키트 상품</h2>
      <Field label="상품 코드 (대문자·숫자·-)">{(id) => <Input id={id} name="skuCode" required pattern="[A-Z0-9\-]{4,40}" />}</Field>
      <Field label="잠긴 스냅샷 ID">{(id) => <Input id={id} name="snapshotId" required />}</Field>
      <Field label="판매사">{(id) => <Select id={id} name="partnerId">{partners.map((p) => <option key={p.id} value={p.id}>{p.display_name}</option>)}</Select>}</Field>
      <Field label="상품명">{(id) => <Input id={id} name="title" required />}</Field>
      <div className="lefa-row">
        <Field label="구성">{(id) => <Select id={id} name="contents"><option value="full_kit">부품+설명서</option><option value="parts_pack">부품만</option></Select>}</Field>
        <Field label="부품">{(id) => <Select id={id} name="partsOrigin"><option value="genuine_lego">레고 정품</option><option value="compatible">호환</option><option value="mixed">혼합</option></Select>}</Field>
      </div>
      <div className="lefa-row">
        <Field label="가격(원)">{(id) => <Input id={id} name="price" type="number" min={1000} required style={{ maxWidth: 120 }} />}</Field>
        <Field label="배송비(원)">{(id) => <Input id={id} name="shipping" type="number" min={0} required style={{ maxWidth: 110 }} />}</Field>
        <Field label="로열티(%)">{(id) => <Input id={id} name="royalty" type="number" min={0} max={50} defaultValue={10} style={{ maxWidth: 90 }} />}</Field>
        <Field label="시범 한도">{(id) => <Input id={id} name="pilotLimit" type="number" min={1} defaultValue={20} style={{ maxWidth: 90 }} />}</Field>
      </div>
      <Field label="사용 연령 표기">{(id) => <Input id={id} name="ageLabel" placeholder="14세 이상" />}</Field>
      <Field label="주의 문구 (줄마다 하나)">{(id) => <Textarea id={id} name="warnings" rows={2} />}</Field>
      <Field label="반품·누락 정책">{(id) => <Textarea id={id} name="returnPolicy" rows={2} />}</Field>
      <div><Button size="sm" type="submit">초안 만들기</Button></div>
    </form>
  );
}

function PartnerForm({ onCreated, onError }: { onCreated: (secret: string) => void; onError: (e: unknown) => void }) {
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    api<{ webhookSecret: string }>('/admin/kit-partners', {
      method: 'POST',
      body: {
        legalName: f.get('legalName'), displayName: f.get('displayName'), businessNumber: (f.get('businessNumber') as string) || null,
        contractRef: (f.get('contractRef') as string) || null, sellerOfRecord: f.get('sellerOfRecord'), fulfillmentScope: f.get('fulfillmentScope'),
        supportScope: f.get('supportScope'), supportContact: f.get('supportContact'), isDemo: f.get('isDemo') === 'on',
      },
    }).then((r) => onCreated(r.webhookSecret), onError);
  }
  return (
    <form className="lefa-row" style={{ alignItems: 'flex-end', marginTop: 'var(--lefa-space-3)' }} onSubmit={submit}>
      <Field label="법인명">{(id) => <Input id={id} name="legalName" required />}</Field>
      <Field label="표시 이름">{(id) => <Input id={id} name="displayName" required />}</Field>
      <Field label="사업자번호">{(id) => <Input id={id} name="businessNumber" pattern="[0-9]{3}-[0-9]{2}-[0-9]{5}" />}</Field>
      <Field label="계약 번호">{(id) => <Input id={id} name="contractRef" />}</Field>
      <Field label="판매 주체">{(id) => <Select id={id} name="sellerOfRecord"><option value="partner">판매사</option><option value="lefa">LEFA</option></Select>}</Field>
      <Field label="물류">{(id) => <Select id={id} name="fulfillmentScope"><option value="partner_packs_and_ships">판매사 포장·배송</option><option value="lefa_packs_partner_ships">LEFA 포장·판매사 배송</option><option value="lefa_packs_and_ships">LEFA 포장·배송</option></Select>}</Field>
      <Field label="CS">{(id) => <Select id={id} name="supportScope"><option value="partner">판매사</option><option value="lefa">LEFA</option><option value="shared">공동</option></Select>}</Field>
      <Field label="고객 문의처">{(id) => <Input id={id} name="supportContact" required />}</Field>
      <label className="lefa-checkbox"><input type="checkbox" name="isDemo" /><span>테스트</span></label>
      <Button size="sm" type="submit">판매사 등록</Button>
    </form>
  );
}

function ShipmentAction({ s, onDone, onError }: { s: Shipment; onDone: (t: string) => void; onError: (e: unknown) => void }) {
  const [carrier, setCarrier] = useState('');
  const [tracking, setTracking] = useState('');
  const next = NEXT_SHIPMENT[s.state] ?? [];
  if (!next.length) return null;
  return (
    <div className="lefa-row" style={{ gap: 'var(--lefa-space-1)' }}>
      {next.includes('shipped') && <><Input aria-label="택배사" placeholder="택배사" value={carrier} onChange={(e) => setCarrier(e.target.value)} style={{ maxWidth: 100 }} /><Input aria-label="송장" placeholder="송장" value={tracking} onChange={(e) => setTracking(e.target.value)} style={{ maxWidth: 120 }} /></>}
      {next.map((n) => (
        <Button key={n} size="sm" variant={n === 'cancelled' || n === 'returned' ? 'ghost' : 'secondary'}
          onClick={() => api(`/admin/kit-shipments/${s.id}`, { method: 'PATCH', body: { state: n, ...(n === 'shipped' && { carrier, trackingNo: tracking }) } }).then(() => onDone(`배송 상태: ${n}`), onError)}>{n}</Button>
      ))}
    </div>
  );
}

function CaseCard({ c, onDone, onError }: { c: Case; onDone: (t: string) => void; onError: (e: unknown) => void }) {
  const [comment, setComment] = useState('');
  const [tracking, setTracking] = useState('');
  const act = (body: object, t: string) => api(`/admin/kit-support/${c.id}`, { method: 'PATCH', body: { comment, ...body } }).then(() => { setComment(''); onDone(t); }, onError);
  return (
    <div className="lefa-panel" style={{ marginBottom: 'var(--lefa-space-3)' }}>
      <strong>{c.issueType}</strong> · 주문 {c.orderId.slice(0, 8)} · 로트 {c.lotNo ?? '—'} · 담당 {c.handledBy} · <Badge>{c.state}</Badge>
      <p>{c.description}</p>
      {c.parts.length > 0 && <p className="lefa-muted">{c.parts.map((p) => `${p.bagNo ? `${p.bagNo}번 봉투 ` : ''}${p.partId}/${p.colorId} ×${p.qty}`).join(', ')}</p>}
      <ol className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>{c.events.map((e) => <li key={e.id}>{e.source} · {e.state}{e.comment && ` — ${e.comment}`}</li>)}</ol>
      <Field label="처리 메모 (필수)">{(id) => <Textarea id={id} rows={2} value={comment} onChange={(e) => setComment(e.target.value)} />}</Field>
      <div className="lefa-row" style={{ marginTop: 'var(--lefa-space-2)' }}>
        <Button size="sm" variant="secondary" disabled={!comment} onClick={() => act({ state: 'investigating' }, '확인 중으로 바꿨습니다.')}>확인 중</Button>
        <Input aria-label="재발송 송장" placeholder="재발송 송장" value={tracking} onChange={(e) => setTracking(e.target.value)} style={{ maxWidth: 140 }} />
        <Button size="sm" disabled={!comment || !tracking} onClick={() => act({ state: 'replacement_sent', replacement: { carrier: '택배', trackingNo: tracking } }, '부품을 재발송했습니다.')}>부품 재발송</Button>
        <Button size="sm" variant="ghost" disabled={!comment} onClick={() => act({ state: 'closed', resolution: comment }, '종료했습니다.')}>종료</Button>
      </div>
    </div>
  );
}

import { Alert, Badge, Button, EmptyState, Field, Select, Textarea } from '@lefa/ui';
import { useState } from 'react';
import { api, errorText, fmtDate, FRONTEND_URL } from '../api';
import { useLoad } from '../useLoad';

interface ListingRow {
  id: string; status: string; version: string; releaseStatus: string; price: { amount: number }; territory: string; freeUpdates: boolean; supportNote: string;
  creation: { title: string; slug: string }; seller: { displayName: string; verificationState: string };
  blockers: Array<{ code: string; text: string }>;
  rights: Array<{ rightsType: string; scope: Record<string, boolean>; territory: string; validUntil: string | null; reviewState: string; hasEvidence: boolean; ipHolder: string }>;
}
interface SellerRow { id: string; handle: string; displayName: string; businessType: string; legalName: string; businessNumber: string | null; mailOrderNumber: string | null; settlementRef: string; verificationState: string; reviewNote: string | null }

const RIGHTS_TYPE: Record<string, string> = { original: '오리지널', co_creation: '공동 창작', third_party_ip: '타사 IP', licensed: '라이선스' };
const STATES = ['review', 'needs_info', 'active', 'paused', 'rejected', 'removed'];

/**
 * Paid-instruction review (PRD S5 COMR-01): sellers are verified first, then each listing is approved only
 * when its rights record allows paid sale (evidence for third-party IP). The DB re-checks on approval.
 */
export function SalesReviewPage() {
  const [status, setStatus] = useState('review');
  const listings = useLoad(() => api<{ items: ListingRow[] }>(`/admin/listings?status=${status}`), [status]);
  const sellers = useLoad(() => api<{ items: SellerRow[] }>('/admin/sellers?status=pending'), []);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const done = (t: string) => { setMsg({ tone: 'success', text: t }); void listings.reload(); void sellers.reload(); };
  const fail = (e: unknown) => setMsg({ tone: 'danger', text: errorText(e) });
  return (
    <>
      <div className="ops-head">
        <h1>판매 심사</h1>
        <div className="ops-filter">
          <Field label="판매 상태">{(id) => <Select id={id} value={status} onChange={(e) => setStatus(e.target.value)}>{STATES.map((s) => <option key={s} value={s}>{s}</option>)}</Select>}</Field>
        </div>
      </div>
      <p className="lefa-muted">‘무료라서 괜찮다’는 판단은 없습니다. 타사 IP·라이선스 작품은 증빙이 있는 승인된 권리 기록이 있어야 승인됩니다. LEFA는 합법 인증을 발급하지 않고 검토 상태만 기록합니다.</p>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      <h2>판매자 확인 대기</h2>
      {sellers.error && <Alert tone="danger">{sellers.error}</Alert>}
      {sellers.data?.items.length === 0 && <EmptyState title="확인 대기 판매자가 없습니다" />}
      {sellers.data?.items.map((s) => (
        <div key={s.id} className="lefa-panel" style={{ marginBottom: 'var(--lefa-space-3)' }}>
          <strong>{s.displayName}</strong> @{s.handle} · {s.businessType === 'business' ? `사업자 ${s.legalName} (${s.businessNumber})` : `개인 ${s.legalName}`} · 정산 {s.settlementRef}
          <Decision options={[['verified', '확인'], ['rejected', '반려']]} onSubmit={(v, note) => api(`/admin/sellers/${s.id}`, { method: 'PATCH', body: { verificationState: v, note } }).then(() => done('판매자 상태를 바꿨습니다.'), fail)} />
        </div>
      ))}

      <h2>판매 등록</h2>
      {listings.error && <Alert tone="danger">{listings.error}</Alert>}
      {listings.loading && !listings.data && <p className="lefa-muted">불러오는 중…</p>}
      {listings.data?.items.length === 0 && <EmptyState title={`${status} 상태의 판매가 없습니다`} />}
      {listings.data?.items.map((l) => (
        <div key={l.id} className="lefa-panel" style={{ marginBottom: 'var(--lefa-space-3)' }}>
          <div className="lefa-row" style={{ justifyContent: 'space-between' }}>
            <strong><a href={`${FRONTEND_URL}/creations/${l.creation.slug}`} target="_blank" rel="noreferrer">{l.creation.title}</a> v{l.version} · ₩{l.price.amount.toLocaleString('ko-KR')} · {l.territory}</strong>
            <span className="lefa-row" style={{ gap: 'var(--lefa-space-1)' }}>
              <Badge>{l.status}</Badge><Badge tone={l.seller.verificationState === 'verified' ? 'success' : 'warning'}>판매자 {l.seller.displayName}: {l.seller.verificationState}</Badge>
            </span>
          </div>
          <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>릴리즈 {l.releaseStatus} · 무료 업데이트 {l.freeUpdates ? '예' : '아니오'}{l.supportNote && ` · 지원: ${l.supportNote}`}</p>
          <ul style={{ fontSize: 'var(--lefa-text-sm)' }}>
            {l.rights.map((r, i) => (
              <li key={i}>권리 {RIGHTS_TYPE[r.rightsType] ?? r.rightsType} · {r.reviewState} · 유료 판매 {r.scope.paid_sale ? '예' : '아니오'} · {r.territory}{r.validUntil && ` · ~${fmtDate(r.validUntil)}`}{r.ipHolder && ` · 권리자 ${r.ipHolder}`} · 증빙 {r.hasEvidence ? '있음' : '없음'}</li>
            ))}
          </ul>
          {l.blockers.length > 0 ? <Alert tone="warning">승인 불가 사유: {l.blockers.map((b) => b.text).join(' · ')}</Alert> : <Badge tone="success">판매 조건 충족</Badge>}
          <Decision
            options={l.status === 'active' ? [['pause', '판매 중지'], ['remove', '내리기']] : [['approve', '승인'], ['needs_info', '보완 요청'], ['reject', '반려']]}
            onSubmit={(v, note) => api(`/admin/listings/${l.id}`, { method: 'PATCH', body: { decision: v, note } }).then(() => done('처리했습니다.'), fail)} />
        </div>
      ))}
      <Button size="sm" variant="secondary" onClick={() => api<{ paused: number }>('/admin/listings/recheck', { method: 'POST', body: {} }).then((r) => done(`권리·이용허락 만료 점검: ${r.paused}건 중지`), fail)}>
        만료 점검 지금 실행
      </Button>
    </>
  );
}

export function Decision({ options, onSubmit }: { options: Array<[string, string]>; onSubmit: (value: string, note: string) => void }) {
  const [value, setValue] = useState(options[0]![0]);
  const [note, setNote] = useState('');
  return (
    <div className="lefa-stack" style={{ gap: 'var(--lefa-space-2)', marginTop: 'var(--lefa-space-2)' }}>
      <Field label="검토 의견 (필수)">{(id) => <Textarea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      <div className="lefa-row">
        <Select aria-label="결정" value={value} onChange={(e) => setValue(e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        <Button size="sm" disabled={!note.trim()} onClick={() => { onSubmit(value, note.trim()); setNote(''); }}>기록</Button>
      </div>
    </div>
  );
}

import { Alert, Badge, Button, Field, Input, PriceTag, Select, Textarea } from '@lefa/ui';
import { useState } from 'react';
import { Link } from '@/components/Link';
import { Loading } from '@/components/Loading';
import { useApi, useRefresh } from '@/lib/api';
import { apiFetch, errorText } from '@/lib/client';
import { LISTING_STATUS_LABEL, LISTING_STATUS_TONE, SELLER_STATE_LABEL } from '@/lib/commerce';
import { fmtDate } from '@/lib/labels';
import type { Listing, Release, SellerAccount } from '@/lib/types';

interface Grant { id: string; scopes: string[]; territory: string; beginsAt: string; endsAt: string | null; endedAt: string | null; agreementVersion: string }

/**
 * Paid instructions for one creation (PRD S5 §4): seller account → license grant → listing on a release
 * that was never free → review → on sale. Every requirement the server still misses is listed.
 */
export function SalesPanel({ creationId, releases }: { creationId: string; releases: Release[] }) {
  const refresh = useRefresh();
  const seller = useApi<{ seller: SellerAccount | null }>('/sellers/me');
  const grants = useApi<{ agreementVersion: string; items: Grant[] }>(`/creations/${creationId}/license-grants`);
  const listings = useApi<{ items: Listing[] }>(`/creations/${creationId}/listings`);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  if (!seller || !grants || !listings) return <Loading />;
  const s = seller.ok ? seller.data.seller : null;
  const live = grants.ok ? grants.data.items.filter((g) => !g.endedAt && (!g.endsAt || new Date(g.endsAt) > new Date())) : [];
  const items = listings.ok ? listings.data.items : [];
  const listed = new Set(items.filter((l) => !['rejected', 'removed'].includes(l.status)).map((l) => l.releaseId));
  const candidates = releases.filter((r) => ['draft', 'in_review'].includes(r.status) && !listed.has(r.id));
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg(null);
    try { await fn(); setMsg({ tone: 'success', text: ok }); refresh(); } catch (e) { setMsg({ tone: 'danger', text: errorText(e) }); }
  };

  return (
    <div className="lefa-stack" style={{ gap: 'var(--lefa-space-3)' }}>
      <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-sm)' }}>
        유료로 파는 것은 <strong>설명서 파일</strong>뿐이에요. 저작권은 창작자에게 남고, LEFA는 판매를 중개해요. 무료로 공개한 버전은 유료로 바꿀 수 없어서, 새 버전을 만들어 판매를 걸어요.
      </p>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="lefa-row" style={{ justifyContent: 'space-between' }}>
        <span>1. 판매자 정보 {s ? <Badge tone={s.verificationState === 'verified' ? 'success' : 'warning'}>{SELLER_STATE_LABEL[s.verificationState]}</Badge> : <Badge>없음</Badge>}</span>
        <Link href="/studio/sales">{s ? '판매 관리' : '판매자 등록'}</Link>
      </div>
      <div className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }}>
        <span>2. 판매 이용허락 {live.length ? <Badge tone="success">유효</Badge> : <Badge>없음</Badge>}</span>
        {live.map((g) => (
          <div key={g.id} className="lefa-row" style={{ fontSize: 'var(--lefa-text-sm)' }}>
            <span className="lefa-muted">{g.scopes.includes('physical_kit_sales') ? '설명서·키트' : '설명서'} · {g.territory} · {fmtDate(g.beginsAt)}~{g.endsAt ? fmtDate(g.endsAt) : '종료일 없음'} · 조건 {g.agreementVersion}</span>
            <Button size="sm" variant="ghost" onClick={() => {
              if (window.confirm('이용허락을 끝낼까요? 판매 중인 설명서가 바로 멈춰요. 이미 산 사람은 계속 볼 수 있어요.')) void run(() => apiFetch(`/license-grants/${g.id}/end`, { body: {} }), '이용허락을 끝냈어요.');
            }}>끝내기</Button>
          </div>
        ))}
        {!live.length && grants.ok && <GrantForm creationId={creationId} version={grants.data.agreementVersion} onDone={(t) => run(async () => {}, t)} onError={(t) => setMsg({ tone: 'danger', text: t })} />}
      </div>
      <span>3. 판매 등록</span>
      {items.length > 0 && (
        <ul className="list" style={{ gap: 'var(--lefa-space-2)' }}>
          {items.map((l) => (
            <li key={l.id} className="list-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
              <div className="lefa-row" style={{ justifyContent: 'space-between' }}>
                <span>v{l.version} · <PriceTag price={l.price} label="판매가" /></span>
                <Badge tone={LISTING_STATUS_TONE[l.status]}>{LISTING_STATUS_LABEL[l.status]}</Badge>
              </div>
              {l.reviewNote && <span style={{ fontSize: 'var(--lefa-text-sm)' }}>운영 의견: {l.reviewNote}</span>}
              {l.pauseReason && l.status === 'paused' && <span className="bld-tone--warning" style={{ fontSize: 'var(--lefa-text-sm)' }}>{l.pauseReason}</span>}
              {(l.blockers?.length ?? 0) > 0 && l.status !== 'removed' && (
                <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>판매 전 필요한 것: {l.blockers!.map((b) => b.text).join(' · ')}</span>
              )}
              <div className="lefa-row">
                {['draft', 'needs_info'].includes(l.status) && <Button size="sm" onClick={() => run(() => apiFetch(`/listings/${l.id}/submit-review`, { body: {} }), '판매 검토를 요청했어요.')}>판매 검토 요청</Button>}
                {['review', 'rejected'].includes(l.status) && <Button size="sm" variant="secondary" onClick={() => run(() => apiFetch(`/listings/${l.id}/withdraw`, { body: {} }), '초안으로 되돌렸어요.')}>초안으로</Button>}
                {l.status === 'active' && <Button size="sm" variant="secondary" onClick={() => run(() => apiFetch(`/listings/${l.id}/pause`, { body: {} }), '판매를 멈췄어요. 이미 산 사람은 계속 볼 수 있어요.')}>판매 멈추기</Button>}
                {l.status === 'paused' && <Button size="sm" variant="secondary" onClick={() => run(() => apiFetch(`/listings/${l.id}/resume`, { body: {} }), '다시 판매해요.')}>다시 판매</Button>}
                {['draft', 'rejected'].includes(l.status) && <Button size="sm" variant="ghost" onClick={() => run(() => apiFetch(`/listings/${l.id}`, { method: 'DELETE' }), '판매 초안을 지웠어요. 이 버전은 무료로 공개할 수 있어요.')}>지우기</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {s && candidates.length > 0 ? <ListingForm releases={candidates} onDone={(t) => run(async () => {}, t)} onError={(t) => setMsg({ tone: 'danger', text: t })} />
        : s && <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-sm)' }}>판매를 걸 수 있는 버전(초안·검토 중)이 없어요. 릴리즈에서 새 버전을 만들어 주세요.</p>}
    </div>
  );
}

function GrantForm({ creationId, version, onDone, onError }: { creationId: string; version: string; onDone: (t: string) => void; onError: (t: string) => void }) {
  const [agree, setAgree] = useState(false);
  const [kits, setKits] = useState(false);
  const [endsAt, setEndsAt] = useState('');
  return (
    <div className="lefa-stack" style={{ gap: 'var(--lefa-space-2)', fontSize: 'var(--lefa-text-sm)' }}>
      <p style={{ margin: 0 }}>
        이 작품의 설명서 파일을 LEFA가 대한민국에서 유료로 판매(복제·전송)할 수 있도록 허락합니다. 원저작권은 창작자에게 그대로 있고, 언제든 이용허락을 끝낼 수 있어요(이미 판매된 사본은 구매자가 계속 이용). 조건 버전 {version} — 법무 검토 전 초안.
      </p>
      <Field label="이용허락 종료일 (선택)">{(id) => <Input id={id} type="date" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} style={{ maxWidth: 200 }} />}</Field>
      <label className="lefa-checkbox"><input type="checkbox" checked={kits} onChange={(e) => setKits(e.target.checked)} /><span>제휴 판매사가 이 작품을 <strong>실물 키트</strong>로 만들어 파는 것도 허락해요. (별도 권리 범위 ‘실물 키트’ 승인이 따로 필요해요)</span></label>
      <label className="lefa-checkbox"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>위 내용에 동의해요.</span></label>
      <div>
        <Button size="sm" disabled={!agree} onClick={async () => {
          try {
            await apiFetch(`/creations/${creationId}/license-grants`, { body: { scopes: kits ? ['paid_instruction_sales', 'physical_kit_sales'] : ['paid_instruction_sales'], territory: 'KR', endsAt: endsAt ? new Date(`${endsAt}T23:59:59+09:00`).toISOString() : null, agreementVersion: version, agree: true } });
            onDone('판매 이용허락을 저장했어요.');
          } catch (e) { onError(errorText(e)); }
        }}>이용허락 저장</Button>
      </div>
    </div>
  );
}

function ListingForm({ releases, onDone, onError }: { releases: Release[]; onDone: (t: string) => void; onError: (t: string) => void }) {
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      await apiFetch('/listings', { body: { releaseId: f.get('releaseId'), priceMinor: Number(f.get('price')), freeUpdates: f.get('freeUpdates') === 'on', supportNote: String(f.get('supportNote') ?? '') } });
      onDone('판매 초안을 만들었어요. 릴리즈가 공개된 뒤 판매 검토를 요청해 주세요.');
    } catch (err) { onError(errorText(err)); }
  }
  return (
    <form className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }} onSubmit={submit}>
      <div className="lefa-row" style={{ alignItems: 'flex-end' }}>
        <Field label="버전">{(id) => <Select id={id} name="releaseId">{releases.map((r) => <option key={r.id} value={r.id}>v{r.version} ({r.status === 'draft' ? '초안' : '검토 중'})</option>)}</Select>}</Field>
        <Field label="가격 (원)">{(id) => <Input id={id} name="price" type="number" min={100} max={10000000} step={100} defaultValue={5000} required style={{ maxWidth: 140 }} />}</Field>
      </div>
      <label className="lefa-checkbox"><input type="checkbox" name="freeUpdates" defaultChecked /><span>이 버전을 산 사람에게 이후 유료 버전을 무료로 주기</span></label>
      <Field label="지원 안내 (선택)">{(id) => <Textarea id={id} name="supportNote" rows={2} maxLength={1000} placeholder="예: 조립 문제는 ‘막히셨나요?’로 알려 주시면 3일 안에 답할게요." />}</Field>
      <div><Button size="sm" type="submit" variant="secondary">판매 초안 만들기</Button></div>
    </form>
  );
}

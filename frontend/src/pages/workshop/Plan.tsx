import { Alert, Badge, Button, EmptyState, Panel, Select } from '@lefa/ui';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { StartBuildButton } from '@/components/builds/StartBuildButton';
import { Link } from '@/components/Link';
import { Loading } from '@/components/Loading';
import { LoginPrompt } from '@/components/LoginPrompt';
import { CostRows } from '@/components/parts/CostRows';
import { PartCell } from '@/components/parts/PartCell';
import { Warnings } from '@/components/parts/Warnings';
import { useApi, useRefresh, useSession, useTitle } from '@/lib/api';
import { apiFetch, errorText } from '@/lib/client';
import { fmtDateTime } from '@/lib/labels';
import { CHECKLIST_LABEL, fmtMoney, PLAN_STATUS_LABEL, READY_LABEL, STRATEGY_LABEL } from '@/lib/parts';
import type { ChecklistStatus, PlanDetail, PlanLine } from '@/lib/types';
import { NotFound } from '@/pages/NotFound';
import '@/components/build/build.css';

/**
 * Saved procurement plan (PRD S3 §3 /workshop/plans/:id): pinned to one release, with a manual checklist
 * for orders placed elsewhere. LEFA never claims an external order or payment happened.
 */
export function Plan() {
  const { id = '' } = useParams();
  const { me, ready } = useSession();
  const refresh = useRefresh();
  const navigate = useNavigate();
  const r = useApi<PlanDetail>(me ? `/procurement-plans/${id}` : null);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useTitle(r?.ok ? r.data.plan.title : '구매 계획');
  if (!ready) return <Loading />;
  if (!me) return <LoginPrompt next={`/workshop/plans/${id}`} />;
  if (!r) return <Loading />;
  if (!r.ok) return r.status === 404 || r.status === 400 ? <NotFound /> : <EmptyState title="계획을 불러오지 못했어요">{r.error.message}</EmptyState>;
  const { plan, release, newerRelease, summary, lines } = r.data;
  const toBuy = lines.filter((l) => l.needed > 0);
  const done = toBuy.filter((l) => l.checklist && ['received', 'skipped'].includes(l.checklist.status)).length;
  const readyLabel = READY_LABEL[summary.status];

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true); setMsg(null);
    try { await fn(); if (ok) setMsg({ tone: 'success', text: ok }); refresh(); } catch (e) { setMsg({ tone: 'danger', text: errorText(e) }); } finally { setBusy(false); }
  };

  return (
    <>
      <p style={{ margin: 0 }}><Link href="/workshop/preparing">← 준비 중인 작품</Link></p>
      <div className="page-head">
        <div>
          <h1>{plan.title}</h1>
          <p className="lefa-muted" style={{ margin: 0 }}>
            <Link href={`/creations/${release.creation.slug}`}>{release.creation.title}</Link> · v{release.version} 고정 · {STRATEGY_LABEL[plan.strategy]} · 계산 시점 {fmtDateTime(plan.snapshotAt)}
          </p>
        </div>
        <div className="lefa-row" style={{ gap: 'var(--lefa-space-2)' }}>
          <Badge tone={plan.status === 'completed' ? 'success' : plan.status === 'active' ? 'info' : 'neutral'}>{PLAN_STATUS_LABEL[plan.status]}</Badge>
          {release.status === 'published' && <StartBuildButton releaseId={release.id} planId={plan.id} label="조립 시작" size="sm" />}
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => apiFetch(`/procurement-plans/${id}/refresh`, { body: {} }), '지금 컬렉션과 가격 정보로 다시 계산했어요. 체크리스트는 그대로예요.')}>다시 계산</Button>
          <a className="lefa-btn lefa-btn--secondary lefa-btn--sm" href={`/api/v1/procurement-plans/${id}?format=csv`} download>CSV</a>
          {plan.status === 'active'
            ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => apiFetch(`/procurement-plans/${id}`, { method: 'PATCH', body: { status: 'completed' } }), '준비 완료로 표시했어요.')}>준비 완료로 표시</Button>
            : <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => apiFetch(`/procurement-plans/${id}`, { method: 'PATCH', body: { status: 'active' } }))}>다시 준비 중으로</Button>}
          <Button size="sm" variant="danger" disabled={busy} onClick={() => {
            if (window.confirm('이 구매 계획을 지울까요?')) void run(async () => { await apiFetch(`/procurement-plans/${id}`, { method: 'DELETE' }); navigate('/workshop/preparing'); });
          }}>지우기</Button>
        </div>
      </div>
      {msg && <div style={{ marginBottom: 'var(--lefa-space-4)' }}><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      <div className="lefa-stack">
        {newerRelease && (
          <Alert tone="info">
            창작자가 v{newerRelease.version}을 공개했어요. 이 계획은 v{release.version} 그대로예요.
            새 버전으로 만들려면 <Link href={`/creations/${release.creation.slug}/prepare`}>새 구매 계획</Link>을 만들어 주세요.
          </Alert>
        )}
        {release.status !== 'published' && <Alert tone="warning">이 릴리즈는 지금 공개 중이 아니에요 ({release.status}). 기록은 그대로 남아 있어요.</Alert>}
        <Alert tone={readyLabel.tone}>{readyLabel.text}</Alert>
        <div className="two-col">
          <Panel>
            <h2>예상 비용 <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>(계산 시점 기준)</span></h2>
            <CostRows costs={summary.costs} />
            <Warnings codes={summary.quote.warnings} />
          </Panel>
          <Panel>
            <h2>외부 주문 체크리스트</h2>
            <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
              주문은 각 판매처에서 직접 해요. 이 표시는 내가 적는 기록일 뿐, LEFA가 주문이나 결제를 확인한 것이 아니에요.
            </p>
            <div className="bld-totals"><span>살 부품 {toBuy.length}종 중 <strong>{done}</strong>종 받았거나 정리함</span></div>
            {summary.quote.sellers.length > 0 && (
              <ul className="list" style={{ marginTop: 'var(--lefa-space-3)' }}>
                {summary.quote.sellers.map((s) => (
                  <li key={s.id} className="list-item">
                    <span><strong>{s.name}</strong> {s.isDemo && <Badge tone="warning">테스트 데이터</Badge>} <span className="lefa-muted">{s.lines}종 {s.qty}개 · 부품 {s.subtotal.status === 'estimated' ? '약 ' : ''}{s.subtotal.amount != null ? fmtMoney(s.subtotal.amount) : '미확인'}</span></span>
                    {s.website && !s.isDemo && <a className="lefa-btn lefa-btn--ghost lefa-btn--sm" href={s.website} target="_blank" rel="noopener noreferrer">판매처 열기 ↗</a>}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <section className="bld-section" aria-labelledby="plan-lines">
          <h2 id="plan-lines">부품별 준비 상황</h2>
          <div className="lefa-table-wrap">
            <table className="lefa-table bld-table">
              <thead><tr><th scope="col">부품</th><th scope="col" className="bld-num">필요</th><th scope="col" className="bld-num">가진 것</th><th scope="col" className="bld-num">살 것</th><th scope="col">살 곳 (예상)</th><th scope="col">내 기록</th></tr></thead>
              <tbody>{lines.map((l) => <PlanRow key={l.id} planId={id} line={l} />)}</tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}

function PlanRow({ planId, line: l }: { planId: string; line: PlanLine }) {
  const [status, setStatus] = useState<ChecklistStatus | undefined>(l.checklist?.status);
  const [error, setError] = useState(false);
  const change = async (s: ChecklistStatus) => {
    const prev = status;
    setStatus(s); setError(false);
    try { await apiFetch(`/procurement-plans/${planId}/checklist/${l.id}`, { method: 'PATCH', body: { manualStatus: s } }); } catch { setStatus(prev); setError(true); }
  };
  return (
    <tr>
      <td><PartCell {...l} />{l.optional && <Badge>예비·선택</Badge>}</td>
      <td className="bld-num">{l.required}</td>
      <td className="bld-num">{l.owned + l.alt}</td>
      <td className="bld-num"><strong>{l.needed}</strong></td>
      <td style={{ fontSize: 'var(--lefa-text-xs)' }}>
        {l.needed > 0 && (l.allocations.length ? l.allocations.map((a) => <div key={a.sellerId}>{a.sellerName} ×{a.qty}{a.stale && ' (오래된 정보)'}</div>) : <span className="lefa-muted">판매 정보 미확인</span>)}
      </td>
      <td>
        {status && (
          <>
            <Select value={status} onChange={(e) => change(e.target.value as ChecklistStatus)} aria-label={`${l.partId} 구매 기록`}>
              {Object.entries(CHECKLIST_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
            {error && <span className="bld-tone--danger" role="alert" style={{ fontSize: 'var(--lefa-text-xs)' }}>저장하지 못했어요</span>}
          </>
        )}
      </td>
    </tr>
  );
}

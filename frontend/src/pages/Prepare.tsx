import { Alert, Badge, Button, ButtonLink, EmptyState, Panel } from '@lefa/ui';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { StartBuildButton } from '@/components/builds/StartBuildButton';
import { Link } from '@/components/Link';
import { Loading } from '@/components/Loading';
import { CostRows } from '@/components/parts/CostRows';
import { PartCell } from '@/components/parts/PartCell';
import { Warnings } from '@/components/parts/Warnings';
import { useApi, useSession, useTitle } from '@/lib/api';
import { apiFetch, errorText } from '@/lib/client';
import { ALT_KIND_LABEL, fmtMoney, READY_LABEL, STRATEGY_HELP, STRATEGY_LABEL } from '@/lib/parts';
import type { CollectionSummary, CreationDetail, Preparation, PrepareRequest, Strategy } from '@/lib/types';
import { NotFound } from './NotFound';
import '@/components/build/build.css';

const STEPS = ['가진 부품', '조건', '부족분·비용', '구매 준비'] as const;

const DEFAULTS: PrepareRequest = {
  owned: 'none', conditions: ['new', 'used'], allocations: ['free'], includeOptional: false, allowAlternatives: false, region: 'KR', strategy: 'total_cost',
};

/**
 * 부품 준비 마법사 (PRT-03, PRD S3 §3): works without knowing any part numbers.
 * Step 1 defaults to "없어요"; nothing is bought here — LEFA only prepares the list and links out.
 */
export function Prepare() {
  const { slug = '' } = useParams();
  const c = useApi<CreationDetail>(`/creations/${encodeURIComponent(slug)}`);
  useTitle(c?.ok ? `${c.data.creation.title} 부품 준비` : '부품 준비');
  const [step, setStep] = useState(0);
  const [prefs, setPrefs] = useState<PrepareRequest>(DEFAULTS);

  if (!c) return <Loading />;
  if (!c.ok) return c.status === 404 || c.status === 400 ? <NotFound /> : <EmptyState title="작품을 불러오지 못했어요">{c.error.message}</EmptyState>;
  const { creation, build } = c.data;
  if (!build.available || !build.releaseId) {
    return <EmptyState title="아직 준비할 수 있는 작품이 아니에요" action={<ButtonLink as={Link} href={`/creations/${creation.slug}`} variant="secondary">작품으로 돌아가기</ButtonLink>}>{build.reason}</EmptyState>;
  }
  const set = (patch: Partial<PrepareRequest>) => setPrefs((p) => ({ ...p, ...patch }));

  return (
    <>
      <p style={{ margin: 0 }}><Link href={`/creations/${creation.slug}`}>← {creation.title}</Link></p>
      <h1>부품 준비하기 <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-md)' }}>v{build.version} 기준</span></h1>
      <ol className="steps" aria-label="진행 단계">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined}>
            <span className="steps__num">{i + 1}</span>
            {i < step ? <button type="button" className="linklike" onClick={() => setStep(i)}>{s}</button> : s}
          </li>
        ))}
      </ol>
      {step === 0 && <StepOwned prefs={prefs} set={set} next={() => setStep(1)} />}
      {step === 1 && <StepConditions prefs={prefs} set={set} next={() => setStep(2)} />}
      {step >= 2 && <StepReview releaseId={build.releaseId} prefs={prefs} set={set} step={step} next={() => setStep(3)} />}
    </>
  );
}

function StepOwned({ prefs, set, next }: { prefs: PrepareRequest; set: (p: Partial<PrepareRequest>) => void; next: () => void }) {
  const { me } = useSession();
  const cols = useApi<{ items: CollectionSummary[] }>(me ? '/collections' : null);
  const has = prefs.owned === 'collections';
  const items = cols?.ok ? cols.data.items : [];
  const chosen = prefs.collectionIds ?? items.map((c) => c.id);
  return (
    <Panel>
      <fieldset className="lefa-stack" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend><h2 style={{ margin: 0 }}>집에 레고 부품이 있나요?</h2></legend>
        <label className="lefa-checkbox"><input type="radio" name="owned" checked={!has} onChange={() => set({ owned: 'none', collectionIds: undefined })} />
          <span><strong>없어요</strong> — 처음 시작해요. 필요한 부품을 전부 보여 드릴게요.</span></label>
        <label className="lefa-checkbox"><input type="radio" name="owned" checked={has} onChange={() => set({ owned: 'collections' })} />
          <span><strong>있어요</strong> — 내 컬렉션에 적어 둔 부품만큼 빼고 계산해요.</span></label>
      </fieldset>
      {has && !me && <Alert tone="info">가진 부품을 빼려면 <Link href="/login?next=/parts/collections">로그인</Link>하고 컬렉션에 부품을 적어 주세요.</Alert>}
      {has && me && cols && (items.length === 0 ? (
        <Alert tone="info">아직 컬렉션이 없어요. <Link href="/parts/collections">내 컬렉션</Link>에서 부품을 적거나 CSV로 가져온 뒤 다시 와 주세요.</Alert>
      ) : (
        <fieldset className="scope-grid" style={{ marginTop: 'var(--lefa-space-4)' }}>
          <legend>뺄 컬렉션</legend>
          {items.map((c) => (
            <label key={c.id} className="lefa-checkbox">
              <input type="checkbox" checked={chosen.includes(c.id)}
                onChange={(e) => set({ collectionIds: e.target.checked ? [...chosen, c.id] : chosen.filter((x) => x !== c.id) })} />
              <span>{c.name} <span className="lefa-muted">{c.pieces.toLocaleString('ko-KR')}개</span></span>
            </label>
          ))}
        </fieldset>
      ))}
      <div style={{ marginTop: 'var(--lefa-space-4)' }}>
        <Button onClick={next} disabled={has && (!me || !items.length || !chosen.length)}>다음</Button>
      </div>
    </Panel>
  );
}

function toggle<T>(list: T[], v: T, on: boolean) { return on ? [...new Set([...list, v])] : list.filter((x) => x !== v); }

function StepConditions({ prefs, set, next }: { prefs: PrepareRequest; set: (p: Partial<PrepareRequest>) => void; next: () => void }) {
  return (
    <Panel>
      <div className="lefa-stack">
        <h2 style={{ margin: 0 }}>어떤 조건으로 준비할까요?</h2>
        {prefs.owned === 'collections' && (
          <fieldset className="scope-grid">
            <legend>가진 부품 중 쓸 수 있는 것</legend>
            <label className="lefa-checkbox"><input type="checkbox" checked={prefs.conditions.includes('used')} onChange={(e) => set({ conditions: toggle(prefs.conditions, 'used', e.target.checked) })} /><span>중고 부품</span></label>
            <label className="lefa-checkbox"><input type="checkbox" checked={prefs.conditions.includes('damaged')} onChange={(e) => set({ conditions: toggle(prefs.conditions, 'damaged', e.target.checked) })} /><span>손상된 부품도 쓸게요</span></label>
            <label className="lefa-checkbox"><input type="checkbox" checked={prefs.allocations.includes('in_set')} onChange={(e) => set({ allocations: toggle(prefs.allocations, 'in_set', e.target.checked) })} /><span>다른 세트에 들어 있는 부품도 꺼내 쓸게요</span></label>
          </fieldset>
        )}
        <fieldset className="lefa-stack" style={{ border: 0, padding: 0, margin: 0, gap: 'var(--lefa-space-2)' }}>
          <legend className="lefa-field__label">원래 부품 그대로 만들까요?</legend>
          <label className="lefa-checkbox"><input type="radio" name="alt" checked={!prefs.allowAlternatives} onChange={() => set({ allowAlternatives: false })} /><span><strong>원형 유지</strong> — 설명서와 같은 부품만 써요. (추천)</span></label>
          <label className="lefa-checkbox"><input type="radio" name="alt" checked={prefs.allowAlternatives} onChange={() => set({ allowAlternatives: true })} /><span><strong>대체 부품 허용</strong> — 창작자가 허락한 대체 부품을 가지고 있으면 그걸로 채워요. 구조를 받치는 부품은 창작자가 승인한 경우에만 바꿔요.</span></label>
        </fieldset>
        <label className="lefa-checkbox"><input type="checkbox" checked={prefs.includeOptional} onChange={(e) => set({ includeOptional: e.target.checked })} /><span>예비·선택 부품도 준비할게요</span></label>
        <fieldset className="lefa-stack" style={{ border: 0, padding: 0, margin: 0, gap: 'var(--lefa-space-2)' }}>
          <legend className="lefa-field__label">살 곳을 고르는 기준</legend>
          {(Object.keys(STRATEGY_LABEL) as Strategy[]).map((s) => (
            <label key={s} className="lefa-checkbox"><input type="radio" name="strategy" checked={prefs.strategy === s} onChange={() => set({ strategy: s })} />
              <span><strong>{STRATEGY_LABEL[s]}</strong> — {STRATEGY_HELP[s]}</span></label>
          ))}
        </fieldset>
        <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-sm)' }}>배송 지역: 대한민국 (현재 지원 지역). 정확한 주소는 묻지 않아요.</p>
        <div><Button onClick={next}>부족한 부품 보기</Button></div>
      </div>
    </Panel>
  );
}

function StepReview({ releaseId, prefs, set, step, next }: { releaseId: string; prefs: PrepareRequest; set: (p: Partial<PrepareRequest>) => void; step: number; next: () => void }) {
  const { me } = useSession();
  const navigate = useNavigate();
  const [p, setP] = useState<Preparation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const body = JSON.stringify(prefs);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    apiFetch<Preparation>(`/releases/${releaseId}/prepare/preview`, { body: JSON.parse(body) })
      .then((r) => { if (!cancelled) setP(r); })
      .catch((e) => { if (!cancelled) setError(errorText(e)); });
    return () => { cancelled = true; };
  }, [releaseId, body]);

  async function downloadCsv() {
    const res = await fetch(`/api/v1/releases/${releaseId}/prepare/preview?format=csv`, {
      method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body,
    });
    if (!res.ok) return setError('목록을 내려받지 못했어요.');
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: `부족부품-${p?.release.creation.slug ?? 'list'}-v${p?.release.version ?? ''}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  }

  async function save() {
    setSaving(true);
    try {
      const r = await apiFetch<{ plan: { id: string } }>('/procurement-plans', { body: { releaseId, preferences: prefs } });
      navigate(`/workshop/plans/${r.plan.id}`);
    } catch (e) { setError(errorText(e)); setSaving(false); }
  }

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!p) return <Loading label="부족한 부품을 계산하는 중…" />;
  const ready = READY_LABEL[p.status];
  const lines = showAll ? p.lines : p.lines.filter((l) => l.needed > 0 || !l.known);

  return (
    <div className="lefa-stack">
      {p.newerRelease && <Alert tone="info">v{p.newerRelease.version}이 새로 나왔어요. 이 계산은 v{p.release.version} 기준이에요.</Alert>}
      <Panel>
        <div className="lefa-stack" style={{ gap: 'var(--lefa-space-3)' }}>
          <Alert tone={ready.tone}>{ready.text}</Alert>
          <div className="bld-totals" aria-label="준비 현황">
            <span>필요 <strong>{p.totals.required.toLocaleString('ko-KR')}</strong>개</span>
            <span>가진 부품으로 채움 <strong>{p.totals.covered.toLocaleString('ko-KR')}</strong>개 ({Math.round(p.totals.coverageRatio * 100)}%)</span>
            <span>더 필요 <strong>{p.totals.needed.toLocaleString('ko-KR')}</strong>개</span>
            {p.totals.optionalSkipped > 0 && <span className="lefa-muted">예비·선택 {p.totals.optionalSkipped}행 제외</span>}
          </div>
          <progress max={1} value={p.totals.coverageRatio} aria-label="가진 부품으로 채운 비율" style={{ width: '100%' }} />
        </div>
      </Panel>

      <div className="two-col">
        <Panel>
          <h2>예상 비용</h2>
          <CostRows costs={p.costs} />
          <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>
            ‘가장 싼 가격’이 아니라 확인된 조건에서의 예상 비용이에요.
            {p.quote.snapshotAt && ` 가격·재고 정보 시점: ${new Date(p.quote.snapshotAt).toLocaleString('ko-KR')}.`} 실제 금액은 판매처에서 확인해 주세요.
          </p>
          <Warnings codes={p.quote.warnings} />
        </Panel>
        <Panel>
          <h2>살 곳 고르는 기준 비교</h2>
          <ul className="list" style={{ gap: 'var(--lefa-space-2)' }}>
            {p.compare.map((c) => (
              <li key={c.strategy} className="list-item">
                <label className="lefa-checkbox" style={{ flex: '1 1 100%' }}>
                  <input type="radio" name="cmp" checked={prefs.strategy === c.strategy} onChange={() => set({ strategy: c.strategy })} />
                  <span>
                    <strong>{STRATEGY_LABEL[c.strategy]}</strong>
                    <br />
                    <span className="lefa-muted">판매점 {c.sellerCount}곳 · 못 구한 부품 {c.unfilledQty}개 · </span>
                    {c.comparable ? `합계 ${c.total.status === 'estimated' ? '약 ' : ''}${fmtMoney(c.total.amount!, c.total.currency)}` : <span className="lefa-muted">합계 비교 불가 (미확인 항목)</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)', marginBottom: 0 }}>합계에 미확인 항목이 있는 기준은 순위를 매기지 않아요.</p>
        </Panel>
      </div>

      <section className="bld-section" aria-labelledby="need-title">
        <div className="lefa-row" style={{ justifyContent: 'space-between' }}>
          <h2 id="need-title">{showAll ? '전체 부품' : '더 필요한 부품'}</h2>
          <Button size="sm" variant="ghost" onClick={() => setShowAll(!showAll)}>{showAll ? '부족한 것만 보기' : '전체 보기'}</Button>
        </div>
        {lines.length === 0 ? <p className="lefa-muted">더 살 부품이 없어요.</p> : (
          <div className="lefa-table-wrap">
            <table className="lefa-table bld-table">
              <caption className="lefa-sr-only">부품별 필요·보유·부족 수량</caption>
              <thead><tr><th scope="col">부품</th><th scope="col" className="bld-num">필요</th><th scope="col" className="bld-num">가진 것</th><th scope="col" className="bld-num">더 필요</th><th scope="col">살 곳 (예상)</th></tr></thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={`${l.partId}-${l.colorId}-${l.optional}`}>
                    <td>
                      <PartCell {...l} />
                      {l.optional && <Badge>예비·선택</Badge>}
                      {l.viaAlternatives.map((a) => <div key={`${a.partId}-${a.colorId}`} className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>대체({ALT_KIND_LABEL[a.kind]}): {a.partId} {a.colorName ?? `색 ${a.colorId}`} ×{a.qty}</div>)}
                    </td>
                    <td className="bld-num">{l.required}</td>
                    <td className="bld-num">{l.owned + l.viaAlternatives.reduce((s, a) => s + a.qty, 0)}</td>
                    <td className="bld-num"><strong>{l.needed}</strong></td>
                    <td style={{ fontSize: 'var(--lefa-text-xs)' }}>
                      {l.needed === 0 ? '' : l.allocations.length === 0 ? <span className="lefa-muted">판매 정보 미확인</span>
                        : l.allocations.map((a) => (
                          <div key={a.sellerId}>{a.sellerName} ×{a.qty} · {a.unitPrice.status === 'estimated' ? '약 ' : ''}{fmtMoney(a.unitPrice.amount!, a.unitPrice.currency)}/개{a.stale && <Badge tone="warning">오래된 정보</Badge>}</div>
                        ))}
                      {l.needed > 0 && l.allocations.reduce((s, a) => s + a.qty, 0) < l.needed && l.allocations.length > 0 && <div className="bld-tone--warning">{l.needed - l.allocations.reduce((s, a) => s + a.qty, 0)}개는 판매 정보 없음</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {p.suggestions.length > 0 && (
          <Alert tone="info">
            가지고 있는 부품 중 대체할 수 있는 것이 있어요:
            <ul style={{ margin: 'var(--lefa-space-1) 0 0', paddingLeft: 'var(--lefa-space-4)' }}>
              {p.suggestions.map((s) => (
                <li key={`${s.fromPartId}-${s.fromColorId}-${s.toPartId}-${s.toColorId}`}>
                  {s.fromPartId}(색 {s.fromColorId}) 대신 {s.toPartId}(색 {s.toColorId}) · {ALT_KIND_LABEL[s.kind]}
                  {s.reason === 'not_allowed' ? ' — 조건에서 ‘대체 부품 허용’을 고르면 적용돼요.' : ' — 구조 부품이라 창작자 승인 전에는 바꾸지 않아요.'}
                  {s.notes && <span className="lefa-muted"> ({s.notes})</span>}
                </li>
              ))}
            </ul>
          </Alert>
        )}
      </section>

      {step === 2 && <div><Button onClick={next}>다음: 구매 준비</Button></div>}
      {step === 3 && (
        <Panel>
          <div className="lefa-stack">
            <h2 style={{ margin: 0 }}>구매 준비</h2>
            <p style={{ margin: 0 }}>
              LEFA는 부품을 팔거나 결제를 받지 않아요. 아래 판매처 사이트에서 직접 주문하고, 주문·결제·배송은 각 판매처의 정책을 따릅니다.
            </p>
            {p.quote.sellers.length > 0 && (
              <ul className="list">
                {p.quote.sellers.map((s) => (
                  <li key={s.id} className="list-item">
                    <div>
                      <strong>{s.name}</strong> {s.isDemo && <Badge tone="warning">테스트 데이터 · 실제 판매처 아님</Badge>}
                      <div className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
                        {s.lines}종 {s.qty}개{s.minOrderMet === false && ` · 최소 주문 ${fmtMoney(s.minOrderMinor!)} 미달`}
                      </div>
                    </div>
                    {s.website && !s.isDemo && <a className="lefa-btn lefa-btn--secondary lefa-btn--sm" href={s.website} target="_blank" rel="noopener noreferrer">{s.name}에서 주문하기 ↗</a>}
                  </li>
                ))}
              </ul>
            )}
            <div className="lefa-row">
              {me ? <Button onClick={save} disabled={saving}>내 구매 계획으로 저장</Button>
                : <ButtonLink as={Link} href={`/login?next=${encodeURIComponent(location.pathname)}`}>로그인하고 계획 저장</ButtonLink>}
              <Button variant="secondary" onClick={downloadCsv}>부족 부품 목록 CSV</Button>
              <StartBuildButton releaseId={releaseId} variant="secondary" label="부품이 있다면 바로 조립하기" />
            </div>
            <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-xs)' }}>
              저장한 계획은 v{p.release.version}에 고정돼요. 창작자가 새 버전을 내도 바뀌지 않고, 새 버전이 나왔다고 알려 드려요.
            </p>
          </div>
        </Panel>
      )}
    </div>
  );
}

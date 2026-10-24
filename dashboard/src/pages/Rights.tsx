import { Alert, Badge, Button, EmptyState, Field, Panel, Select, StatusBadge } from '@lefa/ui';
import { useState } from 'react';
import { api, errorText, fmtDate, FRONTEND_URL } from '../api';
import { RIGHTS_STATUS_LABEL, RIGHTS_STATUSES, RIGHTS_TYPE, SCOPES } from '../labels';
import { type ActionOption, ReviewAction } from '../ReviewAction';
import { useLoad } from '../useLoad';

interface RightsRow {
  id: string; creationId: string; rightsType: string; scope: Record<string, boolean>; ipHolder: string;
  territory: string; validUntil: string | null; evidenceAssetId: string | null; declaration: string;
  reviewState: string; reviewNote: string | null; reviewedAt: string | null; updatedAt: string;
  creation: { title: string; slug: string; ownerHandle: string };
}

function actionsFor(state: string): ActionOption[] {
  if (state === 'submitted') {
    return [
      { value: 'approved', label: '승인', variant: 'primary' },
      { value: 'needs_info', label: '보완 요청' },
      { value: 'rejected', label: '반려', destructive: true },
    ];
  }
  if (state === 'approved') return [{ value: 'revoked', label: '승인 철회', destructive: true }];
  return [];
}

function EvidenceButton({ assetId }: { assetId: string }) {
  const [err, setErr] = useState<string | null>(null);
  async function open() {
    setErr(null);
    try {
      const a = await api<{ downloadUrl: string | null; status: string }>(`/assets/${assetId}`);
      if (!a.downloadUrl) { setErr(`증빙 파일을 열 수 없습니다 (상태: ${a.status}).`); return; }
      window.open(a.downloadUrl, '_blank', 'noopener');
    } catch (e) {
      setErr(errorText(e));
    }
  }
  return (
    <span className="lefa-row">
      <Button size="sm" variant="secondary" onClick={() => void open()}>증빙 열기</Button>
      {err && <span className="lefa-field__error">{err}</span>}
    </span>
  );
}

export function RightsPage() {
  const [status, setStatus] = useState('');
  const { data, error, loading, reload } = useLoad(
    () => api<{ items: RightsRow[] }>(`/admin/reviews?type=rights${status ? `&status=${status}` : ''}`),
    [status],
  );

  return (
    <>
      <div className="ops-head">
        <h1>권리 검토</h1>
        <div className="ops-filter">
          <Field label="상태">
            {(id) => (
              <Select id={id} value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">미결 전체 (검토 요청·보완 요청)</option>
                {RIGHTS_STATUSES.map((s) => <option key={s} value={s}>{RIGHTS_STATUS_LABEL[s]}</option>)}
              </Select>
            )}
          </Field>
        </div>
      </div>
      <Alert tone="info">권리 승인은 LEFA 내부 검토 기록이며 법적 ‘합법 인증’이 아닙니다. 사진 게시·모델 공개·설명서 배포·유료 판매·실물 키트는 각각 별도로 판단합니다.</Alert>
      {error && <Alert tone="danger">{error}</Alert>}
      {loading && !data && <p className="lefa-muted">불러오는 중…</p>}
      {data && data.items.length === 0 && <EmptyState title="검토할 권리 기록이 없습니다" />}
      <div className="ops-rights" style={{ marginTop: 'var(--lefa-space-4)' }}>
        {data?.items.map((r) => (
          <Panel key={r.id}>
            <div className="ops-head">
              <h2 style={{ margin: 0 }}>
                <a href={`${FRONTEND_URL}/creations/${r.creation.slug}`} target="_blank" rel="noopener noreferrer">{r.creation.title}</a>
              </h2>
              <StatusBadge status={r.reviewState} />
            </div>
            <dl className="ops-dl">
              <dt>창작자</dt><dd>@{r.creation.ownerHandle}</dd>
              <dt>권리 유형</dt><dd>{RIGHTS_TYPE[r.rightsType] ?? r.rightsType}</dd>
              {r.ipHolder && <><dt>원권리자</dt><dd>{r.ipHolder}</dd></>}
              <dt>허락 범위</dt>
              <dd className="ops-scope">
                {SCOPES.map(([k, label]) => (
                  <Badge key={k} tone={r.scope?.[k] ? 'success' : 'neutral'}>{label}: {r.scope?.[k] ? '예' : '아니오'}</Badge>
                ))}
              </dd>
              <dt>지역</dt><dd>{r.territory}</dd>
              <dt>유효기간</dt><dd>{r.validUntil ?? '기한 없음'}</dd>
              <dt>증빙</dt><dd>{r.evidenceAssetId ? <EvidenceButton assetId={r.evidenceAssetId} /> : <span className="lefa-muted">없음</span>}</dd>
              <dt>최종 변경</dt><dd>{fmtDate(r.updatedAt)}</dd>
              {r.reviewNote && <><dt>이전 검토 의견</dt><dd className="ops-pre">{r.reviewNote}</dd></>}
            </dl>
            <h3 style={{ marginTop: 'var(--lefa-space-4)' }}>창작자 선언</h3>
            <p className="ops-pre">{r.declaration || <span className="lefa-muted">(없음)</span>}</p>
            <ReviewAction
              options={actionsFor(r.reviewState)}
              onSubmit={async (reviewState, note) => {
                await api(`/admin/reviews/rights/${r.id}`, { method: 'PATCH', body: { reviewState, note } });
                await reload();
              }}
            />
          </Panel>
        ))}
      </div>
    </>
  );
}

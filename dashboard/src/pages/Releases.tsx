import { Alert, EmptyState, Field, Select, StatusBadge } from '@lefa/ui';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, fmtDate } from '../api';
import { RELEASE_STATUS_LABEL, RELEASE_STATUSES } from '../labels';
import { useLoad } from '../useLoad';

interface ReleaseRow {
  id: string; version: string; status: string; changelog: string; updatedAt: string; publishedAt: string | null;
  creation: { title: string; slug: string; ownerHandle: string };
}

export function ReleasesPage() {
  const [status, setStatus] = useState('in_review');
  const navigate = useNavigate();
  const { data, error, loading } = useLoad(
    () => api<{ items: ReleaseRow[] }>(`/admin/reviews?type=releases&status=${status}&limit=100`),
    [status],
  );
  return (
    <>
      <div className="ops-head">
        <h1>릴리즈 검토</h1>
        <div className="ops-filter">
          <Field label="상태">
            {(id) => (
              <Select id={id} value={status} onChange={(e) => setStatus(e.target.value)}>
                {RELEASE_STATUSES.map((s) => <option key={s} value={s}>{RELEASE_STATUS_LABEL[s]}</option>)}
              </Select>
            )}
          </Field>
        </div>
      </div>
      <p className="lefa-muted">
        검토 중인 릴리즈는 설명서·부품표·Build Ready 검사를 확인한 뒤 승인합니다. 배포 중인 릴리즈도 열어서 실물 조립·설명서 일치 검토를 남길 수 있어요.
      </p>
      {error && <Alert tone="danger">{error}</Alert>}
      {loading && !data && <p className="lefa-muted">불러오는 중…</p>}
      {data && data.items.length === 0 && <EmptyState title={`${RELEASE_STATUS_LABEL[status]} 상태의 릴리즈가 없습니다`} />}
      {data && data.items.length > 0 && (
        <div className="lefa-table-wrap">
          <table className="lefa-table">
            <thead><tr><th>작품</th><th>버전</th><th>창작자</th><th>상태</th><th>최종 변경</th></tr></thead>
            <tbody>
              {data.items.map((r) => (
                <tr key={r.id} className="ops-clickrow" onClick={() => navigate(`/releases/${r.id}`)}>
                  <td><a href={`/releases/${r.id}`} onClick={(e) => { e.preventDefault(); navigate(`/releases/${r.id}`); }}>{r.creation.title}</a></td>
                  <td>v{r.version}</td>
                  <td>@{r.creation.ownerHandle}</td>
                  <td><StatusBadge status={r.status} /></td>
                  <td>{fmtDate(r.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

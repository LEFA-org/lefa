import { Alert, Badge, EmptyState, Field, Select, StatusBadge } from '@lefa/ui';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, fmtDate } from '../api';
import { CASE_STATUS_LABEL, CASE_STATUSES, OBJECT_TYPE, REASON } from '../labels';
import { useLoad } from '../useLoad';

interface CaseRow {
  id: string; caseNumber: string; objectType: string; objectId: string | null; objectUrl: string | null;
  reason: string; priority: string; status: string; escalatedTo: string | null; createdAt: string;
  respondentSubmittedAt: string | null;
}

export function CasesPage() {
  const [status, setStatus] = useState('');
  const navigate = useNavigate();
  const { data, error, loading } = useLoad(
    () => api<{ items: CaseRow[] }>(`/admin/reviews?type=cases${status ? `&status=${status}` : ''}`),
    [status],
  );

  return (
    <>
      <div className="ops-head">
        <h1>신고 큐</h1>
        <div className="ops-filter">
          <Field label="상태">
            {(id) => (
              <Select id={id} value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">미결 전체</option>
                {CASE_STATUSES.map((s) => <option key={s} value={s}>{CASE_STATUS_LABEL[s]}</option>)}
              </Select>
            )}
          </Field>
        </div>
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      {loading && !data && <p className="lefa-muted">불러오는 중…</p>}
      {data && data.items.length === 0 && <EmptyState title="처리할 신고가 없습니다">선택한 상태의 신고가 없습니다.</EmptyState>}
      {data && data.items.length > 0 && (
        <div className="lefa-table-wrap">
          <table className="lefa-table">
            <thead>
              <tr><th>접수번호</th><th>사유</th><th>우선순위</th><th>상태</th><th>대상</th><th>접수일</th></tr>
            </thead>
            <tbody>
              {data.items.map((c) => (
                <tr key={c.id} className="ops-clickrow" onClick={() => navigate(`/cases/${c.id}`)}>
                  <td><a href={`/cases/${c.id}`} onClick={(e) => { e.preventDefault(); navigate(`/cases/${c.id}`); }}>{c.caseNumber}</a></td>
                  <td>{REASON[c.reason] ?? c.reason}</td>
                  <td>{c.priority === 'high' ? <Badge tone="danger">높음</Badge> : <Badge>보통</Badge>}</td>
                  <td>
                    <div className="lefa-row" style={{ gap: 4 }}>
                      <StatusBadge status={c.status} />
                      {c.escalatedTo && <Badge tone="info">에스컬레이션</Badge>}
                      {c.respondentSubmittedAt && <Badge tone="info">소명 접수</Badge>}
                    </div>
                  </td>
                  <td>{OBJECT_TYPE[c.objectType] ?? c.objectType}</td>
                  <td>{fmtDate(c.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

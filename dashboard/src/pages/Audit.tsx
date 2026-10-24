import { Alert, Button, EmptyState, Field, Input, Select } from '@lefa/ui';
import { type FormEvent, useState } from 'react';
import { api, fmtDate } from '../api';
import { useLoad } from '../useLoad';

interface AuditRow {
  id: string; actorId: string | null; actorHandle: string | null; action: string;
  objectType: string; objectId: string | null; metadata: Record<string, unknown>; createdAt: string;
}

const OBJECT_TYPES = ['creation', 'release', 'asset', 'rights_record', 'moderation_case', 'user'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function AuditPage() {
  const [objectType, setObjectType] = useState('');
  const [objectIdInput, setObjectIdInput] = useState('');
  const [filter, setFilter] = useState({ objectType: '', objectId: '' });
  const [inputError, setInputError] = useState<string | null>(null);

  const { data, error, loading } = useLoad(() => {
    const p = new URLSearchParams({ limit: '100' });
    if (filter.objectType) p.set('objectType', filter.objectType);
    if (filter.objectId) p.set('objectId', filter.objectId);
    return api<{ items: AuditRow[] }>(`/admin/audit?${p}`);
  }, [filter.objectType, filter.objectId]);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const oid = objectIdInput.trim();
    if (oid && !UUID_RE.test(oid)) { setInputError('대상 ID는 UUID 형식이어야 합니다.'); return; }
    setInputError(null);
    setFilter({ objectType, objectId: oid });
  }

  return (
    <>
      <div className="ops-head"><h1>감사 로그</h1></div>
      <form className="ops-filter" onSubmit={onSubmit} style={{ marginBottom: 'var(--lefa-space-4)' }}>
        <Field label="대상 유형">
          {(id) => (
            <Select id={id} value={objectType} onChange={(e) => setObjectType(e.target.value)}>
              <option value="">전체</option>
              {OBJECT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          )}
        </Field>
        <Field label="대상 ID" error={inputError ?? undefined}>
          {(id, d) => <Input id={id} aria-describedby={d} value={objectIdInput} onChange={(e) => setObjectIdInput(e.target.value)} placeholder="UUID" />}
        </Field>
        <Button type="submit" variant="secondary">조회</Button>
      </form>
      {error && <Alert tone="danger">{error}</Alert>}
      {loading && !data && <p className="lefa-muted">불러오는 중…</p>}
      {data && data.items.length === 0 && <EmptyState title="기록이 없습니다" />}
      {data && data.items.length > 0 && (
        <div className="lefa-table-wrap">
          <table className="lefa-table">
            <thead><tr><th>시각</th><th>행위자</th><th>액션</th><th>대상</th><th>메타데이터</th></tr></thead>
            <tbody>
              {data.items.map((e) => (
                <tr key={e.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(e.createdAt)}</td>
                  <td>{e.actorHandle ? `@${e.actorHandle}` : <span className="lefa-muted">시스템/비회원</span>}</td>
                  <td><code>{e.action}</code></td>
                  <td>
                    <div>{e.objectType}</div>
                    {e.objectId && (
                      <button type="button" className="lefa-btn lefa-btn--ghost lefa-btn--sm" style={{ padding: 0, minHeight: 0 }}
                        title="이 대상으로 필터" onClick={() => { setObjectType(e.objectType); setObjectIdInput(e.objectId!); setFilter({ objectType: e.objectType, objectId: e.objectId! }); }}>
                        <code style={{ fontSize: 'var(--lefa-text-xs)' }}>{e.objectId.slice(0, 8)}…</code>
                      </button>
                    )}
                  </td>
                  <td>
                    {Object.keys(e.metadata ?? {}).length > 0 ? (
                      <details><summary className="lefa-muted">보기</summary><pre className="ops-json">{JSON.stringify(e.metadata, null, 2)}</pre></details>
                    ) : <span className="lefa-muted">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

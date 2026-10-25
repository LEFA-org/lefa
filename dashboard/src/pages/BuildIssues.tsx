import { Alert, Badge, Button, EmptyState, Field, Select, Textarea } from '@lefa/ui';
import { useState } from 'react';
import { api, errorText, fmtDate, FRONTEND_URL } from '../api';
import { useLoad } from '../useLoad';

interface Issue {
  id: string; category: string; description: string; page: number; status: string; visibility: string; blocking: boolean;
  creatorResponse: string | null; escalatedAt: string | null; hidden: boolean; createdAt: string;
  release: { version: string }; creation: { slug: string; title: string }; reporter: { handle: string } | null;
}

const CATEGORY: Record<string, string> = { missing_part: '부품 부족', instruction_error: '설명서 오류', unstable_build: '조립 불안정', hard_to_read: '읽기 어려움', other: '기타' };
const STATUS: Record<string, string> = { open: '접수됨', acknowledged: '확인 중', resolved: '해결됨', wont_fix: '수정 안 함' };
const FILTERS = { escalated: '운영 확인 요청', open: '처리 중', hidden: '숨김', all: '전체' } as const;

/**
 * Build issue escalations (PRD S4 EXP-04): reporters or creators asked ops to step in. Staff can hide a
 * report (e.g. personal data) or set its status; every action needs a note and lands in the issue trail.
 */
export function BuildIssuesPage() {
  const [filter, setFilter] = useState<keyof typeof FILTERS>('escalated');
  const { data, error, loading, reload } = useLoad(() => api<{ items: Issue[] }>(`/admin/build-issues?filter=${filter}`), [filter]);
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  return (
    <>
      <div className="ops-head">
        <h1>조립 문제</h1>
        <div className="ops-filter">
          <Field label="보기">{(id) => <Select id={id} value={filter} onChange={(e) => setFilter(e.target.value as keyof typeof FILTERS)}>{Object.entries(FILTERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
        </div>
      </div>
      <p className="lefa-muted">답변은 창작자가 합니다. 운영팀은 개인 정보·악성 신고를 숨기거나, 창작자가 응답하지 않을 때 상태를 정리합니다.</p>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
      {loading && !data && <p className="lefa-muted">불러오는 중…</p>}
      {data && data.items.length === 0 && <EmptyState title={`${FILTERS[filter]} 항목이 없습니다`} />}
      {data && data.items.length > 0 && (
        <ul className="lefa-stack" style={{ listStyle: 'none', padding: 0 }}>
          {data.items.map((i) => (
            <li key={i.id} className="lefa-panel">
              <div className="lefa-row" style={{ justifyContent: 'space-between' }}>
                <strong>
                  <a href={`${FRONTEND_URL}/creations/${i.creation.slug}`} target="_blank" rel="noreferrer">{i.creation.title}</a> · v{i.release.version} · {i.page}쪽 · {CATEGORY[i.category]}
                </strong>
                <span className="lefa-row" style={{ gap: 'var(--lefa-space-1)' }}>
                  <Badge tone={i.status === 'resolved' ? 'success' : 'info'}>{STATUS[i.status]}</Badge>
                  {i.escalatedAt && <Badge tone="warning">확인 요청 {fmtDate(i.escalatedAt)}</Badge>}
                  {i.hidden && <Badge tone="danger">숨김</Badge>}
                </span>
              </div>
              <p style={{ whiteSpace: 'pre-wrap' }}>{i.description}</p>
              {i.creatorResponse && <p className="lefa-muted">창작자 답변: {i.creatorResponse}</p>}
              <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>신고자 @{i.reporter?.handle} · {fmtDate(i.createdAt)} · {i.visibility === 'public' ? '해결 시 공개 허용' : '비공개'}</p>
              <StaffAction issue={i} onDone={(t) => { setMsg({ tone: 'success', text: t }); void reload(); }} onError={(e) => setMsg({ tone: 'danger', text: errorText(e) })} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function StaffAction({ issue, onDone, onError }: { issue: Issue; onDone: (t: string) => void; onError: (e: unknown) => void }) {
  const [note, setNote] = useState('');
  const [status, setStatus] = useState('');
  const send = (body: object, text: string) => api(`/admin/build-issues/${issue.id}`, { method: 'PATCH', body: { ...body, note } }).then(() => { setNote(''); onDone(text); }, onError);
  return (
    <div className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }}>
      <Field label="처리 메모 (필수, 처리 기록에 남음)">{(id) => <Textarea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      <div className="lefa-row">
        <Select aria-label="상태 변경" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">상태 그대로</option>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Button size="sm" disabled={!note.trim()} onClick={() => send(status ? { status } : {}, '처리 메모를 남겼습니다.')}>기록</Button>
        <Button size="sm" variant={issue.hidden ? 'secondary' : 'danger'} disabled={!note.trim()} onClick={() => send({ hidden: !issue.hidden }, issue.hidden ? '다시 보이게 했습니다.' : '숨겼습니다.')}>
          {issue.hidden ? '숨김 해제' : '숨기기'}
        </Button>
      </div>
    </div>
  );
}

import { Alert, Badge, Button, EmptyState, Field, Panel, Select, Textarea } from '@lefa/ui';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Link } from '@/components/Link';
import { Loading } from '@/components/Loading';
import { LoginPrompt } from '@/components/LoginPrompt';
import { useApi, useRefresh, useSession, useTitle } from '@/lib/api';
import { eventLabel, ISSUE_CATEGORY_LABEL, ISSUE_STATUS_LABEL, ISSUE_STATUS_TONE } from '@/lib/builds';
import { apiFetch, errorText } from '@/lib/client';
import { fmtDateTime } from '@/lib/labels';
import type { BuildIssue, IssueEvent, IssueStatus } from '@/lib/types';
import { NotFound } from './NotFound';

/**
 * One build issue, as seen by the reporter, the creator or staff (EXP-04). The creator answers and sets
 * the status; the reporter decides whether a resolved report may be shown publicly (without their name).
 */
export function IssueDetail() {
  const { id = '' } = useParams();
  const { me, ready } = useSession();
  const refresh = useRefresh();
  const r = useApi<{ issue: BuildIssue; events: IssueEvent[] }>(me ? `/build-issues/${id}` : null);
  const [error, setError] = useState<string | null>(null);
  useTitle('조립 문제');
  if (!ready) return <Loading />;
  if (!me) return <LoginPrompt next={`/issues/${id}`} />;
  if (!r) return <Loading />;
  if (!r.ok) return r.status === 404 || r.status === 400 ? <NotFound /> : <EmptyState title="불러오지 못했어요">{r.error.message}</EmptyState>;
  const { issue: i, events } = r.data;
  const run = async (fn: () => Promise<unknown>) => { setError(null); try { await fn(); refresh(); } catch (e) { setError(errorText(e)); } };
  const creator = i.viewerRole === 'creator';

  return (
    <>
      <p style={{ margin: 0 }}>
        {creator ? <Link href={`/studio/${i.creation.id}/issues`}>← 조립 문제함</Link> : <Link href="/workshop/building">← 조립 중</Link>}
      </p>
      <div className="page-head">
        <div>
          <h1>{ISSUE_CATEGORY_LABEL[i.category]} <Badge tone={ISSUE_STATUS_TONE[i.status]}>{ISSUE_STATUS_LABEL[i.status]}</Badge></h1>
          <p className="lefa-muted" style={{ margin: 0 }}>
            <Link href={`/creations/${i.creation.slug}`}>{i.creation.title}</Link> · v{i.release.version} · {i.page}쪽 ({i.file.filename ?? '설명서'} {i.filePage}쪽)
            {i.reporter && <> · 신고자 @{i.reporter.handle}</>} · {fmtDateTime(i.createdAt)}
          </p>
        </div>
        <div className="lefa-row" style={{ gap: 'var(--lefa-space-1)' }}>
          {i.blocking && <Badge tone="warning">진행 막힘</Badge>}
          {i.escalatedAt && <Badge tone="info">운영팀 확인 요청됨</Badge>}
          {i.hidden && <Badge tone="danger">운영팀이 숨김</Badge>}
          <Badge>{i.visibility === 'public' ? '해결 시 공개 허용' : '비공개'}</Badge>
        </div>
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="two-col">
        <div className="lefa-stack">
          <Panel>
            <p className="plain-text">{i.description}</p>
            {i.photoUrl && <img src={i.photoUrl} alt="신고에 첨부한 사진" style={{ maxWidth: '100%', borderRadius: 'var(--lefa-radius)', marginTop: 'var(--lefa-space-3)' }} />}
            {i.creatorResponse && <Alert tone="success"><strong>창작자 답변</strong><br /><span className="plain-text">{i.creatorResponse}</span></Alert>}
          </Panel>
          <Panel>
            <h2 style={{ fontSize: 'var(--lefa-text-md)' }}>처리 기록</h2>
            <ol className="timeline">
              {events.map((e) => (
                <li key={e.id} className="timeline__item">
                  <time className="timeline__date" dateTime={e.createdAt}>{fmtDateTime(e.createdAt)}</time>
                  <div><strong>{eventLabel(e.state)}</strong>{e.actor && <span className="lefa-muted"> · @{e.actor.handle}</span>}{e.comment && <p className="plain-text">{e.comment}</p>}</div>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
        <div className="lefa-stack">
          {creator && <CreatorAnswer issue={i} run={run} />}
          {i.viewerRole === 'reporter' && (
            <Panel>
              <h2 style={{ fontSize: 'var(--lefa-text-md)' }}>공개 여부</h2>
              <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>해결된 뒤 다른 조립자에게 해결 사례로 보여 줄지 정해요. 내 이름은 표시되지 않아요.</p>
              <Button size="sm" variant="secondary" onClick={() => run(() => apiFetch(`/build-issues/${i.id}`, { method: 'PATCH', body: { visibility: i.visibility === 'public' ? 'private' : 'public' } }))}>
                {i.visibility === 'public' ? '비공개로 바꾸기' : '해결 시 공개 허용'}
              </Button>
            </Panel>
          )}
          <Panel>
            <Comment id={i.id} run={run} />
            {!i.escalatedAt && i.viewerRole !== 'staff' && (
              <div style={{ marginTop: 'var(--lefa-space-4)' }}>
                <Button size="sm" variant="ghost" onClick={() => {
                  if (window.confirm('운영팀에 확인을 요청할까요? 한 번만 요청할 수 있어요.')) void run(() => apiFetch(`/build-issues/${i.id}/escalate`, { body: {} }));
                }}>운영팀에 확인 요청</Button>
              </div>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

function CreatorAnswer({ issue, run }: { issue: BuildIssue; run: (fn: () => Promise<unknown>) => Promise<void> }) {
  const [status, setStatus] = useState<IssueStatus>(issue.status === 'open' ? 'acknowledged' : issue.status);
  const [response, setResponse] = useState(issue.creatorResponse ?? '');
  return (
    <Panel>
      <form className="lefa-stack" style={{ gap: 'var(--lefa-space-3)' }} onSubmit={(e) => {
        e.preventDefault();
        void run(() => apiFetch(`/build-issues/${issue.id}`, { method: 'PATCH', body: { status, ...(response.trim() && { response: response.trim() }) } }));
      }}>
        <h2 style={{ fontSize: 'var(--lefa-text-md)', margin: 0 }}>답변하기</h2>
        <Field label="상태">{(id) => <Select id={id} value={status} onChange={(e) => setStatus(e.target.value as IssueStatus)}>{Object.entries(ISSUE_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
        <Field label="답변" hint="해결 방법이나 수정 버전 안내. 신고자에게 알림이 가요.">{(id, d) => <Textarea id={id} aria-describedby={d} rows={4} maxLength={2000} value={response} onChange={(e) => setResponse(e.target.value)} />}</Field>
        <div><Button size="sm" type="submit">저장</Button></div>
        <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-xs)' }}>설명서를 고쳐야 한다면 Studio에서 새 버전을 만들어 주세요. 이미 조립 중인 사람에게는 새 버전 안내가 가요.</p>
      </form>
    </Panel>
  );
}

function Comment({ id, run }: { id: string; run: (fn: () => Promise<unknown>) => Promise<void> }) {
  const [text, setText] = useState('');
  return (
    <form className="lefa-stack" style={{ gap: 'var(--lefa-space-2)' }} onSubmit={(e) => { e.preventDefault(); void run(async () => { await apiFetch(`/build-issues/${id}/comments`, { body: { comment: text } }); setText(''); }); }}>
      <Field label="댓글">{(fid) => <Textarea id={fid} rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} required />}</Field>
      <div><Button size="sm" type="submit" variant="secondary">남기기</Button></div>
    </form>
  );
}

import { useState } from 'react';
import { Alert, Badge, Button, ButtonLink, EmptyState, type Tone } from '@lefa/ui';
import { DiffSummary } from '@/components/build/ReleaseHistory';
import { Link } from '@/components/Link';
import { Loading } from '@/components/Loading';
import { LoginPrompt } from '@/components/LoginPrompt';
import { useApi, useRefresh, useSession, useTitle } from '@/lib/api';
import { apiFetch, errorText } from '@/lib/client';
import { fmtDateTime } from '@/lib/labels';
import type { LitorJob, ReleaseDiff } from '@/lib/types';

const STATUS: Record<LitorJob['status'], [string, Tone]> = {
  draft_created: ['비공개 초안 만듦', 'success'],
  failed: ['받지 못함', 'danger'],
  discarded: ['버림', 'neutral'],
};

/** What Litor sent and what LEFA did with it (ECO-02/03). Nothing here is public until the creator submits. */
export function StudioLitor() {
  useTitle('Litor에서 보낸 초안');
  const { me, ready } = useSession();
  const r = useApi<{ items: LitorJob[] }>(me ? '/integrations/litor/publish-jobs' : null);
  if (!ready) return <Loading />;
  if (!me) return <LoginPrompt next="/studio/litor" />;
  if (!r) return <Loading />;
  if (!r.ok) return <EmptyState title="불러오지 못했어요">{r.error.message}</EmptyState>;
  return (
    <>
      <p style={{ margin: 0 }}><Link href="/studio">← Studio</Link></p>
      <div className="page-head"><h1>Litor에서 보낸 초안</h1></div>
      <p className="lefa-muted">
        Litor에서 보낸 작품은 항상 <strong>비공개 초안</strong>으로 만들어져요. 이미 공개된 버전은 바뀌지 않고, 설명서를 붙이고 검토를 요청해야 공개돼요.
        연결은 <Link href="/settings#litor">설정 › Litor 연결</Link>에서 관리해요.
      </p>
      {r.data.items.length === 0
        ? <EmptyState title="아직 보낸 작품이 없어요">Litor에서 ‘LEFA로 보내기’를 누르면 이곳에 결과가 쌓여요.</EmptyState>
        : <ul className="list">{r.data.items.map((j) => <JobItem key={j.id} job={j} />)}</ul>}
    </>
  );
}

function JobItem({ job }: { job: LitorJob }) {
  const refresh = useRefresh();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const detail = useApi<{ diff: ReleaseDiff | null }>(open && job.releaseId ? `/integrations/litor/publish-jobs/${job.id}` : null);
  const [label, tone] = STATUS[job.status];
  return (
    <li className="list-item" style={{ display: 'block' }}>
      <div className="lefa-row" style={{ justifyContent: 'space-between' }}>
        <div>
          <strong>{job.projectRef}</strong> <Badge tone={tone}>{label}</Badge>
          <div className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>
            {fmtDateTime(job.createdAt)} · 렌더 {job.manifest.renders}장{job.manifest.stepGraph && ' · 단계 데이터'}{job.manifest.revisionDelta && ' · 제작 기록'}
          </div>
        </div>
        <div className="lefa-row" style={{ gap: 'var(--lefa-space-1)' }}>
          {job.status === 'draft_created' && job.creationId && job.releaseId && (
            <ButtonLink as={Link} href={`/studio/${job.creationId}/releases/${job.releaseId}`} variant="secondary" size="sm">초안 열기</ButtonLink>
          )}
          <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '접기' : '자세히'}</Button>
        </div>
      </div>
      {job.errorDetail && <Alert tone="danger">{job.errorDetail.message} <span className="lefa-muted mono">({job.errorCode})</span></Alert>}
      {open && (
        <div className="lefa-stack" style={{ gap: 'var(--lefa-space-2)', marginTop: 'var(--lefa-space-2)' }}>
          {error && <Alert tone="danger">{error}</Alert>}
          {job.warnings.length > 0 && (
            <ul className="lefa-stack" style={{ gap: 'var(--lefa-space-1)', margin: 0, paddingLeft: 'var(--lefa-space-4)' }}>
              {job.warnings.map((w, i) => (
                <li key={i} style={{ fontSize: 'var(--lefa-text-sm)' }}>
                  {w.message}
                  {w.limit && <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}> ({w.source === 'litor' ? 'Litor 분석' : 'LEFA 점검'} · {w.limit})</span>}
                  {w.errors && <ul>{w.errors.slice(0, 5).map((e, k) => <li key={k} className="lefa-muted">{e.message}</li>)}</ul>}
                </li>
              ))}
            </ul>
          )}
          {job.errorDetail?.detail != null && (
            <pre className="mono lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)', whiteSpace: 'pre-wrap', margin: 0 }}>{JSON.stringify(job.errorDetail.detail, null, 2).slice(0, 2000)}</pre>
          )}
          {detail?.ok && detail.data.diff && <div><strong style={{ fontSize: 'var(--lefa-text-sm)' }}>공개된 이전 버전과 비교</strong><DiffSummary diff={detail.data.diff} /></div>}
          {job.status === 'draft_created' && (
            <div>
              <Button size="sm" variant="secondary" onClick={async () => {
                if (!window.confirm('이 초안 버전을 버릴까요? 이전에 공개된 버전은 그대로예요.')) return;
                try { await apiFetch(`/integrations/litor/publish-jobs/${job.id}/discard`, { body: {} }); refresh(); } catch (e) { setError(errorText(e)); }
              }}>초안 버리기</Button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

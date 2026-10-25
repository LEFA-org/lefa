import { Badge, EmptyState } from '@lefa/ui';
import { useParams, useSearchParams } from 'react-router-dom';
import { Link } from '@/components/Link';
import { Loading } from '@/components/Loading';
import { LoginPrompt } from '@/components/LoginPrompt';
import { useApi, useSession, useTitle } from '@/lib/api';
import { ISSUE_CATEGORY_LABEL, ISSUE_STATUS_LABEL, ISSUE_STATUS_TONE } from '@/lib/builds';
import { fmtDateTime } from '@/lib/labels';
import type { BuildIssue, IssueStatus } from '@/lib/types';
import { NotFound } from '@/pages/NotFound';

const FILTERS: Array<IssueStatus | 'all'> = ['all', 'open', 'acknowledged', 'resolved', 'wont_fix'];

/** Creator inbox for build issues on one creation (EXP-04): open ones first, each linked to its page. */
export function StudioIssues() {
  useTitle('조립 문제함');
  const { id = '' } = useParams();
  const [sp] = useSearchParams();
  const status = (FILTERS as string[]).includes(sp.get('status') ?? '') ? sp.get('status')! : 'all';
  const { me, ready } = useSession();
  const r = useApi<{ items: BuildIssue[]; counts: Record<string, number> }>(me ? `/studio/creations/${id}/issues?status=${status}` : null);
  if (!ready) return <Loading />;
  if (!me) return <LoginPrompt next={`/studio/${id}/issues`} />;
  if (!r) return <Loading />;
  if (!r.ok) return r.status === 404 || r.status === 400 ? <NotFound /> : <EmptyState title="불러오지 못했어요">{r.error.message}</EmptyState>;
  const { items, counts } = r.data;
  return (
    <>
      <p style={{ margin: 0 }}><Link href={`/studio/${id}`}>← 작품 편집</Link></p>
      <div className="page-head"><h1>조립 문제함</h1></div>
      <nav className="chips" aria-label="상태" style={{ marginBottom: 'var(--lefa-space-4)' }}>
        {FILTERS.map((f) => (
          <Link key={f} className="chip" href={`/studio/${id}/issues${f === 'all' ? '' : `?status=${f}`}`} aria-current={status === f}>
            {f === 'all' ? '전체' : ISSUE_STATUS_LABEL[f]} {f !== 'all' && <span className="lefa-muted">{counts[f] ?? 0}</span>}
          </Link>
        ))}
      </nav>
      {items.length === 0 ? <EmptyState title="알려진 문제가 없어요">조립하던 사람이 ‘막히셨나요?’로 알린 문제가 이곳에 모여요.</EmptyState> : (
        <ul className="list">
          {items.map((i) => (
            <li key={i.id} className="list-item">
              <div style={{ flex: '1 1 300px' }}>
                <Link href={`/issues/${i.id}`}><strong>v{i.release.version} · {i.page}쪽 · {ISSUE_CATEGORY_LABEL[i.category]}</strong></Link>
                <p className="plain-text lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>{i.description.length > 140 ? `${i.description.slice(0, 140)}…` : i.description}</p>
                <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>@{i.reporter?.handle} · {fmtDateTime(i.createdAt)}</span>
              </div>
              <div className="lefa-row" style={{ gap: 'var(--lefa-space-1)' }}>
                {i.blocking && <Badge tone="warning">진행 막힘</Badge>}
                {i.escalatedAt && <Badge tone="info">운영팀 확인 요청</Badge>}
                <Badge tone={ISSUE_STATUS_TONE[i.status]}>{ISSUE_STATUS_LABEL[i.status]}</Badge>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

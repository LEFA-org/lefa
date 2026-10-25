import { Link } from '@/components/Link';
import { ButtonLink, EmptyState, Grid, StatusBadge } from '@lefa/ui';
import { CaseStatement } from '@/components/CaseStatement';
import { CreationCard } from '@/components/CreationCard';
import { LoginPrompt } from '@/components/LoginPrompt';
import { BecomeCreator } from '@/components/SettingsForms';
import { Loading } from '@/components/Loading';
import { useApi, useSession, useTitle } from '@/lib/api';
import { fmtDate, OBJECT_TYPE_LABEL, REASON_LABEL } from '@/lib/labels';
import type { CaseItem, Creation } from '@/lib/types';

export function Studio() {
  useTitle('Studio');
  const { me, ready } = useSession();
  const mine = useApi<{ items: Creation[] }>(me ? '/studio/creations' : null);
  const cases = useApi<{ items: CaseItem[] }>(me ? '/studio/cases' : null);
  if (!ready) return <Loading />;
  if (!me) return <><h1>Studio</h1><LoginPrompt next="/studio" /></>;
  if (!mine || !cases) return <Loading />;
  const isCreator = me.roles.includes('creator');
  return (
    <>
      <div className="page-head">
        <h1>Studio</h1>
        {isCreator && <div className="lefa-row"><ButtonLink as={Link} href="/studio/litor" variant="secondary">Litor 초안</ButtonLink><ButtonLink as={Link} href="/studio/sales" variant="secondary">판매 관리</ButtonLink><ButtonLink as={Link} href="/create">새 작품 올리기</ButtonLink></div>}
      </div>
      {!isCreator && (
        <div style={{ marginBottom: 'var(--lefa-space-5)' }}>
          <EmptyState title="아직 창작자가 아니에요" action={<BecomeCreator />}>창작자 기능을 켜면 작품 초안을 만들 수 있어요.</EmptyState>
        </div>
      )}

      <section className="section" aria-labelledby="my-creations">
        <h2 id="my-creations">내 작품</h2>
        {!mine.ok ? (
          <EmptyState title="불러오지 못했어요">{mine.error.message}</EmptyState>
        ) : mine.data.items.length === 0 ? (
          <EmptyState title="아직 작품이 없어요">첫 작품을 올려 포트폴리오를 시작해 보세요.</EmptyState>
        ) : (
          <Grid>{mine.data.items.map((c) => <CreationCard key={c.id} c={c} href={`/studio/${c.id}`} showStatus />)}</Grid>
        )}
      </section>

      <section className="section" aria-labelledby="my-cases">
        <h2 id="my-cases">내 작품 관련 신고</h2>
        {!cases.ok ? (
          <EmptyState title="불러오지 못했어요">{cases.error.message}</EmptyState>
        ) : cases.data.items.length === 0 ? (
          <p className="lefa-muted">조치가 필요한 신고가 없어요.</p>
        ) : (
          <ul className="list">
            {cases.data.items.map((c) => (
              <li key={c.id} className="list-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                <div className="lefa-row" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <strong className="mono">{c.caseNumber}</strong>
                    <div className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
                      {OBJECT_TYPE_LABEL[c.objectType]} · {REASON_LABEL[c.reason] ?? c.reason} · {fmtDate(c.createdAt)}
                    </div>
                  </div>
                  <StatusBadge status={c.status} />
                </div>
                {c.details && <p className="creation__summary" style={{ margin: 0 }}>{c.details}</p>}
                {['temporary_action', 'awaiting_response'].includes(c.status)
                  ? <CaseStatement caseId={c.id} existing={c.respondentStatement} />
                  : c.respondentStatement && <p className="lefa-muted" style={{ margin: 0 }}>제출한 소명: {c.respondentStatement}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

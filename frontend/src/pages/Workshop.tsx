import { Link } from '@/components/Link';
import { useParams } from 'react-router-dom';
import { Badge, ButtonLink, EmptyState, Grid } from '@lefa/ui';
import { CreationCard } from '@/components/CreationCard';
import { LinkTabs } from '@/components/LinkTabs';
import { LoginPrompt } from '@/components/LoginPrompt';
import { Loading } from '@/components/Loading';
import { useApi, useSession, useTitle } from '@/lib/api';
import { NotFound } from '@/pages/NotFound';
import { fmtDate } from '@/lib/labels';
import { PLAN_STATUS_LABEL, READY_LABEL } from '@/lib/parts';
import type { Creation, PlanSummary } from '@/lib/types';

const TABS = [
  { id: 'saved', label: '저장' },
  { id: 'my-creations', label: '내 작품' },
  { id: 'preparing', label: '준비 중' },
  { id: 'building', label: '조립 중', empty: '조립 중인 작품이 없어요', body: '설명서를 보며 조립하던 단계부터 이어서 할 수 있게 될 예정이에요.' },
  { id: 'done', label: '완성', empty: '완성한 작품이 없어요', body: '완성한 작품과 후기가 이곳에 기록됩니다.' },
  { id: 'library', label: '자료함', empty: '자료함이 비어 있어요', body: '받은 설명서와 부품 목록을 보관하는 곳이에요.' },
] as const;

export function WorkshopTab() {
  useTitle('Workshop');
  const { tab: id } = useParams();
  const { me, ready } = useSession();
  const tab = TABS.find((t) => t.id === id);
  if (!tab) return <NotFound />;
  if (!ready) return <Loading />;
  if (!me) return <><h1>Workshop</h1><LoginPrompt next={`/workshop/${tab.id}`} message="Workshop은 로그인 후 이용할 수 있어요." /></>;
  return (
    <>
      <h1>Workshop</h1>
      <LinkTabs label="Workshop" active={tab.id} items={TABS.map((t) => ({ id: t.id, label: t.label, href: `/workshop/${t.id}` }))}>
        {tab.id === 'saved' ? <Saved /> : tab.id === 'preparing' ? <Preparing /> : tab.id === 'my-creations' ? <Mine isCreator={me.roles.includes('creator')} /> : (
          <EmptyState title={tab.empty} action={<ButtonLink as={Link} href="/explore" variant="secondary">작품 둘러보기</ButtonLink>}>{tab.body}</EmptyState>
        )}
      </LinkTabs>
    </>
  );
}

function Saved() {
  const r = useApi<{ items: Creation[] }>('/me/saved');
  if (!r) return <Loading />;
  if (!r.ok) return <EmptyState title="불러오지 못했어요">{r.error.message}</EmptyState>;
  if (!r.data.items.length) {
    return <EmptyState title="저장한 작품이 없어요" action={<ButtonLink as={Link} href="/explore" variant="secondary">작품 둘러보기</ButtonLink>}>마음에 드는 작품의 ‘저장’을 누르면 이곳에 모여요. 숨겨지거나 보관된 작품은 목록에서 빠져요.</EmptyState>;
  }
  return <Grid>{r.data.items.map((c) => <CreationCard key={c.id} c={c} />)}</Grid>;
}

function Mine({ isCreator }: { isCreator: boolean }) {
  const r = useApi<{ items: Creation[] }>(isCreator ? '/studio/creations' : null);
  if (!isCreator) return <EmptyState title="아직 창작자가 아니에요" action={<ButtonLink as={Link} href="/settings" variant="secondary">창작자 시작하기</ButtonLink>} />;
  if (!r) return <Loading />;
  if (!r.ok) return <EmptyState title="불러오지 못했어요">{r.error.message}</EmptyState>;
  if (!r.data.items.length) return <EmptyState title="아직 올린 작품이 없어요" action={<ButtonLink as={Link} href="/create">작품 올리기</ButtonLink>} />;
  return <Grid>{r.data.items.map((c) => <CreationCard key={c.id} c={c} href={`/studio/${c.id}`} showStatus />)}</Grid>;
}

/** Saved procurement plans (S3), each pinned to the release it was made for. */
function Preparing() {
  const r = useApi<{ items: PlanSummary[] }>('/procurement-plans');
  if (!r) return <Loading />;
  if (!r.ok) return <EmptyState title="불러오지 못했어요">{r.error.message}</EmptyState>;
  if (!r.data.items.length) {
    return (
      <EmptyState title="준비 중인 작품이 없어요" action={<ButtonLink as={Link} href="/explore?buildable=1" variant="secondary">만들 수 있는 작품 보기</ButtonLink>}>
        작품 페이지에서 ‘이 작품 만들어보기’를 누르면 부족한 부품을 계산하고 구매 계획으로 저장할 수 있어요.
      </EmptyState>
    );
  }
  return (
    <ul className="list">
      {r.data.items.map((p) => (
        <li key={p.id} className="list-item">
          <div className="lefa-row" style={{ flex: '1 1 280px', flexWrap: 'nowrap' }}>
            {p.release?.creation.coverThumbUrl && <img src={p.release.creation.coverThumbUrl} alt="" width={96} height={72} style={{ borderRadius: 'var(--lefa-radius-sm)', objectFit: 'cover' }} />}
            <div>
              <Link href={`/workshop/plans/${p.id}`}><strong>{p.title}</strong></Link>
              <div className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
                v{p.release?.version} · 살 부품 {p.toBuy}개 · 체크 {p.checklist.done}/{p.checklist.items} · {fmtDate(p.updatedAt)}
              </div>
            </div>
          </div>
          <div className="lefa-row" style={{ gap: 'var(--lefa-space-2)' }}>
            <Badge tone={READY_LABEL[p.readiness].tone}>{p.readiness === 'ready' ? '부품 준비 완료' : p.readiness === 'uncertain' ? '확인 필요' : '부족 부품 있음'}</Badge>
            <Badge tone={p.status === 'completed' ? 'success' : 'neutral'}>{PLAN_STATUS_LABEL[p.status]}</Badge>
          </div>
        </li>
      ))}
    </ul>
  );
}

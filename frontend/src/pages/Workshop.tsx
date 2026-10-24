import { Link } from '@/components/Link';
import { useParams } from 'react-router-dom';
import { ButtonLink, EmptyState, Grid } from '@lefa/ui';
import { CreationCard } from '@/components/CreationCard';
import { LinkTabs } from '@/components/LinkTabs';
import { LoginPrompt } from '@/components/LoginPrompt';
import { Loading } from '@/components/Loading';
import { useApi, useSession, useTitle } from '@/lib/api';
import { NotFound } from '@/pages/NotFound';
import type { Creation } from '@/lib/types';

const TABS = [
  { id: 'saved', label: '저장' },
  { id: 'my-creations', label: '내 작품' },
  { id: 'preparing', label: '준비 중', empty: '준비 중인 작품이 없어요', body: '만들기로 한 작품의 부품 준비 상황을 이곳에서 확인할 수 있게 될 거예요.' },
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
        {tab.id === 'saved' ? <Saved /> : tab.id === 'my-creations' ? <Mine isCreator={me.roles.includes('creator')} /> : (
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

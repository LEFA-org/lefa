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
import { SESSION_STATUS_LABEL } from '@/lib/builds';
import { ORDER_STATE_LABEL } from '@/lib/commerce';
import type { BuildSessionSummary, Creation, LibraryItem, OrderState, PlanSummary, Price } from '@/lib/types';
import { StartBuildButton } from '@/components/builds/StartBuildButton';

const TABS = [
  { id: 'saved', label: '저장' },
  { id: 'my-creations', label: '내 작품' },
  { id: 'preparing', label: '준비 중' },
  { id: 'building', label: '조립 중' },
  { id: 'done', label: '완성' },
  { id: 'library', label: '자료함' },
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
        {tab.id === 'saved' && <Saved />}
        {tab.id === 'my-creations' && <Mine isCreator={me.roles.includes('creator')} />}
        {tab.id === 'preparing' && <Preparing />}
        {tab.id === 'building' && <Sessions status="open" />}
        {tab.id === 'done' && <Sessions status="completed" />}
        {tab.id === 'library' && <Library />}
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

/** Build sessions (S4): open ones resume where they stopped; finished ones keep their review. */
function Sessions({ status }: { status: 'open' | 'completed' }) {
  const r = useApi<{ items: BuildSessionSummary[] }>(`/build-sessions?status=${status}`);
  if (!r) return <Loading />;
  if (!r.ok) return <EmptyState title="불러오지 못했어요">{r.error.message}</EmptyState>;
  if (!r.data.items.length) {
    return status === 'open'
      ? <EmptyState title="조립 중인 작품이 없어요" action={<ButtonLink as={Link} href="/explore?buildable=1" variant="secondary">만들 수 있는 작품 보기</ButtonLink>}>작품의 설명서 탭에서 ‘설명서 보며 조립하기’를 누르면 보던 쪽부터 이어서 할 수 있어요.</EmptyState>
      : <EmptyState title="완성한 작품이 없어요">조립을 마치고 ‘완성으로 표시’하면 이곳에 후기와 함께 기록돼요.</EmptyState>;
  }
  return (
    <ul className="list">
      {r.data.items.map((s) => (
        <li key={s.id} className="list-item">
          <div className="lefa-row" style={{ flex: '1 1 280px', flexWrap: 'nowrap' }}>
            {s.creation.coverThumbUrl && <img src={s.creation.coverThumbUrl} alt="" width={96} height={72} style={{ borderRadius: 'var(--lefa-radius-sm)', objectFit: 'cover' }} />}
            <div>
              <Link href={`/workshop/builds/${s.id}`}><strong>{s.creation.title}</strong></Link>
              <div className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
                v{s.release.version} · {status === 'open' ? `${s.lastPage}쪽까지 봄 · ${s.progress.percent}% 완료` : `완성 ${fmtDate(s.completedAt)}`} · {fmtDate(s.updatedAt)}
              </div>
            </div>
          </div>
          <div className="lefa-row" style={{ gap: 'var(--lefa-space-1)' }}>
            {s.blocked && <Badge tone="warning">막힘</Badge>}
            {s.release.hasNewer && status === 'open' && <Badge tone="info">새 버전 있음</Badge>}
            {status === 'completed' && <Badge tone={s.reviewed ? 'success' : 'neutral'}>{s.reviewed ? '후기 남김' : '후기 없음'}</Badge>}
            {status === 'open' && <Badge>{SESSION_STATUS_LABEL[s.status]}</Badge>}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Bought instructions (S5): each entitlement is one release; later versions arrive as free updates when offered. */
function Library() {
  const lib = useApi<{ items: LibraryItem[] }>('/me/library');
  const orders = useApi<{ items: Array<{ id: string; state: OrderState; amount: Price; title: string; createdAt: string }> }>('/me/orders');
  if (!lib || !orders) return <Loading />;
  if (!lib.ok) return <EmptyState title="불러오지 못했어요">{lib.error.message}</EmptyState>;
  return (
    <div className="lefa-stack">
      {lib.data.items.length === 0 ? (
        <EmptyState title="자료함이 비어 있어요" action={<ButtonLink as={Link} href="/explore?buildable=1" variant="secondary">작품 둘러보기</ButtonLink>}>구매한 유료 설명서가 이곳에 모여요. 무료 설명서는 작품 페이지에서 바로 볼 수 있어요.</EmptyState>
      ) : (
        <ul className="list">
          {lib.data.items.map((e) => (
            <li key={e.id} className="list-item">
              <div className="lefa-row" style={{ flex: '1 1 280px', flexWrap: 'nowrap' }}>
                {e.creation.coverThumbUrl && <img src={e.creation.coverThumbUrl} alt="" width={96} height={72} style={{ borderRadius: 'var(--lefa-radius-sm)', objectFit: 'cover' }} />}
                <div>
                  <Link href={`/creations/${e.creation.slug}?tab=instructions`}><strong>{e.creation.title}</strong></Link>
                  <div className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
                    v{e.release.version} · {e.source === 'update' ? '무료 업데이트' : '구매'} {fmtDate(e.grantedAt)} · 연 횟수 {e.downloads}
                    {e.orderId && <> · <Link href={`/orders/${e.orderId}`}>주문</Link></>}
                  </div>
                  {e.newer && e.state === 'active' && <div style={{ fontSize: 'var(--lefa-text-sm)' }}>v{e.newer.version}이 나왔어요. 판매 조건에 따라 업데이트로 받거나 새로 구매할 수 있어요.</div>}
                  {e.state === 'revoked' && <div className="bld-tone--warning" style={{ fontSize: 'var(--lefa-text-sm)' }}>이용 종료: {e.revokeReason}</div>}
                </div>
              </div>
              {e.state === 'active' ? <StartBuildButton releaseId={e.release.id} label="조립 모드로 열기" variant="secondary" size="sm" /> : <Badge>이용 종료</Badge>}
            </li>
          ))}
        </ul>
      )}
      {orders.ok && orders.data.items.length > 0 && (
        <section aria-labelledby="orders-title">
          <h2 id="orders-title" style={{ fontSize: 'var(--lefa-text-md)' }}>주문 내역</h2>
          <ul className="list">
            {orders.data.items.map((o) => (
              <li key={o.id} className="list-item">
                <Link href={`/orders/${o.id}`}>{o.title}</Link>
                <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>{o.amount.amount?.toLocaleString('ko-KR')}원 · {ORDER_STATE_LABEL[o.state]} · {fmtDate(o.createdAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

import { EmptyState, Panel } from '@lefa/ui';
import { useParams } from 'react-router-dom';
import { Link } from '@/components/Link';
import { Loading } from '@/components/Loading';
import { LoginPrompt } from '@/components/LoginPrompt';
import { useApi, useSession, useTitle } from '@/lib/api';
import { ISSUE_CATEGORY_LABEL } from '@/lib/builds';
import type { ReleaseAnalytics } from '@/lib/types';
import { NotFound } from '@/pages/NotFound';

type Analytics = { creation: { id: string; title: string; slug: string }; minGroup: number; releases: ReleaseAnalytics[] };

/** Creator build insights (ECO-07): aggregates only; anything under minGroup people is withheld. */
export function StudioAnalytics() {
  useTitle('조립 통계');
  const { id = '' } = useParams();
  const { me, ready } = useSession();
  const r = useApi<Analytics>(me ? `/studio/creations/${id}/analytics` : null);
  if (!ready) return <Loading />;
  if (!me) return <LoginPrompt next={`/studio/${id}/analytics`} />;
  if (!r) return <Loading />;
  if (!r.ok) return r.status === 404 || r.status === 400 ? <NotFound /> : <EmptyState title="불러오지 못했어요">{r.error.message}</EmptyState>;
  const { creation, minGroup, releases } = r.data;
  const n = (v: number | null, unit = '') => (v === null ? `${minGroup}명 미만` : `${v}${unit}`);
  return (
    <>
      <p style={{ margin: 0 }}><Link href={`/studio/${id}`}>← 작품 편집</Link></p>
      <div className="page-head"><h1>조립 통계 · {creation.title}</h1></div>
      <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>
        조립한 사람을 알 수 없는 합계만 보여 줘요. {minGroup}명보다 적은 묶음은 누가 누군지 짐작할 수 있어 숫자를 숨겨요.
        조립 기록은 각자 비공개이고, 이 화면에서 개인의 진행·메모·시간은 볼 수 없어요.
      </p>
      {releases.length === 0 ? <EmptyState title="공개된 버전이 없어요">공개된 버전이 생기면 조립 통계가 쌓여요.</EmptyState> : releases.map((rel) => (
        <Panel key={rel.releaseId}>
          <h2>v{rel.version}</h2>
          <dl className="stat-grid">
            <div><dt>조립 시작</dt><dd>{n(rel.started, '명')}</dd></div>
            <div><dt>완성</dt><dd>{n(rel.completed, '명')}</dd></div>
            <div><dt>완성 비율</dt><dd>{rel.completionRate === null ? '아직 적어요' : `${rel.completionRate}%`}</dd></div>
            <div><dt>완성까지 (중앙값)</dt><dd>{rel.medianMinutes === null ? '아직 적어요' : rel.medianMinutes >= 120 ? `${Math.round(rel.medianMinutes / 60)}시간` : `${rel.medianMinutes}분`}</dd></div>
            <div><dt>‘막힘’ 표시</dt><dd>{n(rel.blocked, '명')}</dd></div>
            <div><dt>완성 후기</dt><dd>{rel.reviews.count === null ? `${minGroup}개 미만` : `${rel.reviews.count}개`}{rel.reviews.accuracy !== undefined && ` · 설명서 정확도 ${rel.reviews.accuracy}/5 · 난이도 ${rel.reviews.difficulty}/5`}</dd></div>
          </dl>
          <h3 style={{ fontSize: 'var(--lefa-text-md)' }}>멈춘 쪽</h3>
          {rel.stalledAt.length === 0
            ? <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>7일 넘게 멈춘 조립이 한 쪽에 {minGroup}명 이상 몰린 곳은 없어요.</p>
            : <ul>{rel.stalledAt.map((s) => <li key={s.page}>{s.page}쪽에서 {s.sessions}명이 7일 넘게 멈춤</li>)}</ul>}
          <h3 style={{ fontSize: 'var(--lefa-text-md)' }}>문제 신고가 나온 쪽</h3>
          {rel.issuesByPage.length === 0
            ? <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}>아직 신고가 없어요.</p>
            : <ul>{rel.issuesByPage.map((s, i) => <li key={i}>{s.page}쪽 · {ISSUE_CATEGORY_LABEL[s.category]} {s.count}건</li>)}</ul>}
          <p className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>
            신고 내용은 <Link href={`/studio/${id}/issues`}>조립 문제함</Link>에서 볼 수 있어요. 통계는 LEFA 조립 모드를 쓴 사람만 세요 — 종이 설명서로 만든 사람은 빠져 있어요.
          </p>
        </Panel>
      ))}
    </>
  );
}

import { EmptyState } from '@lefa/ui';
import { Link } from '@/components/Link';
import { Loading } from '@/components/Loading';
import { useApi } from '@/lib/api';
import { RATING_LABEL } from '@/lib/builds';
import { fmtDate } from '@/lib/labels';
import type { BuildReview, CreationDetail } from '@/lib/types';

/** Completed builds linked to the original work (EXP-07). Only reviews their authors made public. */
export function BuildsTab({ detail }: { detail: CreationDetail }) {
  const r = useApi<{ summary: { count: number; accuracy: number | null; difficulty: number | null }; items: BuildReview[] }>(`/creations/${detail.creation.id}/reviews`);
  if (!r) return <Loading />;
  if (!r.ok) return <EmptyState title="완성 후기를 불러오지 못했어요">{r.error.message}</EmptyState>;
  const { summary, items } = r.data;
  if (!items.length) return <EmptyState title="아직 완성 후기가 없어요">이 작품을 조립하고 ‘완성으로 표시’하면 사진과 후기를 남길 수 있어요.</EmptyState>;
  return (
    <div className="lefa-stack">
      <div className="bld-totals">
        <span>완성 <strong>{summary.count}</strong>건</span>
        {summary.accuracy !== null && <span>설명서 정확도 평균 <strong>{summary.accuracy}</strong> / 5</span>}
        {summary.difficulty !== null && <span>체감 난이도 평균 <strong>{summary.difficulty}</strong> / 5</span>}
      </div>
      <ul className="list">
        {items.map((v) => (
          <li key={v.id} className="list-item log-item" style={{ alignItems: 'flex-start' }}>
            {v.photoThumbUrl && <img src={v.photoThumbUrl} alt={`@${v.author?.handle}의 완성 사진`} loading="lazy" width={160} height={120} />}
            <div style={{ flex: '1 1 240px' }}>
              <strong><Link href={`/creators/${v.author?.handle}`}>{v.author?.displayName}</Link></strong>
              <span className="lefa-muted" style={{ fontSize: 'var(--lefa-text-sm)' }}> · v{v.version} · {fmtDate(v.createdAt)}{v.buildMinutes && ` · ${v.buildMinutes}분`}</span>
              <div style={{ fontSize: 'var(--lefa-text-sm)' }}>설명서 {RATING_LABEL.accuracy[v.accuracy]} · 난이도 {RATING_LABEL.difficulty[v.difficulty]}</div>
              {v.comment && <p className="plain-text">{v.comment}</p>}
              <Link href={`/legal/report?type=build_review&id=${v.id}`} className="lefa-muted" style={{ fontSize: 'var(--lefa-text-xs)' }}>신고</Link>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

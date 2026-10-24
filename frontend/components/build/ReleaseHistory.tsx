import { StatusBadge } from '@lefa/ui';
import { serverApi } from '@/lib/api';
import { fmtDate } from '@/lib/labels';
import type { Release, ReleaseDetail, ReleaseDiff } from '@/lib/types';
import './build.css';

export function DiffSummary({ diff }: { diff: ReleaseDiff }) {
  const items: string[] = [];
  const { bom } = diff;
  if (bom.added.length) items.push(`부품 추가 ${bom.added.length}종`);
  if (bom.removed.length) items.push(`부품 제외 ${bom.removed.length}종`);
  for (const c of bom.changed.slice(0, 5)) items.push(`${c.partId} (색 ${c.colorId}) 수량 ${c.from} → ${c.to}`);
  if (bom.changed.length > 5) items.push(`수량 변경 ${bom.changed.length - 5}건 더`);
  if (diff.instructions.changed) items.push(`설명서 교체 (${diff.instructions.pagesBefore}쪽 → ${diff.instructions.pagesAfter}쪽)`);
  if (diff.model.changed) items.push(diff.model.after ? '모델 파일 변경' : '모델 파일 제거');
  if (!items.length) items.push('부품표·설명서·모델 변경 없음');
  return (
    <ul className="bld-diff" aria-label={`v${diff.from} 대비 변경`}>
      {items.map((t) => <li key={t}>{t}</li>)}
    </ul>
  );
}

/**
 * Release history (BLD-10). Every published version stays available with its own files and BOM;
 * each entry shows what changed against the version before it.
 */
export async function ReleaseHistory({ releases, currentId }: { releases: Release[]; currentId: string | null }) {
  const shown = releases.filter((r) => r.status === 'published' || r.status === 'paused');
  if (shown.length < 1) return null;
  const details = await Promise.all(shown.map((r) => serverApi<ReleaseDetail>(`/releases/${r.id}`)));
  return (
    <section className="bld-section" aria-labelledby="history-title">
      <h3 id="history-title">버전 기록</h3>
      <p className="lefa-muted" style={{ margin: 0, fontSize: 'var(--lefa-text-sm)' }}>이전 버전도 그대로 유지됩니다. 진행 중인 조립은 시작한 버전 기준으로 보세요.</p>
      <ul className="bld-history">
        {shown.map((r, i) => {
          const d = details[i];
          return (
            <li key={r.id}>
              <div className="lefa-row" style={{ justifyContent: 'space-between' }}>
                <strong>v{r.version}{r.id === currentId && ' · 최신'}</strong>
                <span className="lefa-row" style={{ gap: 'var(--lefa-space-2)' }}>
                  <StatusBadge status={r.status} />
                  <span className="lefa-muted">{fmtDate(r.publishedAt)}</span>
                </span>
              </div>
              {r.changelog && <p style={{ margin: 'var(--lefa-space-1) 0 0' }}>{r.changelog}</p>}
              {d?.ok && d.data.diff && <DiffSummary diff={d.data.diff} />}
              {d?.ok && (
                <div className="lefa-row" style={{ marginTop: 'var(--lefa-space-2)', gap: 'var(--lefa-space-2)' }}>
                  <a href={`/api/v1/releases/${r.id}/bom?format=csv`} className="lefa-btn lefa-btn--ghost lefa-btn--sm" download>v{r.version} 부품표 CSV</a>
                  {d.data.instructions.map((f) => f.fileUrl && (
                    <a key={f.id} href={f.fileUrl} className="lefa-btn lefa-btn--ghost lefa-btn--sm" download>v{r.version} 설명서{d.data.instructions.length > 1 ? ` ${f.sortOrder + 1}` : ''}</a>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

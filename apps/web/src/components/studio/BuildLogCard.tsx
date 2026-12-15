import { ArrowRight, ChevronRight, Pencil } from 'lucide-react';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { agoText } from '@/components/studio/Bits';
import { useT } from '@/lib/i18n';
import { Tag } from '@/ui';
import type { BuildLogRow } from '@api/lib/queries/studio';

// 작품 화면 개요 탭의 제작 기록 카드 (D23 FT-BL-A1 · A2 · AM1 · AM2). 제작 기록 = 이 작품에 연결한 progress 게시물.
// 기록이 있으면 쓰기는 보조 단추 (페이지의 주 동작은 저장 막대), 없으면 이 카드의 유일한 주 단추
const STATUS: Record<string, ['success' | 'neutral' | 'info' | 'warning', string]> = { public: ['success', 'Published'], followers: ['success', 'Followers'], private: ['info', 'Only me'], draft: ['neutral', 'Draft'] };

export function BuildLogCard({ projectId, total, rows }: { projectId: string; total: number; rows: BuildLogRow[] }) {
  const t = useT();
  const write = `/studio/posts/new?project=${projectId}`;
  return (
    <section className="lf-panel lf-bl" aria-labelledby="bl-title" data-testid="build-log-card" data-empty={total === 0 || undefined}>
      <div className="lf-bl__head">
        <h2 id="bl-title" className="lf-h2">{total > 0 ? t('Build Log · {n}', { n: total }) : t('Build Log')}</h2>
        <p className="lf-caption">{t('Progress posts linked to this work. Published ones show on its page.')}</p>
      </div>
      {total === 0 ? (
        <div className="lf-bl__empty">
          <h3 className="lf-bl__emptytitle">{t('No build log yet')}</h3>
          <p className="lf-caption">{t('Post as you build. Photos and notes you publish show on the work page.')}</p>
          <LinkButton href={write} variant="primary" icon={<Pencil size={16} />}>{t('Write a build log entry')}</LinkButton>
        </div>
      ) : (
        <>
          <ul className="lf-bl__rows" aria-label={t('Build Log entries')}>
            {rows.map((r) => {
              // 운영팀이 숨긴 글은 공개로 저장돼 있어도 작품 페이지에 나오지 않는다 — '게시됨'으로 보이면 안 된다
              const [color, label] = r.hidden ? (['warning', 'Hidden'] as const) : STATUS[r.visibility] ?? ['neutral', 'Draft'];
              return (
                <li key={r.id}>
                  <Link href={`/studio/posts/${r.id}`} className="lf-bl__row">
                    <span className="lf-bl__thumb">{r.thumb && <img src={r.thumb} alt="" />}</span>
                    <span className="lf-bl__name"><b className="lf-clamp1">{r.title || <i className="lf-muted">{t('No text')}</i>}</b></span>
                    <span className="lf-bl__meta"><Tag color={color} dot>{t(label)}</Tag><span className="lf-caption">{agoText(t, r.at)}</span></span>
                    <ChevronRight size={16} aria-hidden className="lf-bl__go" />
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="lf-bl__actions">
            <LinkButton href={write} variant="secondary" icon={<Pencil size={16} />}>{t('Write a build log entry')}</LinkButton>
            <LinkButton href={`/studio/posts?project=${projectId}&type=progress`} variant="ghost" icon={<ArrowRight size={16} />}>
              <span className="lf-bl__wide">{t('See all')}</span><span className="lf-bl__narrow">{t('See all · {n}', { n: total })}</span>
            </LinkButton>
          </div>
        </>
      )}
    </section>
  );
}

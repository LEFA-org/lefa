import { Box, Sparkles, Upload } from 'lucide-react';
import { LinkButton } from '@/components/LinkButton';
import { ProjectCard } from '@/components/ProjectCard';
import { useT } from '@/lib/i18n';
import { EmptyState } from '@/ui';
import type { FirstVisit } from '@api/lib/first-visit';

/**
 * 처음 온 사람이 빈 Explore를 보지 않게 (QA P0): 피드(또는 갤러리)에 글 · 작품이 없을 때.
 * Lefa가 무엇인지 한 문장 + 다음 걸음(샘플 열기 · 내 모델 올리기 · 창작자 안내), 있으면 샘플 · 공개 작품 카드(샘플은 원작자 표기와 함께).
 * 새 배치는 없다: 기존 EmptyState · ProjectCard · lf-grid를 그대로 쓴다
 */
export function ExploreFirstVisit({ starter, signedIn }: { starter: FirstVisit; signedIn: boolean }) {
  const t = useT(); const { sample, works, credits } = starter;
  const upload = '/studio/projects/new?model=1';
  return (
    <div className="lf-stack" style={{ gap: 20 }}>
      <div className="lf-fv"><EmptyState icon={<Box size={20} />} title={t('Welcome to Lefa')}
        description={t('Lefa is where LEGO builders share their creations in 3D, so you can turn a build around and see every part.')}
        actions={<>
          {sample && <LinkButton href={`/projects/${sample.id}`} variant="primary" icon={<Sparkles size={16} />}>{t('Open the sample build')}</LinkButton>}
          <LinkButton href={signedIn ? upload : `/signup?next=${encodeURIComponent(upload)}`} variant={sample ? 'secondary' : 'primary'} icon={<Upload size={16} />}>{t('Upload your own model')}</LinkButton>
          <LinkButton href="/for-creators" variant="ghost">{t('For creators')}</LinkButton>
        </>} /></div>
      {works.length > 0 && (
        <section className="lf-stack" style={{ gap: 12 }} aria-label={t('Works to start with')}>
          <h2 className="lf-h2" style={{ fontSize: 16 }}>{t('Works to start with')}</h2>
          <div className="lf-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>{works.map((p) => (
            <div key={p.id} className="lf-stack" style={{ gap: 4 }}>
              <ProjectCard p={p} />
              {credits[p.id] && <span className="lf-caption">{credits[p.id]}</span>}
            </div>
          ))}</div>
        </section>
      )}
    </div>
  );
}

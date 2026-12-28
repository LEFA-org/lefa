// Media Lab v2 · 내보내기 작업 페이지 (D4 MLS06a ~ d · MLM05, /studio/media/projects/:id/exports/:jobId). 주인만, MEDIA_LAB_V2가 꺼져 있으면 404.
// 내용은 편집기 위 내보내기 패널과 같은 ExportJob 하나다 (components/media/export/ExportJob) — 이 페이지는 깊은 링크 · 내 Media › Exports · 대기열이 여는 곳
import { ArrowLeft } from 'lucide-react';
import { useLoaderData } from 'react-router';
import Link from '@/components/Link';
import { ExportJob } from '@/components/media/export/ExportJob';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import type { load } from '@api/loaders/studio-media-project-job';
import { workReturnHref } from '@api/lib/media-entry-config';
import '@/styles/media-export.css';

export const clientLoader = apiClientLoader<typeof load>('studio-media-project-job');
export { HydrateFallback } from '@/components/PageLoading';
export { MediaRouteError as ErrorBoundary } from '@/components/media/MediaRouteError'; // 없는 것 · 남의 것 · 오프라인 (MLST)
export const meta = () => studioTitle('Export');

export default function MediaProjectJobRoute() {
  const data = useLoaderData<typeof clientLoader>();
  const t = useT(); const router = useRouter();
  const p = data.source.project;
  const project = `/studio/media/projects/${p.id}`;
  // 작품에서 들어온 작업이면 (Studio IA v2 S7 · FT-IA-C4) 오른쪽 위에 ← 작품 — 적용하지 않고 돌아가도 작품은 그대로
  const work = p.work && p.entry ? { title: p.work.title, href: workReturnHref(p.work.id, p.entry.origin, p.id) } : null;
  return (
    <div className="lf-stack lf-mjob lf-mxj" style={{ gap: 16 }}>
      {/* 작업마다 새 상태 기계 (Try again이 같은 경로의 다른 작업으로 옮겨 가도 처음부터) */}
      <ExportJob key={data.job.id} data={data} variant="page" refresh={router.refresh} onJob={(id) => router.push(`${project}/exports/${id}`)} header={(status) => (
        <div className="lf-row lf-row--between">
          <nav className="lf-mcrumbs lf-hide-mobile" aria-label={t('Breadcrumb')}><Link href="/studio/media">{t('Media Lab')}</Link><span aria-hidden>›</span><Link href={project}>{p.title}</Link><span aria-hidden>›</span><span aria-current="page">{t.ctx('Export', 'media')}</span></nav>
          <span className="lf-row lf-mxj__phonebar"><Link href={project} className="lf-mx__back" aria-label={t('Back to {title}', { title: p.title })}><ArrowLeft size={20} aria-hidden /></Link><b>{t('Exporting')}</b></span>
          <span className="lf-row" style={{ gap: 12 }}>
            {work && <Link href={work.href} className="lf-row lf-link lf-mxj__backwork" style={{ gap: 6 }} data-testid="job-back-work"><ArrowLeft size={16} aria-hidden /><span>{t('Back to {work}', { work: work.title })}</span></Link>}
            {status}
          </span>
        </div>
      )} />
    </div>
  );
}

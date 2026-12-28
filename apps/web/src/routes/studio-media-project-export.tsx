// Media Lab v2 · 내보내기 페이지 (D4 MLX01 · MLX02 · MLM04, /studio/media/projects/:id/export). 주인만, MEDIA_LAB_V2가 꺼져 있으면 404.
// D5부터 내보내기는 편집기 위 패널(components/media/export/ExportPanel — /edit?export=1)이다. 이 페이지는 편집기 셸이 /export를 패널로 돌리기 전까지 쓰는
// 예비 화면(fallback)이고, 내용은 패널과 같은 ExportConfigure 하나다 (고르기 · 어림 · Before you export · 품질 점검 · 이 브라우저 · Start export → 작업 화면).
import { ArrowLeft, Box, X } from 'lucide-react';
import { redirect, useLoaderData, type ClientLoaderFunctionArgs } from 'react-router';
import Link from '@/components/Link';
import { ExportConfigure } from '@/components/media/export/ExportConfigure';
import { apiClientLoader } from '@/lib/api';
import { exportPanelHref } from '@/components/media/export/ExportPanel';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import type { load } from '@api/loaders/studio-media-project-export';
import '@/styles/media-export.css';
import '@/styles/media-d5-exportpanel.css';

const loadExport = apiClientLoader<typeof load>('studio-media-project-export');
/** 내보내기 패널이 편집기 안에 있으면(exportPanelHref가 /edit) 이 주소는 편집기(?export=1)로 넘긴다 — 주소의 다른 값(aspect · kind · frame)은 그대로 */
export const clientLoader = (a: ClientLoaderFunctionArgs) => {
  const id = a.params.id ?? '';
  const panel = new URL(exportPanelHref(id), 'http://x');
  if (panel.pathname.endsWith('/edit')) {
    const q = new URL(a.request.url).searchParams; panel.searchParams.forEach((v, k) => q.set(k, v));
    throw redirect(`${panel.pathname}?${q}`);
  }
  return loadExport(a);
};
export { HydrateFallback } from '@/components/PageLoading';
export { MediaRouteError as ErrorBoundary } from '@/components/media/MediaRouteError'; // 없는 것 · 남의 것 · 오프라인 (MLST)
export const meta = () => studioTitle('Export');

export default function MediaProjectExport() {
  const d = useLoaderData<typeof clientLoader>();
  const p = d.project;
  const t = useT(); const router = useRouter();
  const project = `/studio/media/projects/${p.id}`;
  const aspect = d.aspect ?? p.aspect;

  return (
    <div className="lf-stack lf-mv2 lf-mx">
      <nav className="lf-mcrumbs lf-hide-mobile" aria-label={t('Breadcrumb')}><Link href="/studio/media">{t('Media Lab')}</Link><span aria-hidden>›</span><Link href={project}>{p.title}</Link><span aria-hidden>›</span><span aria-current="page">{t.ctx('Export', 'media')}</span></nav>
      <div className="lf-mx__phonebar">
        <Link href={project} className="lf-mx__back" aria-label={t('Back to {title}', { title: p.title })}><ArrowLeft size={20} aria-hidden /></Link>
        <b className="lf-clamp1">{p.title}</b>
      </div>
      <div className="lf-mx__preview" aria-hidden>
        <span className="lf-mx__frame" style={{ aspectRatio: aspect.replace(':', ' / ') }}>{p.cover ? <img src={p.cover} alt="" /> : <Box size={28} />}</span>
      </div>

      <section className="lf-mx__sheet" aria-labelledby="mx-title">
        <div className="lf-row lf-row--between">
          <h1 id="mx-title" className="lf-mx__title">{t.ctx('Export', 'media')}</h1>
          <Link href={project} className="lf-mx__close lf-hide-mobile" aria-label={t('Close')}><X size={20} aria-hidden /></Link>
        </div>
        <ExportConfigure d={d} variant="page" onStarted={(jobId) => router.push(`${project}/exports/${jobId}`)} />
      </section>
    </div>
  );
}

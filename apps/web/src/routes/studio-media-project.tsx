// Media Lab v2 · 프로젝트 개요 (D4 MLS04, /studio/media/projects/:id). 주인만 (남의 것 · 없는 것은 404). MEDIA_LAB_V2가 꺼져 있으면 404.
// 자세한 정보 · 파일 목록 · 연결한 작품(내 작품만, 연결 · 풀기) · 이 프로젝트로 만든 것 · 이름 바꾸기 · 복제 · 지우기.
// 장면 편집(Quick Create · 편집기)은 다음 단계 — 지금 만들 수 있는 것은 기존 이미지 · 회전 영상 만들기(?mp=로 이 프로젝트에 붙는다).
// 그건 작품의 지금 모델을 쓰므로, 고정한 버전이 작품의 지금 버전과 같을 때만 연다 (고정 = "locked"를 지킨다)
// 모델이 없는 프로젝트(사진으로 시작)는 "Add a 3D model"로 모델 파일을 올려 붙인다 (ProjectFiles — 새 프로젝트의 Upload a model과 같은 확인 · 한도)
// 제목 옆 상태(로더의 state — lib/media-project-status): Needs attention이면 이유와 할 일을 한 줄로, 보관한 것은 Restore. 연결한 작품이 비공개면 MLST "Linked work is private"
import { AlertTriangle, Archive, ArchiveRestore, ChevronRight, Clapperboard, Copy, Download, FileCheck2, Image as ImageIcon, Link2, Pencil, SlidersHorizontal, Trash2, Unlink, Upload, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Button, NativeSelect, Tag, useToast } from 'ultima-ds';
import { linkMediaProjectWork } from '@/actions/media-projects';
import Link from '@/components/Link';
import { exportPanelHref } from '@/components/media/export/ExportPanel';
import { LinkButton } from '@/components/LinkButton';
import { projectKindLine } from '@/components/media/MyMedia';
import { projectStatusTag } from '@/components/media/ProjectStatus';
import { useProjectActions } from '@/components/media/ProjectActions';
import { ProjectFiles } from '@/components/media/ProjectFiles';
import { TourPanel } from '@/components/tour/TourPanel';
import { apiClientLoader } from '@/lib/api';
import { useMediaOpened } from '@/lib/events';
import { useT, type T } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { versionSwitchable } from '@/lib/media/model-version';
import { localResults } from '@/lib/media/store';
import '@/styles/rd-pages.css';
import { useRouter } from '@/lib/navigation';
import { PRESET_TEMPLATES, projectMode, templateOf } from '@api/lib/media-project-config';
import type { ProjectDetail } from '@api/lib/media-projects';
import type { AttentionReason } from '@api/lib/media-project-status';
import type { load } from '@api/loaders/studio-media-project';

export const clientLoader = apiClientLoader<typeof load>('studio-media-project');
export { HydrateFallback } from '@/components/PageLoading';
export { MediaRouteError as ErrorBoundary } from '@/components/media/MediaRouteError'; // 없는 것 · 남의 것 · 오프라인 (MLST)
export const meta = () => studioTitle('Media project');

const modelLine = (t: T, p: ProjectDetail) => !p.model ? null
  : p.model.sample ? t('Sample model') : p.model.version ? t('v{n} · locked', { n: p.model.version }) : t('Locked');

export default function MediaProject() {
  const { project: p, state, works, workShared, tour } = useLoaderData<typeof clientLoader>();
  useMediaOpened(p.id); // 퍼널: 열기 · 다시 열기
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const actions = useProjectActions({ afterDelete: () => router.push('/studio/media'), afterDuplicate: (id) => router.push(`/studio/media/projects/${id}`) });
  const [pick, setPick] = useState(works[0]?.id ?? ''); const [linking, setLinking] = useState(false);
  // 표지: 저장돼 있는 것, 없으면 이 기기에 있는 내보낸 결과의 작은 그림 (새로 저장하는 것은 없다)
  const [local, setLocal] = useState<Map<string, { thumb: string | null }> | null>(null);
  useEffect(() => { void localResults().then(setLocal); }, [p.exports]);
  const cover = p.cover ?? p.exports.map((e) => local?.get(e.id)?.thumb).find(Boolean) ?? null;
  const tpl = templateOf(p.template);
  const lastDone = p.exports.find((e) => e.status !== 'rendering'); // Needs attention · export_failed가 가리키는 것 (healthOf와 같은 규칙)
  // 프로젝트를 여는 편집기: 마지막으로 연 것(mode), 예전 프로젝트는 템플릿 규칙 (템플릿 → Quick)
  const quick = projectMode(p) === 'quick';
  const image = p.kind === 'image';
  const link = async (workId: string | null) => {
    setLinking(true);
    try {
      const r = await linkMediaProjectWork(p.id, workId, p.revision);
      if ('error' in r) toast({ title: t(r.error), tone: 'danger' });
      else toast({ title: workId ? t('Work linked') : t('Work unlinked'), tone: 'success' });
      router.refresh();
    } finally { setLinking(false); }
  };
  return (
    <div className="lf-stack lf-mv2 lf-mproj">
      <nav className="lf-mcrumbs lf-rd-crumbs" aria-label={t('Breadcrumb')}><Link href="/studio/media">{t('Media Lab')}</Link><ChevronRight size={14} aria-hidden /><span aria-current="page">{p.title}</span></nav>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ alignItems: 'center' }}>
        <div className="lf-row lf-row--wrap" style={{ gap: 10 }}>
          <h1 className="lf-title">{p.title}</h1>
          <span data-testid="project-state">{projectStatusTag(t, state)}</span><Tag color="neutral">{t('Private')}</Tag>
        </div>
        <div className="lf-row lf-row--wrap lf-mproj__actions">
          <LinkButton href={`/studio/media/projects/${p.id}/check`} icon={<FileCheck2 size={16} />} variant="secondary">{t('Check files')}</LinkButton>
          {Object.hasOwn(PRESET_TEMPLATES, p.template) && <LinkButton href={`/studio/media/projects/${p.id}/film`} icon={<Clapperboard size={16} />} variant="secondary">{t('Video presets')}</LinkButton>}
          <LinkButton href={exportPanelHref(p.id)} icon={<Upload size={16} />} variant="secondary">{image ? t('Export image') : t.ctx('Export', 'media')}</LinkButton>
          {/* 같은 작품으로 새 프로젝트: 마법사가 첫 단계에서 이미지 · 영상을 묻는다 */}
          {!!p.work && <LinkButton href={`/studio/media/new?source=work&work=${p.work.id}`} icon={<Clapperboard size={16} />} variant="secondary">{t('Make an image or video')}</LinkButton>}
          {/* MLS04: Quick Create(편집기 Template 모드) · Open editor(Fine-tune) 둘 다, 이 프로젝트가 쓰던 쪽이 먼저(primary) */}
          {image
            ? <LinkButton href={`/studio/media/projects/${p.id}/edit`} icon={<Zap size={16} />} variant="primary">{t('Open editor')}</LinkButton>
            : <>
          <LinkButton href={`/studio/media/projects/${p.id}/edit`} icon={<Zap size={16} />} variant={quick ? 'primary' : 'secondary'}>{t('Template')}</LinkButton>
          <LinkButton href={`/studio/media/projects/${p.id}/edit?mode=fine`} icon={<SlidersHorizontal size={16} />} variant={quick ? 'secondary' : 'primary'}>{t('Open editor')}</LinkButton></>}
        </div>
      </div>

      {state.key === 'attention' && (
        <Alert tone="warning" icon={<AlertTriangle size={16} />} title={t(ATTENTION[state.reason][0])} data-testid="project-attention"
          actions={state.reason === 'export_failed' && lastDone
            ? <LinkButton href={`/studio/media/projects/${p.id}/exports/${lastDone.id}`} size="sm">{t('See what happened')}</LinkButton>
            : <LinkButton href={`/studio/media/projects/${p.id}/check`} size="sm">{t('Check files')}</LinkButton>}>
          {t(ATTENTION[state.reason][1])}
        </Alert>
      )}
      {p.status === 'archived' && (
        <Alert tone="info" icon={<Archive size={16} />} title={t('This project is archived')}
          actions={<Button size="sm" leadingIcon={<ArchiveRestore size={14} />} onClick={() => void actions.archive(p, false)}>{t('Restore')}</Button>}>
          {t('It’s hidden from your Media list. You can still open, edit and export it.')}
        </Alert>
      )}
      <div className="lf-mproj__grid">
        <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
          {cover ? (
            <div className="lf-mproj__stage"><span className="lf-mproj__frame" style={{ aspectRatio: p.aspect.replace(':', ' / ') }}>
              <img src={cover} alt="" />
              <span className="lf-mwiz__caption">{p.model?.title ?? p.title}</span>
            </span></div>
          ) : (local !== null && (
            <section className="lf-panel lf-rd-nocover">
              <span className="lf-rd-nocover__box" aria-hidden><ImageIcon size={20} /></span>
              <span className="lf-rd-nocover__text"><b>{t('No cover yet')}</b><span className="lf-muted">{t('Add a photo to this project and it shows here as the cover.')}</span></span>
              <LinkButton href={`/studio/media/projects/${p.id}/edit${image ? '' : '?mode=fine'}`} icon={<SlidersHorizontal size={16} />} variant="secondary">{t('Open editor')}</LinkButton>
            </section>
          ))}
          <ProjectFiles project={p} />
        </div>

        <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
          <section className="lf-panel lf-stack" aria-labelledby="mp-details">
            <b id="mp-details">{t('Details')}</b>
            <dl className="lf-mfacts">
              <dt>{t('Aspect ratio')}</dt><dd>{p.aspect}</dd>
              {!image && <><dt>{t('Length')}</dt><dd>{t('{n} s', { n: p.durationS })}</dd>
              <dt>{t('Template')}</dt><dd>{t(tpl.name)}</dd></>}
              <dt>{t('Started from')}</dt><dd>{projectKindLine(t, { ...p, hasModel: false }).split(' · ')[0]}{p.source === 'sample' ? ` · ${t('Sample')}` : p.source === 'upload' ? ` · ${t('Uploaded model')}` : ''}</dd>
              {p.model && <><dt>{t('Model version')}</dt><dd>{modelLine(t, p)}{versionSwitchable(p) && <> · <Link href={`/studio/media/projects/${p.id}/model`} className="lf-link" data-testid="use-another-version">{t('Use another version')}</Link></>}</dd></>}
              <dt>{t.ctx('Last edited', 'date')}</dt><dd>{t.date(p.updatedAt, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</dd>
            </dl>
          </section>
          <section className="lf-panel lf-stack" aria-labelledby="mp-work">
            <b id="mp-work">{t('Linked work')}</b>
            {p.work ? <>
              <Link href={`/studio/projects/${p.work.id}`} className="lf-row"><Link2 size={14} aria-hidden />{p.work.title}</Link>
              <span className="lf-caption">{t('Linking doesn’t publish anything. The project stays private.')}</span>
              {workShared === false && (
                <div className="lf-mw1d-note" role="note" data-testid="work-private">
                  <AlertTriangle size={16} aria-hidden />
                  <span className="lf-stack" style={{ gap: 2 }}><b>{t('This work isn’t public yet')}</b>
                    <span className="lf-caption">{t('You can make and download videos from it. A shareable link isn’t created until the work is public, or you add an external link.')}</span>
                    <Link href={`/studio/projects/${p.work.id}`} className="lf-link lf-caption">{t('Open the work')}</Link></span>
                </div>
              )}
              <div><Button size="sm" variant="ghost" leadingIcon={<Unlink size={14} />} loading={linking} onClick={() => link(null)}>{t('Unlink')}</Button></div>
            </> : <>
              <span className="lf-muted">{t('Not linked. This project is private and independent.')}</span>
              {works.length > 0 && (
                <div className="lf-row lf-row--wrap">
                  <NativeSelect aria-label={t('Work to link')} value={pick} onChange={(e) => setPick(e.currentTarget.value)}>{works.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}</NativeSelect>
                  <Button size="sm" leadingIcon={<Link2 size={14} />} loading={linking} disabled={!pick} onClick={() => link(pick)}>{t('Link to a work')}</Button>
                </div>
              )}
            </>}
          </section>
          <TourPanel project={p} works={works} tour={tour} />
          <section className="lf-panel lf-stack" aria-labelledby="mp-exports">
            <div className="lf-row lf-row--between"><b id="mp-exports">{t('Exports')}</b>{p.exports.length > 0 && <Link href={`/studio/media/projects/${p.id}/exports`} className="lf-caption">{t('See all')}</Link>}</div>
            {p.exports.length === 0 ? <span className="lf-caption">{t('Nothing exported from this project yet.')} <Link href={`/studio/media/projects/${p.id}/export`} className="lf-link">{t('Export it')}</Link></span> : (
              <ul className="lf-mproj__exports">
                {p.exports.map((e) => (
                  <li key={e.id}>
                    <Link href={`/studio/media/${e.id}`} className="lf-stack" style={{ gap: 2 }}>
                      <b>{e.format.toUpperCase()} · {e.aspect}</b>
                      <span className="lf-caption">{[e.width && e.height ? `${e.width} × ${e.height}` : null, e.status === 'rendering' ? t('Rendering · {pct}%', { pct: e.progress }) : e.status === 'ready' ? null : e.status === 'failed' ? t('Failed') : t('Stopped'), t.ago(e.createdAt)].filter(Boolean).join(' · ')}</span>
                    </Link>
                    {e.status === 'ready' && <Download size={16} aria-hidden />}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <div className="lf-row lf-row--wrap">
            <Button size="sm" variant="ghost" leadingIcon={<Copy size={14} />} onClick={() => void actions.duplicate(p)}>{t('Duplicate')}</Button>
            <Button size="sm" variant="ghost" leadingIcon={<Pencil size={14} />} onClick={() => actions.rename(p)}>{t('Rename')}</Button>
            {p.status !== 'archived' && <Button size="sm" variant="ghost" leadingIcon={<Archive size={14} />} onClick={() => void actions.archive(p, true)}>{t('Archive')}</Button>}
            <Button size="sm" variant="ghost" leadingIcon={<Trash2 size={14} />} onClick={() => actions.remove(p)}>{t('Delete')}</Button>
          </div>
        </div>
      </div>
      {actions.dialogs}
    </div>
  );
}

/** Needs attention: 무엇이 막혔는지 · 무엇을 하면 되는지 (MLST — 무엇이 안전한지는 개요 아래 파일 목록이 보인다) */
const ATTENTION: Record<AttentionReason, [string, string]> = {
  model_failed: ['The 3D model couldn’t be read', 'Photos and text still work. Check the files to see why, or replace the model in the work.'],
  model_missing: ['The 3D model is no longer available', 'The model version this project used was removed. Photos and text still work.'],
  export_failed: ['The last export didn’t finish', 'Nothing was saved and it didn’t count toward your limit. See what happened, then try again.'],
};

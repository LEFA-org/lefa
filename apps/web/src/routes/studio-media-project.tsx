// Media Lab v2 · 프로젝트 개요 (D4 MLS04, /studio/media/projects/:id). 주인만 (남의 것 · 없는 것은 404). MEDIA_LAB_V2가 꺼져 있으면 404.
// 자세한 정보 · 파일 목록 · 연결한 작품(내 작품만, 연결 · 풀기) · 이 프로젝트로 만든 것 · 이름 바꾸기 · 복제 · 지우기.
// 장면 편집(Quick Create · 편집기)은 다음 단계 — 지금 만들 수 있는 것은 기존 이미지 · 회전 영상 만들기(?mp=로 이 프로젝트에 붙는다).
// 그건 작품의 지금 모델을 쓰므로, 고정한 버전이 작품의 지금 버전과 같을 때만 연다 (고정 = "locked"를 지킨다)
// 제목 옆 상태(로더의 state — lib/media-project-status): Needs attention이면 이유와 할 일을 한 줄로, 보관한 것은 Restore. 연결한 작품이 비공개면 MLST "Linked work is private"
import { AlertTriangle, Archive, ArchiveRestore, Box, Clapperboard, Copy, Download, FileCheck2, Image as ImageIcon, Link2, Pencil, SlidersHorizontal, Trash2, Unlink, Upload, Video, Zap } from 'lucide-react';
import { useState } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Button, NativeSelect, Tag, useToast } from 'ultima-ds';
import { linkMediaProjectWork } from '@/actions/media-projects';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { assetName, projectKindLine } from '@/components/media/MyMedia';
import { projectStatusTag } from '@/components/media/ProjectStatus';
import { useProjectActions } from '@/components/media/ProjectActions';
import { apiClientLoader } from '@/lib/api';
import { useT, type T } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { projectMode, templateOf } from '@api/lib/media-project-config';
import type { ProjectDetail } from '@api/lib/media-projects';
import type { AttentionReason } from '@api/lib/media-project-status';
import type { load } from '@api/loaders/studio-media-project';

export const clientLoader = apiClientLoader<typeof load>('studio-media-project');
export { HydrateFallback } from '@/components/PageLoading';
export { MediaRouteError as ErrorBoundary } from '@/components/media/MediaRouteError'; // 없는 것 · 남의 것 · 오프라인 (MLST)
export const meta = () => studioTitle('Media project');

const size = (n: number | null) => (n ? `${(n / 1024 / 1024).toFixed(1)} MB` : null);
const modelLine = (t: T, p: ProjectDetail) => !p.model ? null
  : p.model.sample ? t('Sample model') : p.model.version ? t('v{n} · locked', { n: p.model.version }) : t('Locked');

export default function MediaProject() {
  const { project: p, state, works, workShared } = useLoaderData<typeof clientLoader>();
  const t = useT(); const router = useRouter(); const { toast } = useToast();
  const actions = useProjectActions({ afterDelete: () => router.push('/studio/media'), afterDuplicate: (id) => router.push(`/studio/media/projects/${id}`) });
  const [pick, setPick] = useState(works[0]?.id ?? ''); const [linking, setLinking] = useState(false);
  const tpl = templateOf(p.template);
  const lastDone = p.exports.find((e) => e.status !== 'rendering'); // Needs attention · export_failed가 가리키는 것 (healthOf와 같은 규칙)
  // 프로젝트를 여는 편집기: 마지막으로 연 것(mode), 예전 프로젝트는 템플릿 규칙 (템플릿 → Quick)
  const quick = projectMode(p) === 'quick';
  const canMake =!!p.work && p.model?.state === 'ready' && !!p.model.revisionId && p.model.revisionId === p.work.currentRevisionId;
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
      <nav className="lf-mcrumbs" aria-label={t('Breadcrumb')}><Link href="/studio/media">{t('Media')}</Link><span aria-hidden>›</span><span aria-current="page">{p.title}</span></nav>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ alignItems: 'center' }}>
        <div className="lf-row lf-row--wrap" style={{ gap: 10 }}>
          <h1 className="lf-title">{p.title}</h1>
          <span data-testid="project-state">{projectStatusTag(t, state)}</span><Tag color="neutral">{t('Private')}</Tag>
        </div>
        <div className="lf-row lf-row--wrap">
          <LinkButton href={`/studio/media/projects/${p.id}/check`} icon={<FileCheck2 size={16} />} variant="secondary">{t('Check files')}</LinkButton>
          <LinkButton href={`/studio/media/projects/${p.id}/export`} icon={<Upload size={16} />} variant="secondary">{t('Export')}</LinkButton>
          {canMake && <LinkButton href={`/studio/media/new?work=${p.work!.id}&mp=${p.id}&aspect=${encodeURIComponent(p.aspect)}`} icon={<Clapperboard size={16} />} variant="secondary">{t('Make an image or video')}</LinkButton>}
          {/* MLS04: Quick Create · Open editor 둘 다, 이 프로젝트가 쓰던 쪽이 먼저(primary) */}
          <LinkButton href={`/studio/media/projects/${p.id}/quick`} icon={<Zap size={16} />} variant={quick ? 'primary' : 'secondary'}>{t('Quick Create')}</LinkButton>
          <LinkButton href={`/studio/media/projects/${p.id}/edit`} icon={<SlidersHorizontal size={16} />} variant={quick ? 'secondary' : 'primary'}>{t('Open editor')}</LinkButton>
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
          <div className="lf-mproj__stage"><span className="lf-mproj__frame" style={{ aspectRatio: p.aspect.replace(':', ' / ') }}>
            {p.cover ? <img src={p.cover} alt="" /> : <Box size={28} aria-hidden />}
            <span className="lf-mwiz__caption">{p.model?.title ?? p.title}</span>
          </span></div>
          <section className="lf-panel lf-stack" aria-labelledby="mp-files">
            <b id="mp-files">{t('Files in this project')}</b>
            <ul className="lf-mproj__files">
              {p.model && (
                <li><span className="lf-mproj__ficon" aria-hidden><Box size={16} /></span>
                  <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><b className="lf-clamp1">{p.model.version ? `${p.model.title} v${p.model.version}` : p.model.title}</b>
                    <span className="lf-caption">{[t('3D model'), p.model.parts ? t('{n} parts', { n: t.num(p.model.parts) }) : null, t('read-only copy')].filter(Boolean).join(' · ')}</span></span>
                  {fileTag(t, p.model.state === 'ready' ? 'ready' : p.model.state === 'converting' ? 'pending' : 'failed')}</li>
              )}
              {p.assets.map((a, i) => (
                <li key={a.id}><span className="lf-mproj__ficon" aria-hidden>{a.kind === 'video' ? <Video size={16} /> : <ImageIcon size={16} />}</span>
                  <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><b className="lf-clamp1">{assetName(t, a, i)}</b>
                    <span className="lf-caption">{a.status === 'failed' ? t(a.error ?? 'Something went wrong.') : [a.kind === 'video' ? t('Video') : t('Photo'), a.fromWork ? t('from the work') : null, size(a.bytes)].filter(Boolean).join(' · ')}</span></span>
                  {fileTag(t, a.status)}</li>
              ))}
              {!p.model && !p.assets.length && <li className="lf-caption">{t('No files.')}</li>}
            </ul>
          </section>
        </div>

        <div className="lf-stack" style={{ gap: 16, minWidth: 0 }}>
          <section className="lf-panel lf-stack" aria-labelledby="mp-details">
            <b id="mp-details">{t('Details')}</b>
            <dl className="lf-mfacts">
              <dt>{t('Aspect ratio')}</dt><dd>{p.aspect}</dd>
              <dt>{t('Length')}</dt><dd>{t('{n} s', { n: p.durationS })}</dd>
              <dt>{t('Template')}</dt><dd>{t(tpl.name)}</dd>
              <dt>{t('Started from')}</dt><dd>{projectKindLine(t, p).split(' · ')[0]}{p.source === 'sample' ? ` · ${t('Sample')}` : ''}</dd>
              {p.model && <><dt>{t('Model version')}</dt><dd>{modelLine(t, p)}</dd></>}
              <dt>{t('Last edited')}</dt><dd>{t.date(p.updatedAt, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</dd>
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
              {!canMake && p.model?.state === 'ready' && <span className="lf-caption">{t('This project is locked to an older model version than the work’s current one, so making images and videos opens with the new editor.')}</span>}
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
const fileTag = (t: T, s: 'pending' | 'ready' | 'failed') => s === 'ready' ? <Tag color="success" dot>{t('Ready')}</Tag> : s === 'pending' ? <Tag color="info" dot>{t('Preparing')}</Tag> : <Tag color="danger" dot>{t('Failed')}</Tag>;

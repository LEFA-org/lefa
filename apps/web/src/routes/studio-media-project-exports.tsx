// Media Lab v2 · 이 프로젝트의 내보내기 (D4 MLS05 Outputs, /studio/media/projects/:id/exports). 주인만, MEDIA_LAB_V2가 꺼져 있으면 404.
// 왼쪽은 만든 것 목록(종류 · 비율 · 길이 · 화질 · 날짜), 오른쪽은 고른 것의 미리보기 · 내려받기 · 지우기 · "About this export".
// 파일은 기본으로 만든 기기의 브라우저 저장소(lib/media/store)에 MEDIA_CONFIG.keepDays 동안. 주인이 계정에 보관한 것(saved, ML-027)은 어느 기기에서나 보고 받는다.
// 지우기는 목록 · 이 기기의 파일 · 계정 사본을 지운다 (이번 달 사용량은 그대로)
import { Box, ChevronRight, Clapperboard, Download, Image as ImageIcon, Pencil, Trash2, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Button, EmptyState, Tag, useToast } from '@/ui';
import { mediaDownloaded } from '@/actions/media';
import { removeExport } from '@/actions/media-export';
import { useConfirm } from '@/components/Confirm';
import Link from '@/components/Link';
import { SaveToAccount, downloadSaved, previewUrl, savedLine, usedNote, whereLine } from '@/components/media/SavedOutput';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
import { useT, type T } from '@/lib/i18n';
import { fileName, getResult, localResults, removeResult, saveFile } from '@/lib/media/store';
import { studioTitle } from '@/lib/meta';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { MEDIA_CONFIG } from '@api/lib/media-config';
import type { MediaJobRow } from '@api/lib/media-jobs';
import type { load } from '@api/loaders/studio-media-project-exports';
import '@/styles/media-export.css';
import '@/styles/rd-pages.css';
import { asZip, isCarouselSettings, zipFileName } from '@/lib/media/carousel';

export const clientLoader = apiClientLoader<typeof load>('studio-media-project-exports');
export { HydrateFallback } from '@/components/PageLoading';
export { MediaRouteError as ErrorBoundary } from '@/components/media/MediaRouteError'; // 없는 것 · 남의 것 · 오프라인 (MLST)
export const meta = () => studioTitle('Exports');

type V2 = { quality?: string; fps?: number; seconds?: number; projectRevision?: number };
const v2Of = (j: MediaJobRow) => ((j.settings as unknown as { v2?: V2 }).v2 ?? {}) as V2;
const clock = (sec: number) => { const s = Math.max(0, Math.round(sec)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const mb = (n: number | null) => (n ? `${Math.max(0.1, Math.round((n / 1024 / 1024) * 10) / 10)} MB` : null);
export const fmtName = (f: string) => (f === 'webm' ? 'WebM' : f.toUpperCase());
/** "MP4 video" · "PNG image" */
export const exportKindName = (t: T, j: Pick<MediaJobRow, 'kind' | 'format'>) => (j.kind === 'video' ? t('{format} video', { format: fmtName(j.format) }) : t('{format} image', { format: fmtName(j.format) }));
/** "9:16 · 0:20 · 1080p" · 스틸은 "1:1 · 1080 × 1080" */
export const exportLine = (j: MediaJobRow) => {
  const v = v2Of(j);
  return j.kind === 'video' ? [j.aspect, v.seconds != null ? clock(v.seconds) : null, v.quality ?? null].filter(Boolean).join(' · ')
    : [j.aspect, j.width && j.height ? `${j.width} × ${j.height}` : null].filter(Boolean).join(' · ');
};
const BCP = { en: 'en', ko: 'ko-KR', ja: 'ja-JP' } as const;
/** "Today, 10:42" · "Yesterday" · "Dec 2" (MLS05) */
const when = (t: T, iso: string) => {
  const d = new Date(iso); const today = new Date(); const y = new Date(today); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return t('Today, {time}', { time: d.toLocaleTimeString(BCP[t.locale], { hour: '2-digit', minute: '2-digit' }) });
  if (d.toDateString() === y.toDateString()) return t('Yesterday');
  return t.date(iso, { month: 'short', day: 'numeric' });
};
const statusTag = (t: T, j: MediaJobRow) => j.status === 'ready' ? null : j.status === 'rendering' ? <Tag color="info" dot>{t('Rendering · {pct}%', { pct: j.progress })}</Tag>
  : j.status === 'failed' ? <Tag color="danger" dot>{t('Failed')}</Tag> : <Tag color="neutral" dot>{t('Stopped')}</Tag>;

export default function MediaProjectExports() {
  const { project: p, jobs, saved, space } = useLoaderData<typeof clientLoader>();
  const t = useT(); const router = useRouter(); const sp = useSearchParams(); const { toast } = useToast(); const confirm = useConfirm();
  const [local, setLocal] = useState<Map<string, { thumb: string | null; at: number }>>(new Map());
  const [file, setFile] = useState<{ id: string; blob: Blob; url: string } | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  useEffect(() => { void localResults().then(setLocal); }, [jobs]);
  const sel = jobs.find((j) => j.id === sp.get('job')) ?? jobs[0] ?? null;
  const project = `/studio/media/projects/${p.id}`;
  useEffect(() => {
    setFile(null); setLoaded(null);
    if (!sel || sel.status !== 'ready') return;
    let url = ''; let live = true;
    void getResult(sel.id).then((r) => {
      if (!live) return;
      if (r) { url = isCarouselSettings(sel.settings) ? '' : URL.createObjectURL(r.blob); setFile({ id: sel.id, blob: r.blob, url }); }
      setLoaded(sel.id);
    });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [sel?.id, sel?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const carousel = !!sel && isCarouselSettings(sel.settings); // Photo carousel: 파일은 zip 하나 · 이미지로 미리 보이지 않고 · 서버에 올리지 않는다 (P3)
  const zip = carousel ? asZip(file?.blob) : null;
  const kept = sel ? saved[sel.id] ?? null : null;
  const download = () => {
    if (!sel) return;
    if (carousel) { if (!zip) return; saveFile(zip, zipFileName(p.title, sel.aspect)); }
    else if (file) saveFile(file.blob, fileName(p.title, sel.aspect, sel.format)); else if (kept) downloadSaved(kept); else return;
    void mediaDownloaded(sel.id);
  };
  const remote = sel && !file && loaded === sel.id && kept ? previewUrl(kept) : null;
  const remove = async () => {
    if (!sel) return;
    if (!(await confirm({ title: t('Delete this export?'), description: kept ? [t('It’s removed from this list, from this device and from your account. It still counts toward this month’s limit.'), usedNote(t, kept)].filter(Boolean).join(' ') : t('It’s removed from this list and from this device. It still counts toward this month’s limit.'), confirmLabel: t('Delete'), cancelLabel: t('Keep it') }))) return;
    const r = await removeExport(sel.id);
    if ('error' in r) { toast({ title: t(r.error), tone: 'danger' }); return; }
    await removeResult(sel.id);
    toast({ title: t('Export deleted'), tone: 'success' });
    router.replace(`${project}/exports`, { scroll: false }); router.refresh();
  };

  return (
    <div className="lf-stack lf-mv2 lf-mxo">
      <nav className="lf-mcrumbs lf-rd-crumbs" aria-label={t('Breadcrumb')}><Link href="/studio/media">{t('Media Lab')}</Link><ChevronRight size={14} aria-hidden /><Link href={project}>{p.title}</Link><ChevronRight size={14} aria-hidden /><span aria-current="page">{t('Exports')}</span></nav>
      <div className="lf-row lf-row--between lf-row--wrap" style={{ alignItems: 'flex-end' }}>
        <div className="lf-stack" style={{ gap: 4 }}>
          <h1 className="lf-title">{t('Exports')}</h1>
          <p className="lf-muted">{t('Everything you made from this project. Each one remembers the settings it was made with.')}</p>
        </div>
        {/* 빈 화면에는 아래에 같은 버튼이 있다 */}
        {jobs.length > 0 && <LinkButton href={`${project}/export`} variant="primary" icon={<Upload size={16} />}>{t.ctx('Export', 'media')}</LinkButton>}
      </div>

      {!jobs.length ? (
        <EmptyState icon={<Clapperboard size={24} />} title={t('Nothing exported yet')} description={t('Export a video or a still image from this project. It’s made on this device and kept here for {n} days.', { n: MEDIA_CONFIG.keepDays })}
          actions={<LinkButton href={`${project}/export`} variant="primary" icon={<Upload size={16} />}>{t.ctx('Export', 'media')}</LinkButton>} />
      ) : (
        <div className="lf-mxo__grid">
          <ul className="lf-mxo__list" aria-label={t('Exports')} data-testid="exports-list">
            {jobs.map((j) => {
              const thumb = local.get(j.id)?.thumb ?? p.cover;
              const href = j.status === 'ready' ? `${project}/exports?job=${j.id}` : `${project}/exports/${j.id}`;
              return (
                <li key={j.id}>
                  <Link href={href} scroll={false} className="lf-mxo__item" aria-current={sel?.id === j.id ? 'true' : undefined}>
                    <span className="lf-mxo__thumb">{thumb ? <img src={thumb} alt="" loading="lazy" /> : j.kind === 'video' ? <Clapperboard size={18} aria-hidden /> : <ImageIcon size={18} aria-hidden />}</span>
                    <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}>
                      <b>{exportKindName(t, j)}</b>
                      <span className="lf-caption lf-clamp1">{[exportLine(j), when(t, j.createdAt)].filter(Boolean).join(' · ')}</span>
                      {j.status !== 'ready' && <span className="lf-row">{statusTag(t, j)}</span>}
                      {saved[j.id] && <span className="lf-caption lf-clamp1" data-testid="exports-saved">{savedLine(t, saved[j.id]!)}</span>}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>

          {sel && (
            <div className="lf-stack" style={{ gap: 12, minWidth: 0 }}>
              <div className="lf-mxo__stage">
                {carousel ? <span className="lf-mxo__empty" style={{ aspectRatio: sel.aspect.replace(':', ' / ') }}>{local.get(sel.id)?.thumb ?? p.cover ? <img src={(local.get(sel.id)?.thumb ?? p.cover)!} alt="" /> : <Box size={24} aria-hidden />}</span>
                  : remote && sel.kind === 'video' ? <video className="lf-mxo__media" src={remote} controls loop playsInline aria-label={t('Preview of {title}', { title: p.title })} data-testid="exports-preview" />
                  : remote ? <img className="lf-mxo__media" src={remote} alt={t('Preview of {title}', { title: p.title })} data-testid="exports-preview" />
                  : file && sel.kind === 'video' ? <video className="lf-mxo__media" src={file.url} controls loop playsInline aria-label={t('Preview of {title}', { title: p.title })} data-testid="exports-preview" />
                  : file ? <img className="lf-mxo__media" src={file.url} alt={t('Preview of {title}', { title: p.title })} data-testid="exports-preview" />
                  : <span className="lf-mxo__empty" style={{ aspectRatio: sel.aspect.replace(':', ' / ') }}>{local.get(sel.id)?.thumb ?? p.cover ? <img src={(local.get(sel.id)?.thumb ?? p.cover)!} alt="" /> : <Box size={24} aria-hidden />}</span>}
              </div>
              {sel.status === 'ready' && loaded === sel.id && !file && !kept && !carousel && <Alert tone="info" title={t('Not on this device')}>{t('Files stay in the browser that made them. Make it again here to download it.')}</Alert>}
              <div className="lf-row lf-row--wrap">
                <Button variant="primary" leadingIcon={<Download size={16} />} disabled={carousel ? !zip : !file && !kept} onClick={download} data-testid="exports-download">{carousel ? t('Download all (.zip)') : t('Download {format}', { format: fmtName(sel.format) })}</Button>
                {carousel && !!file && !zip && <LinkButton href={`${project}/exports/${sel.id}`} size="sm">{t('Open it')}</LinkButton>}
                <LinkButton href={`${project}/edit`} icon={<Pencil size={16} />}>{t('Edit again')}</LinkButton>
                <Button variant="ghost" leadingIcon={<Trash2 size={16} />} disabled={sel.status === 'rendering'} onClick={remove} data-testid="exports-delete">{t('Delete')}</Button>
              </div>
              <section className="lf-mpanel" aria-labelledby="mxo-about">
                <h2 id="mxo-about" className="lf-mpanel__title">{t('About this export')}</h2>
                <dl className="lf-mfacts">
                  {v2Of(sel).projectRevision != null && <><dt>{t('Made from')}</dt><dd>{t('Project revision {n}', { n: v2Of(sel).projectRevision! })}</dd></>}
                  <dt>{t('Format')}</dt><dd>{[sel.width && sel.height ? `${sel.width} × ${sel.height}` : sel.aspect, sel.kind === 'video' && v2Of(sel).fps ? t('{n} fps', { n: v2Of(sel).fps! }) : null, sel.format === 'mp4' ? 'MP4 (H.264)' : fmtName(sel.format)].filter(Boolean).join(' · ')}</dd>
                  <dt>{sel.kind === 'video' ? t('Length and size') : t('Size')}</dt><dd>{[sel.kind === 'video' && v2Of(sel).seconds != null ? clock(v2Of(sel).seconds!) : null, mb(sel.bytes)].filter(Boolean).join(' · ') || '—'}</dd>
                  <dt>{t('Where it is')}</dt><dd data-testid="exports-where">{kept ? whereLine(t, local.has(sel.id), kept) : local.has(sel.id) ? t('On this device · kept for {n} days', { n: MEDIA_CONFIG.keepDays }) : t('Not on this device')}</dd>
                </dl>
              </section>
              {sel.status === 'ready' && loaded === sel.id && !carousel && <SaveToAccount key={sel.id} jobId={sel.id} blob={file?.id === sel.id ? file.blob : null} name={fileName(p.title, sel.aspect, sel.format)} saved={kept} space={space} />}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

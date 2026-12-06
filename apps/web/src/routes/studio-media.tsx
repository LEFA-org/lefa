// Studio › Media (MED10 목록 · MED11 빈 화면 · MED18 무료 한도 · MEDM01): 만든 이미지 · 회전 영상, 이번 달 사용량.
// 파일은 서버에 없다 — 작은 그림 · 내려받기는 이 기기의 브라우저 저장소(lib/media/store)에서. 만드는 중이면 몇 초마다 진행을 다시 읽는다.
// 실패 · 끊김 · 취소된 것은 카드에서 바로 "Try again"(같은 설정, retryMedia) — 다른 것을 만드는 중이면 대기열에 넣을 수 있다 (lib/media/queue)
import { Award, Box, Clapperboard, Clock, Download, Image as ImageIcon, MoreHorizontal, Play, Plus, RefreshCw, Video } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Button, DropdownMenu, IconButton, MenuItem, Progress, Tag, useToast } from 'ultima-ds';
import { mediaDownloaded, retryMedia } from '@/actions/media';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { QueueOffer, QueuePanel } from '@/components/media/Queue';
import { apiClientLoader } from '@/lib/api';
import { useT, type T } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { enqueue } from '@/lib/media/queue';
import { startRun } from '@/lib/media/runner';
import { fileName, getResult, localResults, saveFile } from '@/lib/media/store';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { useRoot } from '@/lib/root';
import { MEDIA_ASPECTS, MEDIA_CONFIG, type MediaFormat } from '@api/lib/media-config';
import type { ActiveJob, MediaJobRow } from '@api/lib/media-jobs';
import type { MediaUsage } from '@api/lib/media-limits';
import { turntable } from '@api/lib/media-layout';
import type { load } from '@api/loaders/studio-media';

export const clientLoader = apiClientLoader<typeof load>('studio-media');
export { HydrateFallback } from '@/components/PageLoading';
export const meta = () => studioTitle('Media');

const FOUNDING = '/founding-creators';

function Meter({ u, icon, label }: { u: MediaUsage; icon: ReactNode; label: string }) {
  const t = useT(); const full = u.limit !== null && u.used >= u.limit;
  return (
    <div className="lf-mmeter" data-full={full || undefined}>
      <div className="lf-row lf-row--between"><span className="lf-row lf-muted">{icon}{label}</span><b className="lf-mmeter__n">{u.limit === null ? t('{used} · no limit', { used: u.used }) : t('{used} of {limit}', { used: u.used, limit: u.limit })}</b></div>
      {u.limit !== null && <Progress value={Math.min(u.used, u.limit)} max={u.limit} tone={full ? 'danger' : 'neutral'} label={label} />}
    </div>
  );
}

const statusOf = (t: T, j: MediaJobRow) => j.status === 'rendering' ? <Tag color="info" dot>{t('Rendering · {pct}%', { pct: j.progress })}</Tag>
  : j.status === 'ready' ? <Tag color="success" dot>{t('Ready')}</Tag> : j.status === 'failed' ? <Tag color="danger" dot>{t('Failed')}</Tag> : <Tag color="neutral" dot>{t('Stopped')}</Tag>;

export default function StudioMedia() {
  const { jobs, usage, creator } = useLoaderData<typeof clientLoader>();
  const t = useT(); const router = useRouter(); const sp = useSearchParams(); const { toast } = useToast(); const { viewer } = useRoot();
  const [retrying, setRetrying] = useState<string | null>(null); const inflight = useRef(false);
  const [offer, setOffer] = useState<{ job: MediaJobRow; active: ActiveJob } | null>(null);
  const [local, setLocal] = useState<Map<string, { thumb: string | null; at: number }>>(new Map());
  useEffect(() => { void localResults().then(setLocal); }, [jobs]);
  // 만드는 중인 것이 있으면 진행을 다시 읽는다
  const live = jobs.some((j) => j.status === 'rendering');
  useEffect(() => { if (!live) return; const i = setInterval(() => router.refresh(), 4000); return () => clearInterval(i); }, [live, router]);
  const tab = sp.get('tab') === 'images' ? 'image' : sp.get('tab') === 'videos' ? 'video' : null;
  const shown = tab ? jobs.filter((j) => j.kind === tab) : jobs;
  const videoFull = usage.video.limit !== null && usage.video.used >= usage.video.limit;
  const imageFull = usage.image.limit !== null && usage.image.used >= usage.image.limit;
  const resets = t.date(usage.video.resetsAt, { month: 'short', day: 'numeric' });

  const download = async (j: MediaJobRow) => {
    const r = await getResult(j.id); if (!r) return;
    saveFile(r.blob, fileName(j.work?.title ?? 'lefa-media', j.aspect, j.format)); void mediaDownloaded(j.id);
  };
  const labelsOf = (title: string) => ({ title, byline: t('by {name}', { name: creator }) });
  /** Try again: 같은 작품 · 종류 · 비율 · 형식 · 설정으로 새 작업 (서버가 다시 확인한다). 누르는 동안 버튼을 막는다 — 두 번 눌려도 서버가 하나만 시작한다 */
  const retry = async (j: MediaJobRow) => {
    if (!j.work || inflight.current) return;
    inflight.current = true; setRetrying(j.id); setOffer(null);
    try {
      const r = await retryMedia(j.id);
      if ('error' in r) {
        if (r.code === 'busy' && r.active) setOffer({ job: j, active: r.active });
        else toast({ title: t(r.error), tone: 'danger' });
        return;
      }
      startRun({ id: r.jobId, token: r.token, kind: j.kind, aspect: j.aspect, format: j.format as MediaFormat, revisionId: r.revisionId, settings: j.settings, labels: labelsOf(j.work.title), title: j.work.title });
      router.push(`/studio/media/${r.jobId}`);
    } finally { inflight.current = false; setRetrying(null); }
  };
  const queueOffer = () => {
    const j = offer?.job; setOffer(null);
    if (!j?.work || !viewer) return;
    const ok = enqueue(viewer.id, { projectId: j.work.id, kind: j.kind, aspect: j.aspect, format: j.format as MediaFormat, settings: j.settings, title: j.work.title, labels: labelsOf(j.work.title) });
    toast(ok ? { title: t('Added to the queue'), tone: 'success' } : { title: t('The queue is full'), tone: 'danger' });
  };
  const tabs: [string, string][] = [['', 'All'], ['images', 'Images'], ['videos', 'Videos']];
  return (
    <div className="lf-stack lf-mlist">
      <div className="lf-row lf-row--between lf-row--wrap" style={{ alignItems: 'flex-end' }}>
        <div className="lf-stack" style={{ gap: 4 }}>
          <h1 className="lf-title">{t('Media')}</h1>
          <p className="lf-muted">{t('Images and turntable videos made from your works. They’re made on your device.')}</p>
        </div>
        <div className="lf-row lf-hide-mobile">
          {videoFull ? <>
            <LinkButton href="/studio/media/new?kind=image" icon={<ImageIcon size={16} />} variant="secondary">{t('New image')}</LinkButton>
            <span className="ult-button" data-variant="primary" data-size="md" aria-disabled="true"><span className="ult-button__label">{t('New video')}</span></span>
          </> : <>
            {jobs.length > 0 && <LinkButton href="/tools/media/try" icon={<Play size={16} />} variant="secondary">{t('Try a sample')}</LinkButton>}
            <LinkButton href="/studio/media/new" icon={<Plus size={16} />} variant="primary">{t('New media')}</LinkButton>
          </>}
        </div>
      </div>

      {videoFull && (
        <Alert tone="warning" title={t('You’ve made all {n} videos for this month', { n: usage.video.limit ?? 0 })}>
          {t('Your video limit resets on {date}. Images and downloads of videos you already made still work.', { date: resets })}
        </Alert>
      )}
      {imageFull && !videoFull && <Alert tone="warning" title={t('You’ve made all {n} images for this month', { n: usage.image.limit ?? 0 })}>{t('Your limit resets on {date}. Downloads of what you already made still work.', { date: resets })}</Alert>}

      <section className="lf-panel lf-mmeters" aria-label={t('Monthly limits')}>
        <Meter u={usage.video} icon={<Video size={16} aria-hidden />} label={t('Videos this month')} />
        <Meter u={usage.image} icon={<ImageIcon size={16} aria-hidden />} label={t('Images this month')} />
        <div className="lf-stack" style={{ gap: 2 }}><b>{t('Monthly limits')}</b><span className="lf-caption">{t('Reset on {date}. Founding Creators get more.', { date: resets })}</span></div>
      </section>

      {videoFull && (
        <section className="lf-panel lf-row lf-row--between lf-row--wrap">
          <div className="lf-stack" style={{ gap: 4 }}><b className="lf-row"><Award size={18} aria-hidden />{t('Founding Creators get more videos')}</b><span className="lf-caption">{t('Approved Founding Creators get more videos a month while the program runs.')}</span></div>
          <LinkButton href={FOUNDING} size="sm">{t('See Founding Creators')}</LinkButton>
        </section>
      )}

      {offer && <QueueOffer active={offer.active} onAdd={queueOffer} onClose={() => setOffer(null)} />}
      <QueuePanel />

      {jobs.length === 0 ? <Empty /> : <>
        <div className="lf-row lf-row--between lf-row--wrap">
          <nav className="lf-mtabs" aria-label={t('Filter')}>
            {tabs.map(([k, l]) => <Link key={k} href={k ? `/studio/media?tab=${k}` : '/studio/media'} aria-current={(sp.get('tab') ?? '') === k ? 'page' : undefined} scroll={false}>{t(l)}</Link>)}
          </nav>
          <span className="lf-caption lf-row"><Clock size={14} aria-hidden />{t('Files are kept on this device for {n} days, then removed. Download what you want to keep.', { n: MEDIA_CONFIG.keepDays })}</span>
        </div>
        <ul className="lf-mgrid" aria-label={t('Your media')}>
          {shown.map((j) => {
            const l = local.get(j.id); const href = `/studio/media/${j.id}`;
            const thumb = l?.thumb ?? j.work?.cover ?? null;
            return (
              <li key={j.id} className="lf-mcard" data-status={j.status}>
                <Link href={href} className="lf-mcard__thumb" aria-label={t('Open {title}', { title: j.work?.title ?? t('Deleted work') })}>
                  <span className="lf-mcard__frame" style={{ aspectRatio: j.aspect.replace(':', ' / ') }}>{thumb ? <img src={thumb} alt="" loading="lazy" /> : <Box size={20} aria-hidden />}</span>
                  {j.kind === 'video' && <span className="lf-pill lf-mcard__len"><Video size={12} aria-hidden />{t('{n} s', { n: turntable(j.settings.speed).seconds })}</span>}
                </Link>
                <div className="lf-mcard__body">
                  <b className="lf-clamp1">{j.work?.title ?? t('Deleted work')}</b>
                  <span className="lf-caption">{[j.kind === 'video' ? t('Turntable') : t('Image'), j.aspect, j.status === 'ready' || j.kind === 'image' ? j.format.toUpperCase() : null].filter(Boolean).join(' · ')}</span>
                  <div className="lf-row lf-row--between">
                    {statusOf(t, j)}
                    <span className="lf-row" style={{ gap: 2 }}>
                      {j.status === 'rendering' && <Link href={href} className="lf-mcard__open">{t('Open')}</Link>}
                      {j.status === 'ready' && <IconButton variant="ghost" size="sm" icon={<Download size={16} />} aria-label={l ? t('Download') : t('Not on this device')} disabled={!l} onClick={() => download(j)} />}
                      {j.work && (
                        <DropdownMenu aria-label={t('More')} trigger={<IconButton variant="ghost" size="sm" icon={<MoreHorizontal size={16} />} aria-label={t('More for {title}', { title: j.work.title })} />}>
                          <MenuItem onClick={() => router.push(href)}>{t('Open')}</MenuItem>
                          <MenuItem onClick={() => router.push(`/studio/media/new?work=${j.work!.id}&from=${j.id}&kind=${j.kind}`)}>{t('Make another')}</MenuItem>
                        </DropdownMenu>
                      )}
                    </span>
                  </div>
                  {j.status === 'rendering' && <Progress value={j.progress} label={t('Progress')} />}
                  {(j.status === 'failed' || j.status === 'interrupted' || j.status === 'cancelled') && j.work && (
                    <Button size="sm" variant="secondary" fullWidth leadingIcon={<RefreshCw size={14} />} loading={retrying === j.id} disabled={!!retrying} onClick={() => retry(j)}
                      aria-label={t('Try again: {title}', { title: `${j.work.title} · ${j.kind === 'video' ? t('Turntable') : t('Image')} ${j.aspect}` })}>{t('Try again')}</Button>
                  )}
                  <span className="lf-caption">{j.status === 'failed' ? t(j.error ?? 'Something went wrong.') : j.status === 'interrupted' ? t('The tab was closed before it finished') : j.status === 'cancelled' ? t('Cancelled') : t.ago(j.createdAt)}</span>
                </div>
              </li>
            );
          })}
        </ul>
        {shown.length === 0 && <p className="lf-caption">{tab === 'video' ? t('No videos yet.') : t('No images yet.')}</p>}
      </>}
      <div className="lf-mlist__cta lf-show-mobile"><LinkButton href={videoFull ? '/studio/media/new?kind=image' : '/studio/media/new'} variant="primary" icon={<Plus size={16} />} full>{videoFull ? t('New image') : t('New media')}</LinkButton></div>
    </div>
  );
}

function Empty() {
  const t = useT();
  const sizes: [string, string][] = [['1:1', 'Square · feed'], ['4:5', 'Portrait · Instagram'], ['9:16', 'Vertical · Reels, Shorts'], ['16:9', 'Wide · YouTube']];
  return <>
    <section className="lf-panel lf-stack lf-mempty">
      <span className="lf-mempty__icon" aria-hidden><Clapperboard size={20} /></span>
      <h2 className="lf-h2">{t('No media yet')}</h2>
      <p className="lf-muted">{t('Make a still image or a turntable video from any work with a 3D model. Pick a size for where you post, a background and an angle — the preview is the file you get.')}</p>
      <div className="lf-row lf-row--wrap" style={{ justifyContent: 'center' }}>
        <LinkButton href="/studio/media/new" variant="primary" icon={<Plus size={16} />}>{t('New media')}</LinkButton>
        <LinkButton href="/tools/media/try" icon={<Play size={16} />}>{t('Try with a sample')}</LinkButton>
      </div>
    </section>
    <h2 className="lf-h2">{t('Sizes you can make')}</h2>
    <ul className="lf-msizes" aria-label={t('Sizes you can make')}>
      {MEDIA_ASPECTS.map((a, i) => (
        <li key={a}><span className="lf-msizes__box" style={{ aspectRatio: a.replace(':', ' / ') }} aria-hidden /><span className="lf-caption">{a} · {t(sizes[i]![1])}</span></li>
      ))}
    </ul>
  </>;
}

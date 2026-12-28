// Studio › Media (MED10 목록 · MED11 빈 화면 · MED18 무료 한도 · MEDM01): 만든 이미지 · 회전 영상, 이번 달 사용량.
// 파일은 서버에 없다 — 작은 그림 · 내려받기는 이 기기의 브라우저 저장소(lib/media/store)에서. 만드는 중이면 몇 초마다 진행을 다시 읽는다.
// 카드 목록은 components/media/JobGrid (Media Lab v2의 Exports 탭과 같이 쓴다). MEDIA_LAB_V2가 켜져 있으면 이 화면 대신 프로젝트 목록(components/media/MyMedia)
import { Award, Clapperboard, Clock, Image as ImageIcon, Play, Plus, Video } from 'lucide-react';
import { useEffect } from 'react';
import { useLoaderData } from 'react-router';
import { Alert } from 'ultima-ds';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { JobGrid, Meter } from '@/components/media/JobGrid';
import { MyMedia } from '@/components/media/MyMedia';
import { QueuePanel } from '@/components/media/Queue';
import { apiClientLoader } from '@/lib/api';
import { useMediaOpened } from '@/lib/events';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { useRouter, useSearchParams } from '@/lib/navigation';
import { MEDIA_ASPECTS, MEDIA_CONFIG } from '@api/lib/media-config';
import type { load } from '@api/loaders/studio-media';

export const clientLoader = apiClientLoader<typeof load>('studio-media');
export { HydrateFallback } from '@/components/PageLoading';
export { MediaRouteError as ErrorBoundary } from '@/components/media/MediaRouteError'; // 없는 것 · 남의 것 · 오프라인 (MLST)
export const meta = () => studioTitle('Media');

const FOUNDING = '/founding-creators';
type Data = Awaited<ReturnType<typeof load>>;

export default function StudioMedia() {
  const d = useLoaderData<typeof clientLoader>();
  useMediaOpened(); // 퍼널: Media Lab을 열었다 (하루 한 번)
  return d.v2 ? <MyMedia d={d} /> : <Jobs d={d} />; // Media Lab v2 (MEDIA_LAB_V2): 프로젝트 · Exports 탭
}

function Jobs({ d: { jobs, usage, creator, hasSamples } }: { d: Data }) {
  const t = useT(); const router = useRouter(); const sp = useSearchParams();
  // 만드는 중인 것이 있으면 진행을 다시 읽는다
  const live = jobs.some((j) => j.status === 'rendering');
  useEffect(() => { if (!live) return; const i = setInterval(() => router.refresh(), 4000); return () => clearInterval(i); }, [live, router]);
  const tab = sp.get('tab') === 'images' ? 'image' : sp.get('tab') === 'videos' ? 'video' : null;
  const shown = tab ? jobs.filter((j) => j.kind === tab) : jobs;
  const videoFull = usage.video.limit !== null && usage.video.used >= usage.video.limit;
  const imageFull = usage.image.limit !== null && usage.image.used >= usage.image.limit;
  const resets = t.date(usage.video.resetsAt, { month: 'short', day: 'numeric' });

  const tabs: [string, string][] = [['', 'All'], ['images', 'Images'], ['videos', 'Videos']];
  return (
    <div className="lf-stack lf-mlist">
      <div className="lf-row lf-row--between lf-row--wrap" style={{ alignItems: 'flex-end' }}>
        <div className="lf-stack" style={{ gap: 4 }}>
          <h1 className="lf-title">{t('Media Lab')}</h1>
          <p className="lf-muted">{t('Images and turntable videos made from your works. They’re made on your device.')}</p>
        </div>
        <div className="lf-row lf-hide-mobile">
          {videoFull ? <>
            <LinkButton href="/studio/media/new?kind=image" icon={<ImageIcon size={16} />} variant="secondary">{t('New image')}</LinkButton>
            <span className="ult-button" data-variant="primary" data-size="md" aria-disabled="true"><span className="ult-button__label">{t('New video')}</span></span>
          </> : <>
            {jobs.length > 0 && hasSamples && <LinkButton href="/tools/media/try" icon={<Play size={16} />} variant="secondary">{t('Try a sample')}</LinkButton>}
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

      <QueuePanel />

      {jobs.length === 0 ? <Empty hasSamples={hasSamples} /> : <>
        <div className="lf-row lf-row--between lf-row--wrap">
          <nav className="lf-mtabs" aria-label={t('Filter')}>
            {tabs.map(([k, l]) => <Link key={k} href={k ? `/studio/media?tab=${k}` : '/studio/media'} aria-current={(sp.get('tab') ?? '') === k ? 'page' : undefined} scroll={false}>{t(l)}</Link>)}
          </nav>
          <span className="lf-caption lf-row"><Clock size={14} aria-hidden />{t('Files are kept on this device for {n} days, then removed. Download what you want to keep.', { n: MEDIA_CONFIG.keepDays })}</span>
        </div>
        <JobGrid jobs={shown} creator={creator} label={t('Your media')} />
        {shown.length === 0 && <p className="lf-caption">{tab === 'video' ? t('No videos yet.') : t('No images yet.')}</p>}
      </>}
      <div className="lf-mlist__cta lf-show-mobile"><LinkButton href={videoFull ? '/studio/media/new?kind=image' : '/studio/media/new'} variant="primary" icon={<Plus size={16} />} full>{videoFull ? t('New image') : t('New media')}</LinkButton></div>
    </div>
  );
}

function Empty({ hasSamples }: { hasSamples: boolean }) {
  const t = useT();
  const sizes: [string, string][] = [['1:1', 'Square · Instagram feed'], ['4:5', 'Portrait'], ['9:16', 'Vertical · Reels, Shorts'], ['16:9', 'Wide · YouTube']];
  return <>
    <section className="lf-panel lf-stack lf-mempty">
      <span className="lf-mempty__icon" aria-hidden><Clapperboard size={20} /></span>
      <h2 className="lf-h2">{t('No media yet')}</h2>
      <p className="lf-muted">{t('Make a still image or a turntable video from any work with a 3D model. Pick a size for where you post, a background and an angle — the preview is the file you get.')}</p>
      <div className="lf-row lf-row--wrap" style={{ justifyContent: 'center' }}>
        <LinkButton href="/studio/media/new" variant="primary" icon={<Plus size={16} />}>{t('New media')}</LinkButton>
        {hasSamples && <LinkButton href="/tools/media/try" icon={<Play size={16} />}>{t('Try with a sample')}</LinkButton>}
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

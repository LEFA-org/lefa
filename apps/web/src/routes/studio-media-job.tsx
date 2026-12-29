// Studio › Media › 작업 (MED15 만드는 중 · MED16 다 됨 · MED17 실패 · MED19 끊김 · 비공개면 공유 끔 · MEDM03 · MEDM04).
// 그리기는 시작한 탭이 한다(lib/media/runner) — 이 탭에 실행이 있으면 그 진행을, 없으면 서버의 상태를 보인다.
// 같은 탭을 새로 고쳤다면(토큰은 남고 실행은 없다) 서버에 "끊김"을 알리고 다시 시작하게 한다 — 한도에 세지 않는다.
// "Try again"은 같은 설정으로 새 작업(retryMedia), 다른 것을 만드는 중이면 대기열에 넣을 수 있다 (lib/media/queue · components/media/Queue)
// Media Lab v2가 켜져 있으면: 프로젝트에 붙은 작업은 위에 "Open project", 다 된 회전 영상 옆에 그 작품으로 새 영상 프로젝트 만들기
import { AlertTriangle, CheckCircle2, Circle, CircleX, Clapperboard, Clock, Download, FolderOpen, Link2, Loader2, RefreshCw, Share2 } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Button, Collapsible, Progress, Tag, useToast } from 'ultima-ds';
import { cancelMedia, mediaDownloaded, retryMedia, startMedia } from '@/actions/media';
import { useConfirm } from '@/components/Confirm';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { QueueOffer, QueuePanel } from '@/components/media/Queue';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { studioTitle } from '@/lib/meta';
import { enqueue } from '@/lib/media/queue';
import { cancelRun, percent, reportOrphan, runOf, startRun, subscribe, type RunState } from '@/lib/media/runner';
import { fileName, getResult, saveFile } from '@/lib/media/store';
import { useRouter } from '@/lib/navigation';
import { useRoot } from '@/lib/root';
import { MEDIA_CONFIG, type MediaFormat } from '@api/lib/media-config';
import type { ActiveJob } from '@api/lib/media-jobs';
import { turntable } from '@api/lib/media-layout';
import type { load } from '@api/loaders/studio-media-job';
import { asZip, isCarouselSettings, zipFileName } from '@/lib/media/carousel';

export const clientLoader = apiClientLoader<typeof load>('studio-media-job');
export { HydrateFallback } from '@/components/PageLoading';
export { MediaRouteError as ErrorBoundary } from '@/components/media/MediaRouteError'; // 없는 것 · 남의 것 · 오프라인 (MLST)
export const meta = () => studioTitle('Media');

const clock = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export default function MediaJob() {
  const d = useLoaderData<typeof clientLoader>();
  const { job } = d;
  const t = useT(); const router = useRouter(); const { toast } = useToast(); const confirm = useConfirm(); const { viewer, mediaV2 } = useRoot();
  const [pending, setPending] = useState(false); const inflight = useRef(false);
  const [offer, setOffer] = useState<{ active: ActiveJob; smaller: boolean } | null>(null);
  const [run, setRun] = useState<RunState | null>(null);
  const [orphan, setOrphan] = useState(false);
  const [file, setFile] = useState<{ blob: Blob; url: string } | null>(null);
  const [now, setNow] = useState(Date.now());
  const shown = useRef<HTMLDivElement>(null);
  const title = job.work?.title ?? t('Deleted work');
  const kindName = job.kind === 'video' ? t('Turntable') : t('Image');
  const label = `${title} · ${kindName} ${job.aspect}`;

  // 이 탭의 실행 구독 · 새로 고친 탭이면 끊김 알림
  useEffect(() => {
    if (runOf(job.id)) return subscribe(job.id, setRun);
    if (job.status === 'rendering') void reportOrphan(job.id).then((was) => { if (was) { setOrphan(true); router.refresh(); } });
    return undefined;
  }, [job.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // 다른 탭 · 기기가 만드는 중이면 서버의 진행을 몇 초마다 다시 읽는다
  useEffect(() => {
    if (run || job.status !== 'rendering') return;
    const i = setInterval(() => router.refresh(), 4000); return () => clearInterval(i);
  }, [run, job.status, router]);
  useEffect(() => { if (run?.stage === 'ready' || run?.stage === 'failed' || run?.stage === 'cancelled') router.refresh(); }, [run?.stage]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!run || run.stage === 'ready' || run.stage === 'failed') return; const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, [run]);
  // 그리는 프레임을 화면에 붙인다 (출력 크기 캔버스를 CSS로 줄여서)
  useEffect(() => { const el = shown.current; if (!el || !run) return; if (run.canvas.parentElement !== el) { el.replaceChildren(run.canvas); run.canvas.className = 'lf-mjob__canvas'; run.canvas.setAttribute('aria-hidden', 'true'); } }, [run]);
  // 다 된 파일: 이 탭의 결과 또는 이 기기의 저장소
  const done = job.status === 'ready' || run?.stage === 'ready';
  useEffect(() => {
    if (!done) return;
    let url = ''; let live = true;
    void (async () => {
      const blob = run?.blob ?? (await getResult(job.id))?.blob ?? null;
      if (blob && live) { url = URL.createObjectURL(blob); setFile({ blob, url }); }
    })();
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [done, job.id, run?.blob]);

  const carousel = isCarouselSettings(job.settings); // Photo carousel(P3)의 파일은 zip — 이미지로 미리 보이지 않고 공유 · 서버 보관도 없다
  const download = () => { if (!file) return; if (carousel) { const z = asZip(file.blob); if (!z) return; saveFile(z, zipFileName(title, job.aspect)); } else saveFile(file.blob, fileName(title, job.aspect, job.format)); void mediaDownloaded(job.id); };
  const share = async () => {
    if (!file || !job.work) return;
    const url = new URL(`/projects/${job.work.id}`, location.origin).toString();
    const f = new File([file.blob], fileName(title, job.aspect, job.format), { type: file.blob.type });
    if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], url, title }); return; } catch { return; } }
    await navigator.clipboard.writeText(url).catch(() => undefined);
    toast({ title: t('Link copied'), description: t('This browser can’t share files. Download the file and post it with the link.'), tone: 'success' });
  };
  const stop = async () => {
    if (!(await confirm({ title: t('Stop making this video?'), description: t('What’s made so far is thrown away. It won’t count toward your limit.'), confirmLabel: t('Stop'), cancelLabel: t('Keep rendering') }))) return;
    cancelRun(job.id); await cancelMedia(job.id); router.refresh();
  };
  /** Try again: 같은 설정으로 새 작업 (retryMedia — 서버가 이 작업의 설정을 읽는다). smaller: 짧은 변 720으로 바꿔 새로 시작 */
  const settingsFor = (smaller: boolean) => ({ ...job.settings, smaller: smaller || job.settings.smaller });
  const labels = { title, byline: t('by {name}', { name: d.creator }) };
  const again = async (smaller = false) => {
    if (!job.work) { router.push('/studio/media/new'); return; }
    if (inflight.current) return;
    inflight.current = true; setPending(true); setOffer(null);
    try {
      const r = smaller ? await startMedia({ projectId: job.work.id, kind: job.kind, aspect: job.aspect, format: job.format as MediaFormat, settings: settingsFor(true), mediaProjectId: job.mediaProjectId }) : await retryMedia(job.id);
      if ('error' in r) {
        if (r.code === 'busy' && r.active) setOffer({ active: r.active, smaller });
        else toast({ title: t(r.error), tone: 'danger' });
        return;
      }
      startRun({ id: r.jobId, token: r.token, kind: job.kind, aspect: job.aspect, format: job.format as MediaFormat, revisionId: r.revisionId, settings: settingsFor(smaller), labels, title });
      router.push(`/studio/media/${r.jobId}`);
    } finally { inflight.current = false; setPending(false); }
  };
  const queueOffer = () => {
    const smaller = offer?.smaller ?? false; setOffer(null);
    if (!job.work || !viewer) return;
    const ok = enqueue(viewer.id, { projectId: job.work.id, mediaProjectId: job.mediaProjectId, kind: job.kind, aspect: job.aspect, format: job.format as MediaFormat, settings: settingsFor(smaller), title, labels }) === 'added';
    toast(ok ? { title: t('Added to the queue'), tone: 'success' } : { title: t('The queue is full'), tone: 'danger' });
  };

  const status = run && !['ready', 'failed', 'cancelled'].includes(run.stage) ? 'rendering' : job.status;
  const editHref = (extra = '') => (job.work ? `/studio/media/new?work=${job.work.id}&from=${job.id}${extra}` : '/studio/media/new');
  const tag = status === 'rendering' ? <Tag color="info" dot>{t('Rendering')}</Tag> : status === 'ready' ? <Tag color="success" dot>{t('Ready')}</Tag> : status === 'failed' ? <Tag color="danger" dot>{t('Failed')}</Tag> : <Tag color="neutral" dot>{t('Stopped')}</Tag>;
  const seconds = turntable(job.settings.speed).seconds;
  const textName = [job.settings.text.title && t('Work name'), job.settings.text.byline && t('creator name')].filter(Boolean).join(', ') || t('No text');
  const fmt = job.format === 'mp4' ? 'MP4 · H.264' : job.format.toUpperCase();
  const pct = run ? percent(run) : job.progress;

  return (
    <div className="lf-stack lf-mjob" style={{ gap: 16 }}>
      <div className="lf-row lf-row--between">
        <nav className="lf-mcrumbs" aria-label={t('Breadcrumb')}><Link href="/studio/media">{t('Media Lab')}</Link><span aria-hidden>›</span><span aria-current="page">{label}</span></nav>
        <span className="lf-row" style={{ gap: 8 }}>
          {mediaV2 && job.mediaProjectId && <LinkButton href={`/studio/media/projects/${job.mediaProjectId}`} size="sm" variant="ghost" icon={<FolderOpen size={14} />}>{t('Open project')}</LinkButton>}
          {tag}
        </span>
      </div>
      <div className="lf-mjob__grid">
        <div className="lf-mjob__stage" data-dim={status === 'rendering' || status === 'failed' || undefined}>
          {status === 'rendering' && run && run.stage === 'frames' && job.kind === 'video' && <span className="lf-mstage__badge"><Loader2 size={14} className="lf-spin" aria-hidden />{t('Rendering frame {n} of {total}', { n: run.frame, total: run.frames })}</span>}
          {file && job.kind === 'video' ? <video className="lf-mjob__media" src={file.url} controls loop playsInline aria-label={t('Preview of {title}', { title })} />
            : file && !carousel ? <img className="lf-mjob__media" src={file.url} alt={t('Preview of {title}', { title })} />
            : run ? <div ref={shown} className="lf-mjob__live" style={{ aspectRatio: `${run.width} / ${run.height}`, '--ar': run.width / run.height } as CSSProperties} />
            : <div className="lf-mjob__empty" style={{ aspectRatio: job.aspect.replace(':', ' / '), '--ar': Number(job.aspect.split(':')[0]) / Number(job.aspect.split(':')[1]) } as CSSProperties}>{job.work?.cover ? <img src={job.work.cover} alt="" /> : null}</div>}
        </div>

        <aside className="lf-stack lf-mjob__side" style={{ gap: 12 }}>
          {offer && <QueueOffer active={offer.active} onAdd={queueOffer} onClose={() => setOffer(null)} />}
          {/* 화면 읽기 프로그램에는 상태가 바뀔 때만 알린다 (프레임마다 바뀌는 숫자는 진행 막대가 들고 있다) */}
          <p className="lf-visually-hidden" role="status">{status === 'rendering' ? (job.kind === 'video' ? t('Making your video') : t('Making your image')) : status === 'ready' ? (job.kind === 'video' ? t('Your video is ready') : t('Your image is ready')) : ''}</p>
          {status === 'rendering' && (run ? <>
            <section className="lf-mpanel">
              <h1 className="lf-h2">{job.kind === 'video' ? t('Making your video') : t('Making your image')}</h1>
              <b className="lf-mjob__pct">{pct}%</b>
              <Progress value={pct} label={t('Progress')} />
              <ol className="lf-msteps">
                <Step done={run.stage !== 'loading'} now={run.stage === 'loading'}>{t('Loading the 3D model')}</Step>
                <Step done={run.stage === 'encoding'} now={run.stage === 'frames'}>{job.kind === 'video' ? t('Rendering frames · {n} of {total}', { n: run.frame, total: run.frames }) : t('Rendering the image')}</Step>
                {job.kind === 'video' && <Step done={false} now={run.stage === 'encoding'}>{t('Saving as {format}', { format: run.format.toUpperCase() })}</Step>}
                <Step done={false} now={false}>{t('Ready to download')}</Step>
              </ol>
              <div className="lf-row lf-row--between lf-caption"><span>{t('Time so far')}</span><b>{clock(now - run.startedAt)}</b></div>
              {run.stage === 'frames' && run.frame > 5 && <div className="lf-row lf-row--between lf-caption"><span>{t('About')}</span><b>{t('{time} left', { time: clock(((now - run.startedAt) / run.frame) * (run.frames - run.frame)) })}</b></div>}
            </section>
            <Alert tone="warning" icon={<AlertTriangle size={16} />} title={<><span className="lf-hide-mobile">{t('Keep this tab open')}</span><span className="lf-show-mobile">{t('Keep this screen on')}</span></>}>
              <span className="lf-hide-mobile">{t('The video is made on this device. Closing or reloading the tab stops it — you can start again from Media.')}</span>
              <span className="lf-show-mobile">{t('This device stops the video when the screen locks or you switch apps. You can start again from Media.')}</span>
            </Alert>
            <div><Button variant="secondary" onClick={stop}>{t('Cancel')}</Button></div>
            <p className="lf-caption">{t('Cancelled and failed videos don’t count toward your monthly limit.')}</p>
          </> : (
            <section className="lf-mpanel">
              <h1 className="lf-h2">{t('Being made in another tab')}</h1>
              <Progress value={job.progress} label={t('Progress')} showValue />
              <p className="lf-caption">{t('This one is rendering in another tab or on another device. If that tab closes, it stops within a minute and doesn’t count.')}</p>
              <div><Button variant="secondary" onClick={async () => { await cancelMedia(job.id); router.refresh(); }}>{t('Cancel it')}</Button></div>
            </section>
          ))}

          {status === 'ready' && <>
            <section className="lf-mpanel">
              <h1 className="lf-h2 lf-row"><CheckCircle2 size={20} className="lf-ok" aria-hidden />{job.kind === 'video' ? t('Your video is ready') : t('Your image is ready')}</h1>
              <dl className="lf-mfacts">
                <dt>{t('File')}</dt><dd>{fmt}</dd>
                <dt>{t('Size')}</dt><dd>{job.aspect} · {job.width ?? '?'} × {job.height ?? '?'}</dd>
                {job.kind === 'video' && <><dt>{t('Length')}</dt><dd>{t('{n} s · one full turn', { n: seconds })}</dd></>}
                <dt>{t('Text')}</dt><dd>{textName}</dd>
              </dl>
              {file ? <Button variant="primary" fullWidth leadingIcon={<Download size={16} />} onClick={download} data-testid="media-download">{t('Download {format}', { format: job.format.toUpperCase() })}</Button>
                : <Alert tone="info" title={t('Not on this device')}>{t('Files stay in the browser that made them. Make it again here to download it.')}</Alert>}
              <Button variant="secondary" fullWidth leadingIcon={<Share2 size={16} />} disabled={!file || carousel || !job.work?.shareable} onClick={share}>{t('Share')}</Button>
              {job.work?.shareable
                ? <p className="lf-caption">{job.work.visibility === 'unlisted'
                  ? <><Link2 size={12} aria-hidden /> {t('{title} is link-only. Anyone with the link can open the work page, but it won’t show in Explore or search.', { title })}</>
                  : t('Share sends the file with a link to the work page. Sharing is on because the work is public.')}</p>
                : <div className="lf-stack" style={{ gap: 6 }}>
                  <p className="lf-caption">{t('{title} is private. Publish it to share with a link — you can still download the file and post it yourself.', { title })}</p>
                  {job.work && <LinkButton href={`/studio/projects/${job.work.id}?tab=publish`} variant="ghost" size="sm">{t('Go to Publish')}</LinkButton>}
                </div>}
            </section>
            {job.work && (
              <section className="lf-mpanel">
                <h2 className="lf-mpanel__title">{t('Make another')}</h2>
                <p className="lf-caption">{t('Same settings, different size — or switch to an image.')}</p>
                <div className="lf-row lf-row--wrap">
                  <LinkButton href={editHref('&kind=image&aspect=1:1')} size="sm">{t('{aspect} image', { aspect: '1:1' })}</LinkButton>
                  <LinkButton href={editHref('&kind=video&aspect=16:9')} size="sm">{t('{aspect} video', { aspect: '16:9' })}</LinkButton>
                  <LinkButton href={editHref(`&kind=${job.kind}`)} variant="ghost" size="sm">{t('Edit settings')}</LinkButton>
                </div>
                {mediaV2 && !job.mediaProjectId && <LinkButton href={`/studio/media/new?source=work&work=${job.work.id}`} variant="ghost" size="sm" icon={<Clapperboard size={14} />}>{t('Make a video project from this work')}</LinkButton>}
              </section>
            )}
            <p className="lf-caption lf-row"><Clock size={14} aria-hidden />{t('Kept on this device for {n} days.', { n: MEDIA_CONFIG.keepDays })}</p>
          </>}

          {status === 'failed' && <>
            <Alert tone="danger" icon={<CircleX size={16} />} title={job.kind === 'video' ? t('Couldn’t finish the video') : t('Couldn’t finish the image')}>
              {t(job.error ?? run?.error ?? 'Something went wrong.')} {t('Your settings are kept, and this try doesn’t count toward your limit.')}
            </Alert>
            <section className="lf-mpanel">
              <h2 className="lf-mpanel__title">{t('What you can do')}</h2>
              <Button variant="primary" fullWidth leadingIcon={<RefreshCw size={16} />} loading={pending} disabled={pending} onClick={() => again()} data-testid="media-retry">{t('Try again')}</Button>
              {job.kind === 'video' && !job.settings.smaller && <Button variant="secondary" fullWidth disabled={pending} onClick={() => again(true)}>{t('Try a smaller size')}</Button>}
              {job.kind === 'video' && job.work && <LinkButton href={editHref('&kind=image')} variant="ghost" full>{t('Make an image instead')}</LinkButton>}
              <p className="lf-caption">{t('Closing other tabs and apps helps. A smaller size uses less memory.')}</p>
            </section>
            <Collapsible trigger={<button type="button" className="lf-mtech">{t('Technical details')}</button>}>
              <p className="lf-caption lf-code">{job.error ?? run?.error ?? '—'} · {job.format} · {job.aspect} · {navigator.userAgent}</p>
            </Collapsible>
          </>}

          {(status === 'interrupted' || status === 'cancelled') && <>
            <Alert tone="warning" icon={<AlertTriangle size={16} />} title={status === 'cancelled' ? t('Stopped') : job.kind === 'video' ? t('The video wasn’t finished') : t('The image wasn’t finished')}>
              {status === 'cancelled' ? t('You stopped this one. Nothing was saved and it didn’t count toward your limit.') : t('The tab was closed while it was rendering. Nothing was saved and it didn’t count toward your limit.')}
            </Alert>
            {orphan && <p className="lf-caption">{t('This tab was reloaded, so the render stopped.')}</p>}
            <div className="lf-row lf-row--wrap"><Button variant="primary" leadingIcon={<RefreshCw size={16} />} loading={pending} disabled={pending} onClick={() => again()} data-testid="media-retry">{t('Try again')}</Button>{job.work && <LinkButton href={editHref(`&kind=${job.kind}`)} variant="ghost">{t('Edit settings')}</LinkButton>}</div>
            <p className="lf-caption">{t('Try again starts a new one with the same work and settings.')}</p>
          </>}
          <QueuePanel />
        </aside>
      </div>
    </div>
  );
}

function Step({ done, now, children }: { done: boolean; now: boolean; children: ReactNode }) {
  return <li className="lf-mstep" data-done={done || undefined} data-now={now || undefined}>{done ? <CheckCircle2 size={16} aria-hidden /> : now ? <Loader2 size={16} className="lf-spin" aria-hidden /> : <Circle size={16} aria-hidden />}<span>{children}</span></li>;
}

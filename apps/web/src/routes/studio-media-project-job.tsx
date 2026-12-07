// Media Lab v2 · 내보내기 작업 (D4 MLS06a Rendering · MLS06b Encoding · MLS06c Failed · MLS06d Ready · MLM05 휴대폰, /studio/media/projects/:id/exports/:jobId).
// 화면 상태는 job-state의 nextJobState가 정한다: 이 탭이 그리는 중이면 실행기(lib/media/runner)의 진행을 사건(start · loaded · frame · encode · succeed · fail · cancel)으로 넘기고,
// 아니면 서버 줄(fromDbJob). 진행률은 실제 프레임 수 그대로 — 인코딩은 끝을 알 수 없어 "Almost done"에 머문다.
// 새로 고친 탭(토큰은 있는데 실행이 없다)은 서버에 "끊김"을 알리고 Try again을 건넨다 (한도에 세지 않는다).
// Try again은 이 작업에 얼린 스냅샷(로더의 frozen — API-08)으로 이 탭에서 다시 그린다: 프로젝트가 그 뒤에 바뀌어도 그때의 판. 얼린 것이 없는 예전 작업은 서버가 그때의 프로젝트를 얼려 돌려준 것으로
import { AlertTriangle, ArrowLeft, CheckCircle2, Circle, Download, Image as ImageIcon, Lightbulb, Loader2, Pencil, Plus, RefreshCw, Settings2, Undo2 } from 'lucide-react';
import { useEffect, useReducer, useRef, useState, type CSSProperties } from 'react';
import { useLoaderData } from 'react-router';
import { Alert, Button, Progress, Tag, useToast } from '@/ui';
import { cancelMedia, mediaDownloaded } from '@/actions/media';
import { retryExport } from '@/actions/media-export';
import { useConfirm } from '@/components/Confirm';
import Link from '@/components/Link';
import { SaveToAccount, downloadSaved, previewUrl } from '@/components/media/SavedOutput';
import { LinkButton } from '@/components/LinkButton';
import { apiClientLoader } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { beginExport } from '@/lib/media/export-run';
import { reportOrphan, runOf, subscribe, type RunState } from '@/lib/media/runner';
import { fileName, getResult, saveFile } from '@/lib/media/store';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { MEDIA_CONFIG, type MediaFormat } from '@api/lib/media-config';
import {
  errorCodeOf, fromDbJob, initialJobState, jobHeadline, jobSteps, keepTabOpen, nextJobState, stoppedAt, userMessage,
  type JobEvent, type JobState,
} from '@api/lib/media-export';
import type { load } from '@api/loaders/studio-media-project-job';
import '@/styles/media-export.css';
import '@/styles/media-w2c.css';

export const clientLoader = apiClientLoader<typeof load>('studio-media-project-job');
export { HydrateFallback } from '@/components/PageLoading';
export { MediaRouteError as ErrorBoundary } from '@/components/media/MediaRouteError'; // 없는 것 · 남의 것 · 오프라인 (MLST)
export const meta = () => studioTitle('Export');

const clock = (sec: number) => { const s = Math.max(0, Math.round(sec)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const mb = (n: number | null | undefined) => (n ? `${Math.max(0.1, Math.round((n / 1024 / 1024) * 10) / 10)} MB` : null);
const codeOf = errorCodeOf;
/** 이 탭의 실행 → 상태 기계 사건 (맞지 않는 사건은 nextJobState가 무시한다) */
function eventsOf(r: RunState): JobEvent[] {
  switch (r.stage) {
    case 'loading': return [{ type: 'start' }];
    case 'frames': return [{ type: 'start' }, { type: 'loaded', frames: r.frames }, { type: 'frame', frame: r.frame, frames: r.frames }];
    case 'encoding': return [{ type: 'start' }, { type: 'loaded', frames: r.frames }, { type: 'frame', frame: r.frames, frames: r.frames }, { type: 'encode', progress: 0 }];
    case 'ready': return [{ type: 'start' }, { type: 'succeed' }];
    case 'failed': return [{ type: 'fail', code: codeOf(r.error), frame: stoppedAt(r.error)?.frame ?? null }];
    case 'cancelled': return [{ type: 'cancel' }];
  }
}
type Action = { reset: JobState } | { events: JobEvent[] };
const reduce = (s: JobState, a: Action) => ('reset' in a ? a.reset : a.events.reduce(nextJobState, s));

/** 작업마다 새 화면 (Try again이 같은 경로의 다른 작업으로 옮겨 가도 상태 기계가 처음부터) */
export default function MediaProjectJobRoute() {
  const { job } = useLoaderData<typeof clientLoader>();
  return <MediaProjectJob key={job.id} />;
}

function MediaProjectJob() {
  const { job, settings: v2, source, saved, space, frozen } = useLoaderData<typeof clientLoader>();
  const p = source.project;
  const t = useT(); const router = useRouter(); const { toast } = useToast(); const confirm = useConfirm();
  const [run, setRun] = useState<RunState | null>(() => runOf(job.id)?.state ?? null);
  const server = () => fromDbJob(job, { frames: job.kind === 'video' ? v2.frames : 1, local: true });
  const [state, dispatch] = useReducer(reduce, undefined, () => (runOf(job.id) ? initialJobState({ frames: job.kind === 'video' ? v2.frames : 1 }) : server()));
  const [orphan, setOrphan] = useState(false);
  const [file, setFile] = useState<{ blob: Blob; url: string } | null>(null);
  const [missing, setMissing] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [pending, setPending] = useState(false); const inflight = useRef(false);
  const shown = useRef<HTMLDivElement>(null); const player = useRef<HTMLVideoElement>(null);
  const still = job.kind === 'image';
  const project = `/studio/media/projects/${p.id}`;

  // 이 탭의 실행을 구독한다 (없으면 새로 고친 탭인지 본다)
  useEffect(() => {
    if (runOf(job.id)) return subscribe(job.id, (r) => { setRun(r); dispatch({ events: eventsOf(r) }); });
    // 첫 그림 때는 있던 실행이 구독 전에 끝나 놓였다 (바로 실패한 스틸 등): 서버 줄은 이미 끝났으니 다시 읽는다 — 그대로 두면 "Rendering"에 멈춘다
    if (run) { setRun(null); router.refresh(); return undefined; }
    if (job.status === 'rendering') void reportOrphan(job.id).then((was) => { if (was) { setOrphan(true); router.refresh(); } });
    return undefined;
  }, [job.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // 실행이 없으면 서버 줄이 곧 상태 (다른 탭 · 새로 고침)
  useEffect(() => { if (!runOf(job.id)) dispatch({ reset: server() }); }, [job.status, job.progress]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (run || job.status !== 'rendering') return; const i = setInterval(() => router.refresh(), 4000); return () => clearInterval(i); }, [run, job.status, router]);
  useEffect(() => { if (state.phase === 'succeeded' || state.phase === 'failed' || state.phase === 'canceled') router.refresh(); }, [state.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  const active = !!run && keepTabOpen(state);
  useEffect(() => { if (!active) return; const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, [active]);
  // 그리는 프레임을 화면에 붙인다
  useEffect(() => { const el = shown.current; if (!el || !run) return; if (run.canvas.parentElement !== el) { el.replaceChildren(run.canvas); run.canvas.className = 'lf-mjob__canvas'; run.canvas.setAttribute('aria-hidden', 'true'); } }, [run, state.phase]);
  // 다 된 파일: 이 탭의 결과 또는 이 기기의 저장소
  const done = state.phase === 'succeeded';
  useEffect(() => {
    if (!done) return;
    let url = ''; let live = true;
    void (async () => {
      const blob = run?.blob ?? (await getResult(job.id))?.blob ?? null;
      if (!live) return;
      if (blob) { url = URL.createObjectURL(blob); setFile({ blob, url }); } else setMissing(true);
    })();
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [done, job.id, run?.blob]);

  const format = (run?.format ?? job.format);
  const fmt = format === 'webm' ? 'WebM' : format.toUpperCase();
  const name = fileName(p.title, job.aspect, format);
  // 이 기기의 파일, 없으면 계정에 보관한 사본 (ML-027)
  const download = () => { if (file) saveFile(file.blob, name); else if (saved) downloadSaved(saved); else return; void mediaDownloaded(job.id); };
  const remote = !file && missing && saved ? previewUrl(saved) : null;
  const saveFrame = async () => {
    const v = player.current; if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d')!.drawImage(v, 0, 0);
    c.toBlob((b) => { if (b) { saveFile(b, name.replace(/\.\w+$/, '.png')); toast({ title: t('Still frame saved'), tone: 'success' }); } }, 'image/png');
  };
  const stop = async () => {
    if (!(await confirm({ title: still ? t('Stop making this image?') : t('Stop making this video?'), description: t('What’s made so far is thrown away. It won’t count toward your limit.'), confirmLabel: t('Stop'), cancelLabel: t('Keep going') }))) return;
    const { cancelRun } = await import('@/lib/media/runner');
    cancelRun(job.id); await cancelMedia(job.id); router.refresh();
  };
  const again = async (quality?: '720p') => {
    if (inflight.current) return;
    inflight.current = true; setPending(true);
    try {
      const r = await retryExport(job.id, quality);
      if ('error' in r) { toast({ title: t(r.error), tone: 'danger' }); return; }
      beginExport({ jobId: r.jobId, token: r.token, revisionId: r.revisionId, kind: job.kind, aspect: job.aspect, format: job.format as MediaFormat, settings: r.settings }, frozen ?? r.snapshot, source.assets, p.title);
      router.push(`${project}/exports/${r.jobId}`);
    } finally { inflight.current = false; setPending(false); }
  };

  const phase = state.phase;
  const failed = phase === 'failed' || phase === 'canceled';
  const elsewhere = !run && (phase === 'loading' || phase === 'rendering' || phase === 'encoding' || phase === 'queued');
  const code = phase === 'failed' && !state.failure?.interrupted ? state.failure?.code ?? codeOf(job.error) : null;
  const at = stoppedAt(run?.error ?? job.error);
  const msg = userMessage(code ?? 'UNKNOWN', { frame: state.failure?.frame ?? at?.frame, frames: at?.frames ?? v2.frames, kind: job.kind });
  const tag = phase === 'succeeded' ? <Tag color="success" dot>{t('Ready')}</Tag> : phase === 'failed' ? (state.failure?.interrupted ? <Tag color="neutral" dot>{t('Stopped')}</Tag> : <Tag color="danger" dot>{t('Failed')}</Tag>)
    : phase === 'canceled' ? <Tag color="neutral" dot>{t('Canceled')}</Tag> : phase === 'encoding' ? <Tag color="info" dot>{t('Encoding')}</Tag> : <Tag color="info" dot>{t('Rendering')}</Tag>;
  const elapsed = run ? (now - run.startedAt) / 1000 : 0;
  const left = run && state.phase === 'rendering' && state.frame > 5 ? (elapsed / state.frame) * (state.frames - state.frame) : null;
  const steps = jobSteps(state, format);
  const lengthLine = still ? null : `${clock(v2.seconds)} · ${t('{n} frames', { n: v2.frames })}`;
  const size = job.width && job.height ? `${job.width} × ${job.height}` : null;
  const ar = Number(job.aspect.split(':')[0]) / Number(job.aspect.split(':')[1]);

  // 얼린 판 (API-08): 어느 판으로 만들었는지 · 프로젝트가 그 뒤에 바뀌었는지 · 지금 프로젝트 열기
  const changed = source.revision > v2.projectRevision;
  const version = frozen && (
    <section className="lf-mpanel lf-mw2c-version" data-testid="export-version">
      <span>{t('Made from version {n} of this project', { n: v2.projectRevision })}</span>
      {changed && <span className="lf-caption">{failed ? t('The project has changed since then. Try again makes this version again.') : t('The project has changed since then.')}</span>}
      <div><LinkButton href={`${project}/edit`} size="sm" icon={<Pencil size={14} />} data-testid="export-open-now">{t('Open the project as it is now')}</LinkButton></div>
    </section>
  );
  const facts = (
    <section className="lf-mpanel lf-hide-mobile" aria-labelledby="mj-this">
      <h2 id="mj-this" className="lf-mpanel__title">{t('This export')}</h2>
      <dl className="lf-mfacts">
        <dt>{t('Project revision')}</dt><dd>{t('{n} (locked for this export)', { n: v2.projectRevision })}</dd>
        <dt>{t('Format')}</dt><dd>{[job.aspect, still ? null : v2.quality, still ? null : t('{n} fps', { n: v2.fps }), fmt].filter(Boolean).join(' · ')}</dd>
        {lengthLine && <><dt>{t('Length')}</dt><dd>{lengthLine}</dd></>}
      </dl>
    </section>
  );

  return (
    <div className="lf-stack lf-mjob lf-mxj" style={{ gap: 16 }}>
      <div className="lf-row lf-row--between">
        <nav className="lf-mcrumbs lf-hide-mobile" aria-label={t('Breadcrumb')}><Link href="/studio/media">{t('Media')}</Link><span aria-hidden>›</span><Link href={project}>{p.title}</Link><span aria-hidden>›</span><span aria-current="page">{t('Export')}</span></nav>
        <span className="lf-row lf-mxj__phonebar"><Link href={project} className="lf-mx__back" aria-label={t('Back to {title}', { title: p.title })}><ArrowLeft size={20} aria-hidden /></Link><b>{t('Exporting')}</b></span>
        <span data-testid="export-status">{tag}</span>
      </div>
      <div className="lf-mjob__grid">
        <div className="lf-mjob__stage" data-dim={failed || undefined}>
          {run && phase === 'rendering' && !still && <span className="lf-mstage__badge lf-mxj__badge">{t('Rendering frame {n} of {total}', { n: state.frame, total: state.frames })}</span>}
          {run && phase === 'encoding' && <span className="lf-mstage__badge lf-mxj__badge">{t('All {n} frames drawn. Putting the video together…', { n: state.frames })}</span>}
          {remote && !still ? <video ref={player} className="lf-mjob__media" src={remote} controls loop playsInline aria-label={t('Preview of {title}', { title: p.title })} data-testid="export-result" />
            : remote ? <img className="lf-mjob__media" src={remote} alt={t('Preview of {title}', { title: p.title })} data-testid="export-result" />
            : file && !still ? <video ref={player} className="lf-mjob__media" src={file.url} controls loop playsInline aria-label={t('Preview of {title}', { title: p.title })} data-testid="export-result" />
            : file ? <img className="lf-mjob__media" src={file.url} alt={t('Preview of {title}', { title: p.title })} data-testid="export-result" />
            : run && run.canvas.width > 0 ? <div ref={shown} className="lf-mjob__live" style={{ aspectRatio: `${run.width} / ${run.height}`, '--ar': run.width / run.height } as CSSProperties} />
            : <div className="lf-mjob__empty" style={{ aspectRatio: job.aspect.replace(':', ' / '), '--ar': ar } as CSSProperties}>{p.cover ? <img src={p.cover} alt="" /> : null}</div>}
        </div>

        <aside className="lf-stack lf-mjob__side" style={{ gap: 12 }}>
          {/* 화면 읽기 프로그램에는 단계가 바뀔 때만 알린다 (프레임마다 바뀌는 숫자는 진행 막대가 들고 있다). 실패는 아래 role="alert"가 알린다 */}
          <p className="lf-visually-hidden" role="status" data-testid="export-announce">{phase === 'failed' && !state.failure?.interrupted ? '' : t(jobHeadline(state, still))}</p>
          {run && keepTabOpen(state) && <>
            <section className="lf-mpanel">
              <h1 className="lf-h2">{t(jobHeadline(state, still))}</h1>
              <b className="lf-mjob__pct" data-testid="export-pct">{state.progress}%</b>
              <Progress value={state.progress} label={t('Progress')} />
              {!still && <p className="lf-caption lf-mxj__mline">{phase === 'encoding' ? t('All {n} frames drawn. Putting the video together…', { n: state.frames })
                : left !== null ? t('Rendering frame {n} of {total} · about {time} left', { n: state.frame, total: state.frames, time: clock(left) }) : t('Rendering frame {n} of {total}', { n: state.frame, total: state.frames })}</p>}
            </section>
            <section className="lf-mpanel lf-hide-mobile" aria-labelledby="mj-steps">
              <h2 id="mj-steps" className="lf-mpanel__title">{t('Progress')}</h2>
              <ol className="lf-msteps lf-mxj__steps">
                {steps.map((s) => (
                  <li key={s.id} className="lf-mstep" data-done={s.status === 'done' || undefined} data-now={s.status === 'active' || undefined}>
                    {s.status === 'done' ? <CheckCircle2 size={16} aria-hidden /> : s.status === 'active' ? <Loader2 size={16} className="lf-spin" aria-hidden /> : <Circle size={16} aria-hidden />}
                    <span className="lf-stack" style={{ gap: 2 }}>
                      <span>{t(s.label, s.params)}</span>
                      {s.id === 'queued' && s.status === 'done' && <span className="lf-caption">{t('Started right away')}</span>}
                      {s.id === 'rendering' && s.detail && <span className="lf-caption">{[t(s.detail, s.params), s.status === 'active' ? t('{time} so far', { time: clock(elapsed) }) : null, s.status === 'active' && left !== null ? t('about {time} left', { time: clock(left) }) : null].filter(Boolean).join(' · ')}</span>}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
            <Alert tone="warning" icon={<AlertTriangle size={16} />} title={t('Keep this tab open')}>
              {still ? t('The image is made on this device. Closing or reloading stops it. Come back to Media to start again.') : t('The video is made on this device. Closing or reloading stops it. Come back to Media to start again.')}
            </Alert>
            <div className="lf-mxj__cancel"><Button variant="secondary" onClick={stop} data-testid="export-cancel">{t('Cancel')}</Button></div>
            <p className="lf-caption lf-hide-mobile">{t('Cancelled and failed exports don’t count toward your monthly limit.')}</p>
          </>}

          {elsewhere && (
            <section className="lf-mpanel">
              <h1 className="lf-h2">{t('Being made in another tab')}</h1>
              <Progress value={job.progress} label={t('Progress')} showValue />
              <p className="lf-caption">{t('This one is rendering in another tab or on another device. If that tab closes, it stops within a minute and doesn’t count.')}</p>
              <div><Button variant="secondary" onClick={async () => { await cancelMedia(job.id); router.refresh(); }}>{t('Cancel it')}</Button></div>
            </section>
          )}

          {phase === 'succeeded' && <>
            <section className="lf-mpanel">
              <h1 className="lf-h2">{t(jobHeadline(state, still))}</h1>
              <p className="lf-muted">{[still ? null : clock(v2.seconds), size, mb(job.bytes ?? file?.blob.size)].filter(Boolean).join(' · ')}. {saved ? t('A copy is saved to your account until {date}. Only you can download it.', { date: t.date(saved.expiresAt, { month: 'short', day: 'numeric' }) }) : t('It’s saved on this device. Nothing was uploaded or shared.')}</p>
              {file || saved ? (
                <div className="lf-row lf-row--wrap">
                  <Button variant="primary" leadingIcon={<Download size={16} />} onClick={download} data-testid="export-download">{t('Download {format}', { format: fmt })}</Button>
                  {!still && file && <Button variant="secondary" leadingIcon={<ImageIcon size={16} />} onClick={saveFrame}>{t('Save a still frame')}</Button>}
                </div>
              ) : missing ? <Alert tone="info" title={t('Not on this device')}>{t('Files stay in the browser that made them. Make it again here to download it.')}</Alert> : null}
            </section>
            {(file || missing) && <SaveToAccount jobId={job.id} blob={file?.blob ?? null} name={name} saved={saved} space={space} />}
            <section className="lf-mpanel" aria-labelledby="mj-next">
              <h2 id="mj-next" className="lf-mpanel__title">{t('What next?')}</h2>
              <div className="lf-stack lf-mxj__next">
                <LinkButton href={`${project}/edit`} size="sm" icon={<Pencil size={14} />}>{still ? t('Edit this image again') : t('Edit this video again')}</LinkButton>
                <LinkButton href={`${project}/export`} size="sm" icon={<Plus size={14} />}>{t('Make another format')}</LinkButton>
                <LinkButton href={`${project}/exports`} size="sm" icon={<Undo2 size={14} />}>{t('See all exports of this project')}</LinkButton>
              </div>
            </section>
            <p className="lf-caption">{t('Kept on this device for {n} days.', { n: MEDIA_CONFIG.keepDays })}</p>
          </>}

          {failed && <>
            {phase === 'failed' && !state.failure?.interrupted ? (
              <section className="lf-mxj__failed" role="alert">
                <h1 className="lf-h2">{t(msg.title, msg.params)}</h1>
                <p>{t(msg.safe, msg.params)}</p>
                {code && <p className="lf-caption">{t('Error code: {code}', { code })}</p>}
              </section>
            ) : (
              <section className="lf-mpanel">
                <h1 className="lf-h2">{t(jobHeadline(state, still))}</h1>
                <p className="lf-muted">{phase === 'canceled' ? t('You stopped this one. Nothing was saved and it didn’t count toward your limit.') : t('The tab was closed or reloaded while it was rendering. Nothing was saved and it didn’t count toward your limit.')}</p>
                {orphan && <p className="lf-caption">{t('This tab was reloaded, so the export stopped.')}</p>}
              </section>
            )}
            {phase === 'failed' && !state.failure?.interrupted && (
              <section className="lf-mpanel lf-mxj__help">
                <Lightbulb size={18} aria-hidden />
                <span className="lf-stack" style={{ gap: 2 }}><b>{t('What usually helps')}</b><span className="lf-caption">{t(msg.help, msg.params)}</span></span>
              </section>
            )}
            <div className="lf-row lf-row--wrap">
              {msg.next === 'lower_quality' && !still && v2.quality === '1080p' && phase === 'failed' && !state.failure?.interrupted
                ? <Button variant="primary" leadingIcon={<RefreshCw size={16} />} loading={pending} disabled={pending} onClick={() => again('720p')} data-testid="export-retry">{t('Try again at 720p')}</Button>
                : <Button variant="primary" leadingIcon={<RefreshCw size={16} />} loading={pending} disabled={pending} onClick={() => again()} data-testid="export-retry">{t('Try again')}</Button>}
              <LinkButton href={`${project}/export`} icon={<Settings2 size={16} />}>{t('Change settings')}</LinkButton>
            </div>
          </>}
          {version}
          {facts}
        </aside>
      </div>
    </div>
  );
}


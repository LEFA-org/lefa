// 내보내기 작업 (D4 MLS06a Rendering · MLS06b Encoding · MLS06c Failed · MLS06d Ready · MLM05, D5 ED09b · ED10). 작업 화면(/exports/:job)과 편집기 위 내보내기 패널이 같이 쓴다.
// 화면 상태는 job-state의 nextJobState가 정한다: 이 탭이 그리는 중이면 실행기(lib/media/runner)의 진행을 사건(start · loaded · frame · encode · succeed · fail · cancel)으로 넘기고,
// 아니면 서버 줄(fromDbJob). 진행률은 실제 프레임 수 그대로 — 인코딩은 끝을 알 수 없어 "Almost done"에 머문다.
// 새로 고친 탭(토큰은 있는데 실행이 없다)은 서버에 "끊김"을 알리고 Try again을 건넨다 (한도에 세지 않는다).
// Try again은 이 작업에 얼린 스냅샷(로더의 frozen — API-08)으로 이 탭에서 다시 그린다: 프로젝트가 그 뒤에 바뀌어도 그때의 판. 얼린 것이 없는 예전 작업은 서버가 그때의 프로젝트를 얼려 돌려준 것으로
// 페이지는 큰 무대 + 옆 칸, 패널은 작은 그림 + 요약 줄 + 아래에 붙은 단추(Cancel export · Make another size · Back to editing)
import { AlertTriangle, CheckCircle2, Circle, Download, Image as ImageIcon, Lightbulb, Loader2, Maximize2, Pause, Pencil, Play, Plus, RefreshCw, Settings2, Undo2, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useMemo, useReducer, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { Alert, Button, IconButton, Progress, Tag, useToast } from '@/ui';
import { cancelMedia, mediaDownloaded } from '@/actions/media';
import { FeedbackButton } from '@/components/feedback/Feedback';
import { retryExport } from '@/actions/media-export';
import { useConfirm } from '@/components/Confirm';
import { SaveToAccount, downloadSaved, previewUrl, useSaveOutput } from '@/components/media/SavedOutput';
import { PostStart } from './PostStart';
import { LinkButton } from '@/components/LinkButton';
import type { Loaded } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { beginExport } from '@/lib/media/export-run';
import { reportOrphan, runOf, subscribe, type RunState } from '@/lib/media/runner';
import { fileName, getResult, saveFile } from '@/lib/media/store';
import { MEDIA_CONFIG, type MediaFormat } from '@api/lib/media-config';
import {
  errorCodeOf, fromDbJob, initialJobState, jobHeadline, jobSteps, keepTabOpen, nextJobState, stoppedAt, userMessage,
  type JobEvent, type JobPhase, type JobState,
} from '@api/lib/media-export';
import type { load } from '@api/loaders/studio-media-project-job';
import { exportPanelHref } from './ExportPanel';
import { ApplyToWork } from './ApplyToWork';
import { CarouselResult, type CarouselFiles } from './CarouselResult';
import { CaptionCard } from './CaptionCard';
import { asZip, slidesFromZip } from '@/lib/media/carousel';
import { carouselSlides } from '@api/lib/media-scene/photo-p3';
import { sceneName } from '@/lib/media/scene-name';
import '@/styles/media-export.css';
import '@/styles/media-w2c.css';
import '@/styles/media-d5-exportpanel.css';

export type JobData = Loaded<typeof load>;
type Props = {
  data: JobData;
  variant: 'page' | 'panel';
  /** 서버 줄을 다시 읽는다 (페이지: 로더 다시 읽기, 패널: 작업 데이터 다시 받기) */
  refresh: () => void;
  /** Try again이 새 작업을 만들었다 */
  onJob: (jobId: string) => void;
  /** 패널: 다른 설정으로 (고르기로 돌아간다). 없으면 편집기 위 내보내기 패널로 가는 링크 */
  onSettings?: () => void;
  /** 패널: 편집으로 돌아가기 (닫기) */
  onClose?: () => void;
  /** 패널 제목 ("Export" · "Exporting")을 고르게 지금 단계를 알린다 */
  onPhase?: (phase: JobPhase) => void;
  /** 페이지: 위 줄 (빵 부스러기 · 상태 꼬리표) */
  header?: (status: ReactNode) => ReactNode;
};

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

/** Photo carousel의 진행 목록 (D18 C2): 확인 → 슬라이드 그리기({n} of {total}) → .zip 묶기. 모양은 jobSteps와 같다 */
function carouselSteps(s: JobState): { id: string; label: string; status: 'done' | 'active' | 'todo' | 'failed' | 'canceled'; detail?: string; params: Record<string, string | number> }[] {
  const stopped = s.phase === 'failed' || s.phase === 'canceled'; const at = s.phase === 'succeeded' ? 3 : s.phase === 'encoding' ? 2 : s.phase === 'rendering' ? 1 : stopped ? (s.frame > 0 ? 1 : 0) : 0;
  const status = (k: number): 'done' | 'active' | 'todo' | 'failed' | 'canceled' => (k < at ? 'done' : k > at ? 'todo' : s.phase === 'failed' ? 'failed' : s.phase === 'canceled' ? 'canceled' : 'active');
  const labels = ['Checked the files and the browser', 'Drawing slides on this computer', 'Packing the .zip file'];
  return labels.map((label, k) => ({ id: `c${k}`, label, status: status(k), params: (k === 1 ? { n: s.frame, total: s.frames } : {}) as Record<string, string | number>, ...(k === 1 && s.frames && status(k) !== 'todo' ? { detail: 'Slide {n} of {total}' } : {}) }));
}

/** 작업 하나 (부르는 쪽이 key={job.id}로 — Try again이 다른 작업으로 옮겨 가면 상태 기계가 처음부터) */
export function ExportJob({ data, variant, refresh, onJob, onSettings, onClose, onPhase, header }: Props) {
  const { job, settings: v2, source, saved, space, frozen, apply } = data;
  const p = source.project;
  const t = useT(); const { toast } = useToast(); const confirm = useConfirm();
  const panel = variant === 'panel';
  const H1 = panel ? 'h3' : 'h1'; const H2 = panel ? 'h4' : 'h2';
  const [run, setRun] = useState<RunState | null>(() => runOf(job.id)?.state ?? null);
  const carousel = !!v2.carousel; // Photo carousel (실물 창작자 P3): 장면마다 한 장 + zip — 이 기기 안에서만
  const nFrames = job.kind === 'video' || carousel ? v2.frames : 1;
  const server = () => fromDbJob(job, { frames: nFrames, local: true });
  const [state, dispatch] = useReducer(reduce, undefined, () => (runOf(job.id) ? initialJobState({ frames: nFrames }) : server()));
  const [orphan, setOrphan] = useState(false);
  const [file, setFile] = useState<{ blob: Blob; url: string } | null>(null);
  const [cfiles, setCfiles] = useState<CarouselFiles | null>(null);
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
    if (run) { setRun(null); refresh(); return undefined; }
    if (job.status === 'rendering') void reportOrphan(job.id).then((was) => { if (was) { setOrphan(true); refresh(); } });
    return undefined;
  }, [job.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // 실행이 없으면 서버 줄이 곧 상태 (다른 탭 · 새로 고침)
  useEffect(() => { if (!runOf(job.id)) dispatch({ reset: server() }); }, [job.status, job.progress]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (run || job.status !== 'rendering') return; const i = setInterval(refresh, 4000); return () => clearInterval(i); }, [run, job.status, refresh]);
  useEffect(() => { if (state.phase === 'succeeded' || state.phase === 'failed' || state.phase === 'canceled') refresh(); }, [state.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onPhase?.(state.phase); }, [state.phase, onPhase]);
  const active = !!run && keepTabOpen(state);
  useEffect(() => { if (!active) return; const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, [active]);
  // 그리는 프레임을 화면에 붙인다
  useEffect(() => { const el = shown.current; if (!el || !run) return; if (run.canvas.parentElement !== el) { el.replaceChildren(run.canvas); run.canvas.className = 'lf-mjob__canvas'; run.canvas.setAttribute('aria-hidden', 'true'); } }, [run, state.phase]);
  // 다 된 파일: 이 탭의 결과 또는 이 기기의 저장소
  const done = state.phase === 'succeeded';
  useEffect(() => {
    if (!done) return;
    let url = ''; let live = true;
    const urls: string[] = [];
    void (async () => {
      if (carousel) {
        // 낱장 · zip은 이 탭의 결과 또는 이 기기의 저장소에서 (zip을 못 만들었으면 저장소의 blob은 첫 낱장이라 zip이 아니다)
        const stored = run?.slides ? null : await getResult(job.id);
        const zip = run ? run.blob : asZip(stored?.blob);
        const slides = run?.slides ?? stored?.slides ?? (zip ? await slidesFromZip(zip, job.format).catch(() => null) : null); if (!live) return;
        if (!slides?.length) { setMissing(true); return; }
        setCfiles({ slides: slides.map((b) => { const u = URL.createObjectURL(b); urls.push(u); return { blob: b, url: u }; }), zip, zipFailed: run ? run.zipFailed : !zip });
        return;
      }
      const blob = run?.blob ?? (await getResult(job.id))?.blob ?? null;
      if (!live) return;
      if (blob) { url = URL.createObjectURL(blob); setFile({ blob, url }); } else setMissing(true);
    })();
    return () => { live = false; if (url) URL.revokeObjectURL(url); for (const u of urls) URL.revokeObjectURL(u); };
  }, [done, job.id, run?.blob, run?.slides]);

  const format = (run?.format ?? job.format);
  const fmt = format === 'webm' ? 'WebM' : format.toUpperCase();
  const name = fileName(p.title, job.aspect, format);
  // 작품에 이어진 작업의 정지 이미지 결과 (Studio IA v2 S7): 페이지에서 "작품에 쓰기" 칸이 보관 단추를 갖는다 (보관 칸과 같은 진행 · 오류를 본다)
  const saver = useSaveOutput(job.id, file?.blob ?? null, name, refresh);
  const applyHere = !!apply && still && !carousel;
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
    cancelRun(job.id); await cancelMedia(job.id); refresh();
  };
  const again = async (quality?: '720p') => {
    if (inflight.current) return;
    inflight.current = true; setPending(true);
    try {
      const r = await retryExport(job.id, quality);
      if ('error' in r) { toast({ title: t(r.error), tone: 'danger' }); return; }
      beginExport({ jobId: r.jobId, token: r.token, revisionId: r.revisionId, kind: job.kind, aspect: job.aspect, format: job.format as MediaFormat, settings: r.settings }, r.snapshot, r.assets ?? source.assets, p.title); // 새 작업에 얼린 판 (못 쓰게 된 파일은 새 파일로 바뀌어 있다)
      onJob(r.jobId);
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
  const left = run && state.phase === 'rendering' && state.frame > (carousel ? 1 : 5) ? (elapsed / state.frame) * (state.frames - state.frame) : null;
  const steps = carousel ? carouselSteps(state) : jobSteps(state, format);
  const lengthLine = still ? null : `${clock(v2.seconds)} · ${t('{n} frames', { n: v2.frames })}`;
  const size = job.width && job.height ? `${job.width} × ${job.height}` : null;
  const ar = Number(job.aspect.split(':')[0]) / Number(job.aspect.split(':')[1]);
  const rendering = run && keepTabOpen(state);
  const meta = carousel ? [t('{n} slides', { n: v2.carousel!.slides }), size, fmt, mb(job.bytes ?? cfiles?.slides.reduce((n, x) => n + x.blob.size, 0))].filter(Boolean).join(' · ')
    : [still ? null : clock(v2.seconds), size, mb(job.bytes ?? file?.blob.size)].filter(Boolean).join(' · ');
  /** 큰 제목: 캐러셀은 "Making your slides" · "Your slides are ready" (그 밖의 단계는 같다) */
  const headline = carousel && (phase === 'rendering' || phase === 'succeeded') ? t(phase === 'succeeded' ? 'Your slides are ready' : 'Making your slides') : t(jobHeadline(state, still));
  const slideNames = useMemo(() => carouselSlides(frozen ?? source.snapshot, v2.carousel?.slides ?? 0).slides.map((x) => sceneName(t, { name: x.name })), [frozen, source.snapshot, v2.carousel?.slides, t]);
  const kept = carousel ? t('Slides stay on this computer. Nothing is uploaded.') : saved ? t('A copy is saved to your account until {date}. Only you can download it.', { date: t.date(saved.expiresAt, { month: 'short', day: 'numeric' }) }) : t('It’s saved on this device. Nothing was uploaded or shared.');
  const label = t('Preview of {title}', { title: p.title });
  const settingsLink = (text: string, icon: ReactNode) => (onSettings
    ? <Button variant="secondary" size="lg" leadingIcon={icon} onClick={onSettings}>{text}</Button>
    : <LinkButton href={exportPanelHref(p.id)} icon={icon}>{text}</LinkButton>);

  // 무대: 다 된 결과(재생기 · 그림) · 그리는 중인 캔버스 · 표지
  const media = carousel && cfiles ? <img className="lf-mjob__media" src={cfiles.slides[0]!.url} alt={label} data-testid="export-result" />
    : remote && !still ? <ResultPlayer src={remote} label={label} player={player} compact={panel} />
    : remote ? <img className="lf-mjob__media" src={remote} alt={label} data-testid="export-result" />
    : file && !still ? <ResultPlayer src={file.url} label={label} player={player} compact={panel} />
    : file ? <img className="lf-mjob__media" src={file.url} alt={label} data-testid="export-result" />
    : run && run.canvas.width > 0 ? <div ref={shown} className="lf-mjob__live" style={{ aspectRatio: `${run.width} / ${run.height}`, '--ar': run.width / run.height } as CSSProperties} />
    : <div className="lf-mjob__empty" style={{ aspectRatio: job.aspect.replace(':', ' / '), '--ar': ar } as CSSProperties}>{p.cover ? <img src={p.cover} alt="" /> : null}</div>;
  // 화면 읽기 프로그램에는 단계가 바뀔 때만 알린다 (프레임마다 바뀌는 숫자는 진행 막대가 들고 있다). 실패는 아래 role="alert"가 알린다
  const announce = <p className="lf-visually-hidden" role="status" data-testid="export-announce">{phase === 'failed' && !state.failure?.interrupted ? '' : t(jobHeadline(state, still))}</p>;
  const mline = carousel ? <p className="lf-caption lf-mxj__mline" data-testid="carousel-progress">{left !== null ? `${t('Slide {n} of {total}', { n: state.frame, total: state.frames })} · ${t('About {n} seconds left', { n: Math.max(1, Math.round(left)) })}` : t('Slide {n} of {total}', { n: state.frame, total: state.frames })}</p>
    : !still && <p className="lf-caption lf-mxj__mline">{phase === 'encoding' ? t('All {n} frames drawn. Putting the video together…', { n: state.frames })
    : left !== null ? t('Rendering frame {n} of {total} · about {time} left', { n: state.frame, total: state.frames, time: clock(left) }) : t('Rendering frame {n} of {total}', { n: state.frame, total: state.frames })}</p>;
  const fontNote = run && run.fontsFailed.length > 0 && (
    <p className="lf-caption" role="status" data-testid="export-font-notice">{t('Some fonts didn’t load in time, so the text uses a fallback font: {fonts}.', { fonts: run.fontsFailed.join(', ') })}</p>
  );
  const stepList = (
    <ol className="lf-msteps lf-mxj__steps" aria-label={panel ? t('Progress') : undefined} aria-labelledby={panel ? undefined : 'mj-steps'}>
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
  );
  const keepOpen = (
    <Alert tone="warning" icon={<AlertTriangle size={16} />} title={t('Keep this tab open')}>
      {carousel ? t('The slides are made on this device. Closing or reloading stops it. Come back to Media to start again.') : still ? t('The image is made on this device. Closing or reloading stops it. Come back to Media to start again.') : t('The video is made on this device. Closing or reloading stops it. Come back to Media to start again.')}
    </Alert>
  );
  const elsewhereBox = elsewhere && (
    <section className="lf-mpanel">
      <H1 className="lf-h2">{t('Being made in another tab')}</H1>
      <Progress value={job.progress} label={t('Progress')} showValue />
      <p className="lf-caption">{t('This one is rendering in another tab or on another device. If that tab closes, it stops within a minute and doesn’t count.')}</p>
      <div><Button variant="secondary" onClick={async () => { await cancelMedia(job.id); refresh(); }}>{t('Cancel it')}</Button></div>
    </section>
  );
  const downloadRow = carousel ? (cfiles ? <CarouselResult jobId={job.id} files={cfiles} title={p.title} aspect={job.aspect} format={job.format} names={slideNames} panel={panel} /> : missing ? <Alert tone="info" title={t('Not on this device')}>{t('Files stay in the browser that made them. Make it again here to download it.')}</Alert> : null)
    : file || saved ? (
    <div className="lf-row lf-row--wrap lf-xpj__download">
      <Button variant="primary" size={panel ? 'lg' : 'md'} fullWidth={panel} leadingIcon={<Download size={16} />} onClick={download} data-testid="export-download">{t('Download {format}', { format: fmt })}</Button>
      {!still && file && <Button variant="secondary" leadingIcon={<ImageIcon size={16} />} onClick={saveFrame}>{t('Save a still frame')}</Button>}
      <FeedbackButton variant="button" type="quality" />
    </div>
  ) : missing ? <Alert tone="info" title={t('Not on this device')}>{t('Files stay in the browser that made them. Make it again here to download it.')}</Alert> : null;
  // 복사용 캡션 (영상만): 작품명(작품이 없으면 프로젝트 이름) · 주소는 공개한 작품일 때만 (이 작업에 얼린 스냅샷 — 없는 예전 작업은 지금 스냅샷)
  const snap = frozen ?? source.snapshot;
  const captionBox = !still && !carousel && (file || saved) && <CaptionCard key={job.id} title={snap.work.title?.trim() || p.title} link={snap.work.link ?? null} panel={panel} />;
  const storage = !carousel && (file || missing) && <SaveToAccount jobId={job.id} blob={file?.blob ?? null} name={name} saved={saved} space={space} onChanged={refresh} saver={applyHere && !panel ? saver : undefined} />;
  const applyBox = applyHere && (file || missing || saved) && (panel
    ? <LinkButton href={`${project}/exports/${job.id}`} size="lg" full icon={<ImageIcon size={16} />} data-testid="apply-open-page">{t('Use it in {work}', { work: apply!.work.title })}</LinkButton>
    : <ApplyToWork apply={apply!} saved={saved} saver={saver} blob={file?.blob ?? null} resultUrl={file?.url ?? (saved ? previewUrl(saved) : null)} mediaProjectId={p.id}
        intent={p.entry?.intent ?? null} origin={p.entry?.origin ?? null} sample={p.source === 'sample' || !!p.model?.sample} madeFrom={p.hasModel ? p.model?.version ?? null : null} refresh={refresh} />);
  // 영상 결과는 아직 갤러리에 넣지 않는다 (스펙 §4.3 — 이미지 결과만) — 작품에 이어진 작업이면 그렇다고 알린다
  const videoNote = !panel && !still && !carousel && p.work && <p className="lf-caption" data-testid="apply-video-note">{t('Videos can’t go in the gallery yet. Download it to post it yourself.')}</p>;
  // 글쓰기로 이어가기 (패널의 완료 화면): 이 기기의 파일이나 계정 사본이 있을 때만. 캐러셀은 이 기기 안에서만이라 쓰지 않는다
  const postBox = panel && !carousel && (file || saved) && <PostStart still={still} saved={saved} saver={saver} blob={file?.blob ?? null} sample={p.source === 'sample' || !!p.model?.sample} panel />;
  const failedBox = failed && <>
    {phase === 'failed' && !state.failure?.interrupted ? (
      <section className="lf-mxj__failed" role="alert">
        <H1 className="lf-h2">{t(msg.title, msg.params)}</H1>
        <p>{t(msg.safe, msg.params)}</p>
        {code && <p className="lf-caption">{t('Error code: {code}', { code })}</p>}
      </section>
    ) : (
      <section className="lf-mpanel">
        <H1 className="lf-h2">{headline}</H1>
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
        ? <Button variant="primary" size={panel ? 'lg' : 'md'} leadingIcon={<RefreshCw size={16} />} loading={pending} disabled={pending} onClick={() => again('720p')} data-testid="export-retry">{t('Try again at 720p')}</Button>
        : <Button variant="primary" size={panel ? 'lg' : 'md'} leadingIcon={<RefreshCw size={16} />} loading={pending} disabled={pending} onClick={() => again()} data-testid="export-retry">{t('Try again')}</Button>}
      {settingsLink(t('Change settings'), <Settings2 size={16} />)}
      <FeedbackButton variant="button" type="bug" />
    </div>
  </>;

  // 얼린 판 (API-08): 어느 판으로 만들었는지 · 프로젝트가 그 뒤에 바뀌었는지 · 지금 프로젝트 열기
  const changed = source.revision > v2.projectRevision;
  const version = frozen && (
    <section className="lf-mpanel lf-mw2c-version" data-testid="export-version">
      <span>{t('Made from version {n} of this project', { n: v2.projectRevision })}</span>
      {changed && <span className="lf-caption">{failed ? t('The project has changed since then. Try again makes this version again, using the new file where you replaced one that failed.') : t('The project has changed since then.')}</span>}
      {/* 패널은 이미 편집기 위다 — 닫으면 지금 프로젝트 */}
      {!panel && <div><LinkButton href={`${project}/edit`} size="sm" icon={<Pencil size={14} />} data-testid="export-open-now">{t('Open the project as it is now')}</LinkButton></div>}
    </section>
  );

  if (panel) {
    return <>
      <div className="lf-mx__body lf-xpj">
        {announce}
        <div className="lf-xpj__head">
          <div className="lf-xpj__thumb" data-dim={failed || undefined}>{media}</div>
          <div className="lf-stack lf-xpj__sum">
            <span data-testid="export-status">{tag}</span>
            {rendering ? <>
              <H1 className="lf-xpj__title">{headline}</H1>
              <b className="lf-xpj__pct" data-testid="export-pct">{state.progress}%</b>
              <Progress value={state.progress} label={t('Progress')} />
              {mline}
              {fontNote}
            </> : phase === 'succeeded' ? <>
              <H1 className="lf-xpj__title">{headline}</H1>
              <p className="lf-xpj__meta">{[meta, fmt].filter(Boolean).join(' · ')}</p>
              <p className="lf-caption">{kept}</p>
            </> : <p className="lf-xpj__meta">{[job.aspect, still ? null : v2.quality, still ? null : t('{n} fps', { n: v2.fps }), fmt].filter(Boolean).join(' · ')}</p>}
          </div>
        </div>
        {rendering && <>{stepList}{keepOpen}<p className="lf-caption">{t('Cancelled and failed exports don’t count toward your monthly limit.')}</p></>}
        {elsewhereBox}
        {phase === 'succeeded' && <>{fontNote}{downloadRow}{postBox}{captionBox}{storage}{applyBox}<p className="lf-caption">{t('Kept on this device for {n} days.', { n: MEDIA_CONFIG.keepDays })}</p></>}
        {failedBox}
        {version}
      </div>
      {rendering ? (
        <div className="lf-mx__foot">
          <Button variant="secondary" size="lg" fullWidth onClick={stop} data-testid="export-cancel">{t('Cancel export')}</Button>
        </div>
      ) : phase === 'succeeded' ? (
        <div className="lf-mx__foot lf-xpj__foot">
          {settingsLink(t('Make another size'), <Plus size={16} />)}
          <Button variant="ghost" size="lg" onClick={onClose}>{t('Back to editing')}</Button>
        </div>
      ) : null}
    </>;
  }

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

  return <>
    {header?.(<span data-testid="export-status">{tag}</span>)}
    <div className="lf-mjob__grid">
      <div className="lf-mjob__stage" data-dim={failed || undefined}>
        {run && phase === 'rendering' && !still && <span className="lf-mstage__badge lf-mxj__badge">{t('Rendering frame {n} of {total}', { n: state.frame, total: state.frames })}</span>}
        {run && phase === 'encoding' && <span className="lf-mstage__badge lf-mxj__badge">{t('All {n} frames drawn. Putting the video together…', { n: state.frames })}</span>}
        {media}
      </div>

      <aside className="lf-stack lf-mjob__side" style={{ gap: 12 }}>
        {announce}
        {rendering && <>
          <section className="lf-mpanel">
            <H1 className="lf-h2">{headline}</H1>
            <b className="lf-mjob__pct" data-testid="export-pct">{state.progress}%</b>
            <Progress value={state.progress} label={t('Progress')} />
            {mline}
            {fontNote}
          </section>
          <section className="lf-mpanel lf-hide-mobile">
            <H2 id="mj-steps" className="lf-mpanel__title">{t('Progress')}</H2>
            {stepList}
          </section>
          {keepOpen}
          <div className="lf-mxj__cancel"><Button variant="secondary" onClick={stop} data-testid="export-cancel">{t('Cancel')}</Button></div>
          <p className="lf-caption lf-hide-mobile">{t('Cancelled and failed exports don’t count toward your monthly limit.')}</p>
        </>}

        {elsewhereBox}

        {phase === 'succeeded' && <>
          <section className="lf-mpanel">
            <H1 className="lf-h2">{headline}</H1>
            <p className="lf-muted">{meta}. {kept}</p>
            {fontNote}
            {downloadRow}
            {videoNote}
          </section>
          {captionBox}
          {applyBox}
          {storage}
          <section className="lf-mpanel" aria-labelledby="mj-next">
            <H2 id="mj-next" className="lf-mpanel__title">{t('What next?')}</H2>
            <div className="lf-stack lf-mxj__next">
              <LinkButton href={`${project}/edit`} size="sm" icon={<Pencil size={14} />}>{still ? t('Edit this image again') : t('Edit this video again')}</LinkButton>
              <LinkButton href={exportPanelHref(p.id)} size="sm" icon={<Plus size={14} />}>{t('Make another format')}</LinkButton>
              <LinkButton href={`${project}/exports`} size="sm" icon={<Undo2 size={14} />}>{t('See all exports of this project')}</LinkButton>
            </div>
          </section>
          <p className="lf-caption">{t('Kept on this device for {n} days.', { n: MEDIA_CONFIG.keepDays })}</p>
        </>}

        {failedBox}
        {version}
        {facts}
      </aside>
    </div>
  </>;
}

/** 다 된 영상 재생기: 브라우저 기본 조작 대신 Ultima 단추 (조작마다 초점 링이 보인다 — 기본 조작은 링이 보이지 않았다).
 *  페이지: 재생 · 재생 위치 · 소리 · 전체 화면, 패널(compact): 그림 위 재생 · 전체 화면 */
function ResultPlayer({ src, label, player, compact }: { src: string; label: string; player: RefObject<HTMLVideoElement | null>; compact: boolean }) {
  const t = useT();
  const [playing, setPlaying] = useState(false); const [muted, setMuted] = useState(false);
  const [time, setTime] = useState(0); const [dur, setDur] = useState(0);
  const toggle = () => { const v = player.current; if (!v) return; if (v.paused) void v.play().catch(() => undefined); else v.pause(); };
  const full = () => { void player.current?.requestFullscreen?.().catch(() => undefined); };
  return (
    <div className="lf-xpv" data-compact={compact || undefined}>
      <video ref={player} className="lf-mjob__media" src={src} loop playsInline muted={muted} aria-label={label} data-testid="export-result"
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDur(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)} onClick={toggle} />
      <div className="lf-xpv__bar">
        <IconButton variant="secondary" size="md" className="lf-xpv__play" aria-label={playing ? t('Pause') : t('Play')} icon={playing ? <Pause size={16} /> : <Play size={16} />} onClick={toggle} data-testid="export-play" />
        {!compact && <>
          <input type="range" className="lf-xpv__seek" min={0} max={dur || 0} step="any" value={Math.min(time, dur || 0)} aria-label={t('Playhead')} aria-valuetext={`${clock(time)} / ${clock(dur)}`}
            onChange={(e) => { const v = player.current; if (v) v.currentTime = Number(e.currentTarget.value); setTime(Number(e.currentTarget.value)); }} />
          <IconButton variant="ghost" size="md" aria-label={t('Mute')} selected={muted} icon={muted ? <VolumeX size={16} /> : <Volume2 size={16} />} onClick={() => setMuted((m) => !m)} />
        </>}
        <IconButton variant="ghost" size="md" className="lf-xpv__full" aria-label={t('Full screen')} icon={<Maximize2 size={16} />} onClick={full} />
      </div>
    </div>
  );
}

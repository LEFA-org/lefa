// Media Lab v2 · 내보내기 (D4 MLX01 Export · MLX02 Needs attention · MLM04 휴대폰 시트, /studio/media/projects/:id/export). 주인만, MEDIA_LAB_V2가 꺼져 있으면 404.
// 고르기(영상 · 스틸, 비율, 화질 · fps) → 어림(estimateExport) → "Before you export"(runExportChecks — 문제마다 고치러 가는 링크) → 이 브라우저가 만들 수 있는지(detectCapability).
// Start export: 서버가 자리를 잡고(startExport — 한도 · 한 번에 하나) 이 탭이 프로젝트 스냅샷을 그린다(lib/media/export-run → runner → scene-render) → 작업 화면
import { AlertTriangle, ArrowLeft, Box, CheckCircle2, CircleX, Gauge, Loader2, Monitor, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { redirect, useLoaderData, type ClientLoaderFunctionArgs } from 'react-router';
import { Button, Checkbox, SegmentedControl, useToast } from '@/ui';
import { startExport } from '@/actions/media-export';
import { saveMediaProjectSnapshot } from '@/actions/media-project-save';
import { QualityCard, type FrameCheckState } from '@/components/media/QualityCard';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { QueueOffer, QueuePanel } from '@/components/media/Queue';
import { apiClientLoader } from '@/lib/api';
import { exportPanelHref } from '@/components/media/export/ExportPanel';
import { useT, type T } from '@/lib/i18n';
import { detectCapability } from '@/lib/media/capability';
import { beginExport } from '@/lib/media/export-run';
import { checkFrames } from '@/lib/media/frame-check';
import { textFormatter } from '@/lib/media/text-format';
import { enqueue } from '@/lib/media/queue';
import { useRoot } from '@/lib/root';
import { studioTitle } from '@/lib/meta';
import { useRouter } from '@/lib/navigation';
import { MEDIA_ASPECTS, type MediaAspect } from '@api/lib/media-config';
import { applyQualityFix, fixAllQuality, runQualityCheck, type FrameSample, type QualityItem } from '@api/lib/media-scene/quality';
import type { ProjectSnapshot } from '@api/lib/media-scene';
import { DEFAULT_EXPORT, EXPORT_FPS, QUALITY_CARD_CHECKS, checkInput, localRenderNote, maxQualityNote, runExportChecks, type CheckItem, type CopyParams, type ExportAssetKind, type ExportCapability, type ExportFps, type ExportQuality } from '@api/lib/media-export';
import type { ActiveJob } from '@api/lib/media-jobs';
import type { load } from '@api/loaders/studio-media-project-export';
import '@/styles/media-export.css';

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

type Kind = 'video' | 'image';

export default function MediaProjectExport() {
  const d = useLoaderData<typeof clientLoader>();
  const p = d.project;
  const t = useT(); const router = useRouter(); const { toast } = useToast(); const { viewer } = useRoot();
  const [kind, setKind] = useState<Kind>(d.kind);
  const [video, setVideo] = useState<'mp4' | 'webm'>('mp4');
  const [still, setStill] = useState<'png' | 'jpg'>('png');
  const [aspect, setAspect] = useState<MediaAspect>(d.aspect ?? p.aspect);
  const [quality, setQuality] = useState<ExportQuality>(DEFAULT_EXPORT.quality);
  const [fps, setFps] = useState<ExportFps>((EXPORT_FPS as readonly number[]).includes(d.snapshot.fps) ? d.snapshot.fps as ExportFps : DEFAULT_EXPORT.fps);
  const [rights, setRights] = useState(false);
  // undefined = 아직 조사 중, null = 조사하지 못함 (경고만)
  const [cap, setCap] = useState<ExportCapability | null | undefined>(undefined);
  const [busy, setBusy] = useState<ActiveJob | null>(null);
  const [starting, setStarting] = useState(false); const inflight = useRef(false);
  // 품질 점검 고침은 이 화면에서 저장한다 (내보내기는 저장된 스냅샷을 쓴다): 지금 스냅샷 · revision, 바로 앞 상태(되돌리기 한 단계)
  const [snap, setSnap] = useState<ProjectSnapshot>(d.snapshot); const [rev, setRev] = useState(d.revision);
  const [undoTo, setUndoTo] = useState<ProjectSnapshot | null>(null); const [fixing, setFixing] = useState(false);
  const [frames, setFrames] = useState<FrameCheckState>({ state: 'running' }); const [samples, setSamples] = useState<FrameSample[] | null>(null);

  useEffect(() => {
    let live = true; setCap(undefined);
    detectCapability(aspect).then((c) => { if (live) setCap(c); }, () => { if (live) setCap(null); });
    return () => { live = false; };
  }, [aspect]);

  const format = kind === 'video' ? video : still;
  const usage = kind === 'video' ? d.usage.video : d.usage.image;
  const newer = !!p.work && !!p.model?.revisionId && !!p.work.currentRevisionId && p.work.currentRevisionId !== p.model.revisionId;
  const result = useMemo(() => runExportChecks(checkInput(snap, {
    aspect, requested: { format, quality, fps }, assets: d.assets, model: p.model ? { version: p.model.version, newer } : null,
    rightsConfirmed: rights, capability: cap ?? null, usage, modelBounds: d.modelBounds,
  })), [snap, d.assets, aspect, format, quality, fps, rights, cap, usage, p.model, newer, d.modelBounds]);
  // 표본 프레임 (계획 3.4): 시작 전에 저해상도 몇 장을 이 탭에서 그린다 — 화면을 막지 않고, 떠나거나 바뀌면 멈춘다. 서버에 보내지 않는다
  useEffect(() => {
    const ac = new AbortController(); setFrames({ state: 'running' }); setSamples(null);
    const tm = setTimeout(() => {
      checkFrames(snap, d.assets, aspect, ac.signal).then((r) => {
        if (ac.signal.aborted) return;
        if (r === 'unavailable') setFrames({ state: 'unavailable' });
        else { setSamples(r); setFrames({ state: 'done', count: r.length }); }
      }, () => { if (!ac.signal.aborted) setFrames({ state: 'failed' }); });
    }, 300);
    return () => { clearTimeout(tm); ac.abort(); };
  }, [snap, d.assets, aspect]);
  const fmt = useMemo(() => textFormatter(t), [t]);
  const qInput = { snapshot: snap, aspect, bounds: d.modelBounds, rightsConfirmed: rights, samples, format: fmt };
  const report = useMemo(() => (snap === d.snapshot && aspect === (d.aspect ?? d.snapshot.aspect) && !rights && !samples ? d.quality : runQualityCheck(qInput)),
    [snap, aspect, rights, samples, fmt, d.modelBounds]); // eslint-disable-line react-hooks/exhaustive-deps
  /** 고친 스냅샷을 저장한다 (이 화면의 되돌리기 한 단계). 다른 곳에서 바뀌었으면 덮어쓰지 않는다 */
  const save = async (next: ProjectSnapshot, prev: ProjectSnapshot | null, done: string) => {
    if (next === snap) { toast({ title: t('Couldn’t fix this automatically. Change it in the editor.'), tone: 'info' }); return; }
    setFixing(true);
    try {
      const r = await saveMediaProjectSnapshot(p.id, next, rev);
      if (!r.ok) { toast({ title: r.code === 'conflict' ? t('This project changed somewhere else. Reload the page to see the latest.') : t('Couldn’t save the fix. Try again.'), tone: 'danger' }); return; }
      setSnap(next); setRev(r.revision); setUndoTo(prev);
      toast({ title: t(done), tone: 'success' });
    } finally { setFixing(false); }
  };
  const fixOne = (it: QualityItem) => {
    const r = applyQualityFix(snap, it.fix!, { aspect, bounds: d.modelBounds, format: fmt });
    void save(r.ok ? r.snapshot : snap, snap, 'Fixed. You can undo it here.');
  };
  const fixAll = () => void save(fixAllQuality(qInput).snapshot, snap, 'Fixed what could be fixed. You can undo it here.');
  const phone = cap?.mobile ?? false;
  const note = result.estimate ? localRenderNote(result.estimate, phone) : null;
  const limit = cap ? maxQualityNote(cap) : null;
  /** 이름 없는 파일은 API가 영어 'A file'로 채운다 — 화면 언어로 */
  const tp = (v?: CopyParams) => (v?.name === 'A file' ? { ...v, name: t('A file') } : v);
  const project = `/studio/media/projects/${p.id}`;

  /** 문제 줄의 동작: 화면 안에서 바꾸기(화질 · 형식 · 음악 확인) 또는 고치러 가는 곳 */
  const act = (it: CheckItem) => {
    const a = it.action; if (!a) return null;
    const label = t(a.label, tp(it.params));
    if (a.kind === 'set_quality') return <button type="button" className="lf-mx__fix" onClick={() => setQuality(a.value as ExportQuality)}>{label}</button>;
    if (a.kind === 'set_format') {
      return <button type="button" className="lf-mx__fix" onClick={() => { if (a.value === 'png' || a.value === 'jpg') { setKind('image'); setStill(a.value); } else { setKind('video'); setVideo(a.value as 'mp4' | 'webm'); } }}>{label}</button>;
    }
    if (a.kind === 'reload') return <button type="button" className="lf-mx__fix" onClick={() => location.reload()}>{label}</button>;
    if (a.kind === 'confirm_rights') return null; // 아래 체크 상자
    // 파일 바꾸기 · 모델 버전 → 개요(파일 목록), 글자 · 길이 → 편집기
    const href = a.kind === 'replace_asset' || a.kind === 'switch_model' ? `${project}/check` : `${project}/edit`;
    return <Link href={href} className="lf-mx__fix">{label}</Link>;
  };

  /** 다른 것을 만드는 중이면(busy) 대기열에 — 차례가 되면 그때의 스냅샷으로 이 탭에서 시작한다 (lib/media/queue) */
  const queue = () => {
    setBusy(null);
    if (!viewer) return;
    const ok = enqueue(viewer.id, {
      projectId: p.work?.id ?? '', mediaProjectId: p.id, kind, aspect, format, title: p.title, labels: { title: p.title, byline: '' },
      settings: { background: 'studio_light', text: { title: true, byline: true, position: 'bottom_left' }, camera: null, speed: 'medium', clockwise: true, smaller: quality === '720p' },
      v2: { quality, fps, frame: d.frame },
    });
    toast(ok ? { title: t('Added to the queue'), tone: 'success' } : { title: t('The queue is full'), tone: 'danger' });
  };
  const start = async () => {
    if (inflight.current || !result.canStart || (kind === 'video' && cap === undefined)) return;
    inflight.current = true; setStarting(true); setBusy(null);
    try {
      const r = await startExport({ mediaProjectId: p.id, kind, format, aspect, quality, fps, frame: d.frame });
      if ('error' in r) {
        if (r.code === 'busy' && r.active) setBusy(r.active);
        else toast({ title: t(r.error), tone: 'danger' });
        return;
      }
      beginExport({ jobId: r.jobId, token: r.token, revisionId: r.revisionId, kind, aspect, format, settings: r.settings }, r.snapshot, d.assets, p.title); // 이 작업에 얼린 스냅샷
      router.push(`${project}/exports/${r.jobId}`);
    } finally { inflight.current = false; setStarting(false); }
  };

  return (
    <div className="lf-stack lf-mv2 lf-mx">
      <nav className="lf-mcrumbs lf-hide-mobile" aria-label={t('Breadcrumb')}><Link href="/studio/media">{t('Media')}</Link><span aria-hidden>›</span><Link href={project}>{p.title}</Link><span aria-hidden>›</span><span aria-current="page">{t('Export')}</span></nav>
      <div className="lf-mx__phonebar">
        <Link href={project} className="lf-mx__back" aria-label={t('Back to {title}', { title: p.title })}><ArrowLeft size={20} aria-hidden /></Link>
        <b className="lf-clamp1">{p.title}</b>
      </div>
      <div className="lf-mx__preview" aria-hidden>
        <span className="lf-mx__frame" style={{ aspectRatio: aspect.replace(':', ' / ') }}>{p.cover ? <img src={p.cover} alt="" /> : <Box size={28} />}</span>
      </div>

      <section className="lf-mx__sheet" aria-labelledby="mx-title">
        <div className="lf-row lf-row--between">
          <h1 id="mx-title" className="lf-mx__title">{t('Export')}</h1>
          <Link href={project} className="lf-mx__close lf-hide-mobile" aria-label={t('Close')}><X size={20} aria-hidden /></Link>
        </div>
        <SegmentedControl<Kind> aria-label={t('What to make')} value={kind} onValueChange={setKind}
          options={[{ value: 'video', label: video === 'webm' ? t('WebM video') : t('MP4 video') }, { value: 'image', label: t('Still image') }]} />

        <div className="lf-stack lf-mx__group">
          <h2 className="lf-mx__label" id="mx-format">{t('Aspect ratio')}</h2>
          <div role="radiogroup" aria-labelledby="mx-format" className="lf-mx__chips">
            {MEDIA_ASPECTS.map((a) => (
              <button key={a} type="button" role="radio" aria-checked={aspect === a} className="lf-mx__chip" data-on={aspect === a || undefined} onClick={() => setAspect(a)}>{a}</button>
            ))}
          </div>
        </div>

        {kind === 'video' ? (
          <div className="lf-stack lf-mx__group">
            <h2 className="lf-mx__label">{t('Quality')}</h2>
            <div className="lf-row lf-row--wrap lf-mx__quality">
              <SegmentedControl<ExportQuality> aria-label={t('Quality')} value={quality} onValueChange={setQuality} options={[{ value: '720p', label: '720p' }, { value: '1080p', label: '1080p' }]} />
              <SegmentedControl<string> aria-label={t('Frames per second')} value={String(fps)} onValueChange={(v) => setFps(Number(v) as ExportFps)} options={EXPORT_FPS.map((f) => ({ value: String(f), label: t('{n} fps', { n: f }) }))} />
              {result.estimate && <span className="lf-mx__size" data-testid="export-estimate">{t('About {n} MB', { n: result.estimate.sizeMB })}</span>}
            </div>
            {limit && <p className="lf-caption" data-testid="export-max-quality">{t(limit)}</p>}
          </div>
        ) : (
          <div className="lf-stack lf-mx__group">
            <h2 className="lf-mx__label">{t('File type')}</h2>
            <SegmentedControl<'png' | 'jpg'> aria-label={t('File type')} value={still} onValueChange={setStill} options={[{ value: 'png', label: 'PNG' }, { value: 'jpg', label: 'JPG' }]} />
          </div>
        )}

        <section className="lf-mx__checks" aria-labelledby="mx-checks" data-testid="export-checks">
          <h2 id="mx-checks" className="lf-mx__label">{t('Before you export')}</h2>
          <ul>
            {result.items.filter((it) => !QUALITY_CARD_CHECKS.includes(it.check)).map((it) => it.check === 'music_rights' ? (
              <li key={it.id} data-state={it.state}>
                <Checkbox checked={rights} onChange={(e) => setRights(e.currentTarget.checked)} label={t('I own this music or have permission to use it.')} />
                {it.state === 'error' && <span className="lf-caption lf-mx__detail">{t(it.detail ?? '', tp(it.params))}</span>}
              </li>
            ) : it.check === 'browser' && cap === undefined ? (
              <li key={it.id} data-state="ok"><Loader2 size={18} className="lf-spin" aria-hidden /><span className="lf-stack"><span>{t('Checking this browser…')}</span></span></li>
            ) : (
              <li key={it.id} data-state={it.state}>
                {stateIcon(t, it.state)}
                <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><span>{t(it.title, tp(it.params))}</span>{it.detail && <span className="lf-caption lf-mx__detail">{it.check === 'files' && it.counts ? fileSummary(t, it.counts) : t(it.detail, tp(it.params))}</span>}</span>
                {act(it)}
              </li>
            ))}
          </ul>
        </section>

        <QualityCard report={report} frames={frames} onFix={fixOne} onFixAll={fixAll} busy={fixing}
          manual={() => <Link href={`${project}/edit`} className="lf-mx__fix">{t('Edit')}</Link>}
          footer={undoTo && <div className="lf-mqc__undo" role="status"><span>{t('The fix is saved.')}</span>
            <Button size="sm" variant="ghost" disabled={fixing} onClick={() => void save(undoTo, null, 'Undone.')} data-testid="quality-undo">{t('Undo')}</Button></div>} />

        {kind === 'video' && note && (
          <div className="lf-mx__device" role="note">
            <Monitor size={18} aria-hidden />
            <span className="lf-stack" style={{ gap: 2 }}><b>{t(note.title)}</b><span>{t(note.detail, note.params)}</span></span>
          </div>
        )}
        {kind === 'image' && <p className="lf-caption">{d.frame !== null ? t('The image is made on this device from the frame you picked in the editor. Nothing is uploaded.') : t('The image is made on this device from the last frame of the project. Nothing is uploaded.')}</p>}

        <p className="lf-mx__usage lf-caption"><Gauge size={16} aria-hidden />{kind === 'video'
          ? (usage.limit === null ? t('Videos this month: {used}', { used: usage.used }) : t('Videos this month: {used} of {limit}', { used: usage.used, limit: usage.limit }))
          : (usage.limit === null ? t('Images this month: {used}', { used: usage.used }) : t('Images this month: {used} of {limit}', { used: usage.used, limit: usage.limit }))}</p>

        {busy && <QueueOffer active={busy} onAdd={queue} onClose={() => setBusy(null)} />}

        <QueuePanel />
        <div className="lf-mx__foot">
          {result.blocker && <span className="lf-mx__blocker" role="status">{t(result.blocker.text, tp(result.blocker.params))}</span>}
          <span className="lf-hide-mobile"><LinkButton href={project} variant="ghost">{t('Cancel')}</LinkButton></span>
          <Button variant="primary" leadingIcon={<Upload size={16} />} disabled={!result.canStart || starting || (kind === 'video' && cap === undefined)} loading={starting} onClick={start} data-testid="export-start">{t('Start export')}</Button>
        </div>
      </section>
    </div>
  );
}

/** "1 model · 3 photos · 1 music file" — 화면 언어의 단위로 (unit:*) */
const NOUNS: [ExportAssetKind, string][] = [['model', 'model'], ['image', 'photo'], ['video', 'video clip'], ['audio', 'music file'], ['pdf', 'PDF']];
const fileSummary = (t: T, c: Partial<Record<ExportAssetKind, number>>) => NOUNS.filter(([k]) => c[k]).map(([k, w]) => t.plural(c[k]!, w)).join(' · ');

function stateIcon(t: T, s: CheckItem['state']) {
  return s === 'ok' ? <CheckCircle2 size={18} className="lf-mx__ok" aria-label={t('OK')} />
    : s === 'warn' ? <AlertTriangle size={18} className="lf-mx__warn" aria-label={t('Warning')} />
    : <CircleX size={18} className="lf-mx__err" aria-label={t('Needs fixing')} />;
}

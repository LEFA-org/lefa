// 내보내기 고르기 (D4 MLX01 · MLX02 · MLM04, D5 ED09 · EDM05): 영상 · 스틸, 비율, 화질 · fps → 어림(estimateExport) → "Before you export"(runExportChecks) →
// 품질 점검 카드 → 이 브라우저가 만들 수 있는지(detectCapability) → Start export. 예전 내보내기 화면(/export)과 편집기 위 내보내기 패널(ExportPanel)이 같이 쓴다.
// Start export: 서버가 자리를 잡고(startExport — 한도 · 한 번에 하나) 이 탭이 그 작업에 얼린 스냅샷을 그린다(lib/media/export-run → runner → scene-render) → onStarted(작업)
// 몸(lf-mx__body)과 발(lf-mx__foot)을 나란히 돌려준다: 페이지는 한 상자에, 패널은 몸만 스크롤하고 발(Start)은 아래에 붙인다
import { AlertTriangle, CheckCircle2, CircleX, Film, GalleryHorizontal, Gauge, Image as ImageIcon, Loader2, Monitor, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Checkbox, SegmentedControl, useToast } from '@/ui';
import { startExport } from '@/actions/media-export';
import { saveMediaProjectSnapshot } from '@/actions/media-project-save';
import { QualityCard, type FrameCheckState } from '@/components/media/QualityCard';
import Link from '@/components/Link';
import { LinkButton } from '@/components/LinkButton';
import { QueueOffer, QueuePanel } from '@/components/media/Queue';
import type { Loaded } from '@/lib/api';
import { useT, type T } from '@/lib/i18n';
import { detectCapability } from '@/lib/media/capability';
import { beginExport } from '@/lib/media/export-run';
import { checkFrames } from '@/lib/media/frame-check';
import { textFormatter } from '@/lib/media/text-format';
import { enqueue } from '@/lib/media/queue';
import { useRoot } from '@/lib/root';
import { MEDIA_ASPECTS, type MediaAspect } from '@api/lib/media-config';
import { P3_CONFIG } from '@api/lib/media-physical-p3-config';
import { carouselEstimateMB, carouselSize, carouselSlides, exportMarks, isCarouselAspect, isPhotoTemplate, techniqueOf } from '@api/lib/media-scene';
import { OUTRO_CONFIG } from '@api/lib/media-outro-config';
import { isLoopTemplate, outroDefaultOn } from '@api/lib/media-scene/templates';
import { loopSeamIn } from '@api/lib/media-scene/loop';
import { outroFit, outroFrames, outroLogoOf, outroOptsOf, withOutro } from '@api/lib/media-scene/outro';
import { OutroGroup } from './OutroGroup';
import { reflowSnapshot } from '@api/lib/media-scene/reflow';
import { stagedOrder } from '@api/lib/media-recommend';
import { buildStepsOf } from '@api/lib/media-scene/template-state';
import { photoDimsOf } from '@api/lib/media-scene/photo-edit';
import { applyQualityFix, fixAllQuality, runQualityCheck, type FrameSample, type QualityItem } from '@api/lib/media-scene/quality';
import type { ProjectSnapshot } from '@api/lib/media-scene';
import { DEFAULT_EXPORT, EXPORT_FPS, QUALITY_CARD_CHECKS, checkInput, localRenderNote, maxQualityNote, runExportChecks, type CheckItem, type ExportAssetKind, type ExportCapability, type ExportFps, type ExportQuality } from '@api/lib/media-export';
import type { ActiveJob } from '@api/lib/media-jobs';
import type { load } from '@api/loaders/studio-media-project-export';
import '@/styles/media-export.css';
import '@/styles/media-image.css';

export type ExportData = Loaded<typeof load>;
/** 품질 점검 고침을 저장했다 — 편집기가 새 기준으로 삼는다 (편집기 셸이 듣는다: 안 고친 편집기면 이 스냅샷 · revision으로 다시 시작) */
export const PROJECT_SAVED_EVENT = 'lefa:media-project-saved';
export type ProjectSavedDetail = { projectId: string; revision: number; snapshot: ProjectSnapshot };

type Kind = 'video' | 'image' | 'carousel';
type Props = {
  d: ExportData;
  /** 페이지(/export)는 취소 링크 · 편집기로 가는 링크, 패널은 편집기 위라 닫기(onEdit)만 */
  variant: 'page' | 'panel';
  /** 작업을 만들고 이 탭이 그리기 시작했다 */
  onStarted: (jobId: string) => void;
  /** 패널: "편집기에서 고치기"는 패널을 닫는다 (이미 편집기 위다) */
  onEdit?: () => void;
};

export function ExportConfigure({ d, variant, onStarted, onEdit }: Props) {
  const p = d.project;
  const t = useT(); const { toast } = useToast(); const { viewer } = useRoot();
  const [kind, setKind] = useState<Kind>(d.kind);
  /** 페이지는 h1(Export) 아래 h2, 패널은 h2(Export) 아래 h3 */
  const H = variant === 'page' ? 'h2' : 'h3';
  const [video, setVideo] = useState<'mp4' | 'webm'>('mp4');
  const [still, setStill] = useState<'png' | 'jpg'>('png');
  const [aspect, setAspect] = useState<MediaAspect>(() => { const a = d.aspect ?? p.aspect; return d.kind === 'carousel' && !isCarouselAspect(a) ? P3_CONFIG.carousel.defaultAspect : a; });
  const [quality, setQuality] = useState<ExportQuality>(DEFAULT_EXPORT.quality);
  const [fps, setFps] = useState<ExportFps>((EXPORT_FPS as readonly number[]).includes(d.snapshot.fps) ? d.snapshot.fps as ExportFps : DEFAULT_EXPORT.fps);
  const [rights, setRights] = useState(false);
  // 브랜드 엔딩 크레딧: 켬이 기본 — 루프 템플릿만 끔(템플릿 메타 outroDefault: 붙이면 끝이 처음으로 이어지지 않는다). 누구나 켜고 끌 수 있다 · 마지막 선택은 기억하지 않는다, 내 로고는 브랜드 프리셋의 로고가 있을 때만
  const [outroOn, setOutroOn] = useState<boolean>(() => outroDefaultOn(d.snapshot.templateSlug)); const [outroLogo, setOutroLogo] = useState(false);
  // undefined = 아직 조사 중, null = 조사하지 못함 (경고만)
  const [cap, setCap] = useState<ExportCapability | null | undefined>(undefined);
  const [busy, setBusy] = useState<ActiveJob | null>(null);
  const [starting, setStarting] = useState(false); const inflight = useRef(false);
  // 품질 점검 고침은 여기서 저장한다 (내보내기는 저장된 스냅샷을 쓴다): 지금 스냅샷 · revision, 바로 앞 상태(되돌리기 한 단계)
  const [snap, setSnap] = useState<ProjectSnapshot>(d.snapshot); const [rev, setRev] = useState(d.revision);
  const [undoTo, setUndoTo] = useState<ProjectSnapshot | null>(null); const [fixing, setFixing] = useState(false);
  const [frames, setFrames] = useState<FrameCheckState>({ state: 'running' }); const [samples, setSamples] = useState<FrameSample[] | null>(null);

  useEffect(() => {
    let live = true; setCap(undefined);
    detectCapability(aspect).then((c) => { if (live) setCap(c); }, () => { if (live) setCap(null); });
    return () => { live = false; };
  }, [aspect]);

  const format = kind === 'video' ? video : still;
  const carousel = kind === 'carousel';
  const usage = kind === 'video' ? d.usage.video : d.usage.image; // 캐러셀도 이미지 1개 (P3)
  const plan = useMemo(() => carouselSlides(reflowSnapshot(snap, aspect)), [snap, aspect]);
  const slideSize = isCarouselAspect(aspect) ? carouselSize(aspect) : null;
  const aspects = carousel ? MEDIA_ASPECTS.filter(isCarouselAspect) : MEDIA_ASPECTS;
  const newer = !!p.work && !!p.model?.revisionId && !!p.work.currentRevisionId && p.work.currentRevisionId !== p.model.revisionId;
  // 엔딩: 영상만. 길이가 한도를 넘거나 장면이 가득이면 못 붙인다 (옵션을 끄고 이유 한 줄 — 끄면 옛 엔딩 카드로 내보낸다)
  const fit = useMemo(() => outroFit(snap), [snap]);
  const logoId = useMemo(() => outroLogoOf(snap, d.assets), [snap, d.assets]);
  const lefaOn = kind === 'video' && outroOn && fit.ok; const logoOn = lefaOn && outroLogo && !!logoId;
  // 루프(Infinite Loop): 이음새가 이어지는지 — 엔딩 카드를 붙이면 끝이 카드라서 이어지지 않는다 (checks loop_seam)
  const loop = useMemo(() => (kind === 'video' && isLoopTemplate(snap.templateSlug) ? { hitch: lefaOn || !(loopSeamIn(snap, { bounds: d.modelBounds })?.ok ?? true), ending: lefaOn } : undefined), [kind, snap, lefaOn, d.modelBounds]);
  const result = useMemo(() => runExportChecks(checkInput(snap, {
    aspect, requested: { format, quality, fps }, assets: d.assets, model: p.model ? { version: p.model.version, newer } : null,
    rightsConfirmed: rights, capability: cap ?? null, usage, extraFrames: lefaOn ? outroFrames(snap.fps) : 0, ...(loop ? { loop } : {}),
  })), [snap, d.assets, aspect, format, quality, fps, rights, cap, usage, p.model, newer, lefaOn, loop]);
  // 작가명 · 워터마크 상태 (PRD R07): 서버가 얼릴 것과 같은 함수(withOutro)로 만든 것을 읽는다
  const marks = useMemo(() => {
    const ended = lefaOn ? withOutro(snap, outroOptsOf(d, { lefa: true, logoAssetId: logoOn ? logoId : null })) : snap;
    return exportMarks('error' in ended ? snap : ended, kind === 'image' ? d.frame ?? snap.durationFrames - 1 : null);
  }, [snap, d, lefaOn, logoOn, logoId, kind]);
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
  const photos = useMemo(() => photoDimsOf(d.assets), [d.assets]);
  const qInput = { snapshot: snap, aspect, bounds: d.modelBounds, rightsConfirmed: rights, samples, format: fmt, photos };
  const report = useMemo(() => (snap === d.snapshot && aspect === (d.aspect ?? d.snapshot.aspect) && !rights && !samples ? d.quality : runQualityCheck(qInput)),
    [snap, aspect, rights, samples, fmt, d.modelBounds]); // eslint-disable-line react-hooks/exhaustive-deps
  /** 고친 스냅샷을 저장한다 (여기의 되돌리기 한 단계). 다른 곳에서 바뀌었으면 덮어쓰지 않는다 */
  const save = async (next: ProjectSnapshot, prev: ProjectSnapshot | null, done: string) => {
    if (next === snap) { toast({ title: t('Couldn’t fix this automatically. Change it in the editor.'), tone: 'info' }); return; }
    setFixing(true);
    try {
      const r = await saveMediaProjectSnapshot(p.id, next, rev);
      if (!r.ok) { toast({ title: r.code === 'conflict' ? t('This project changed somewhere else. Reload the page to see the latest.') : t('Couldn’t save the fix. Try again.'), tone: 'danger' }); return; }
      setSnap(next); setRev(r.revision); setUndoTo(prev);
      window.dispatchEvent(new CustomEvent<ProjectSavedDetail>(PROJECT_SAVED_EVENT, { detail: { projectId: p.id, revision: r.revision, snapshot: next } }));
      toast({ title: t(done), tone: 'success' });
    } finally { setFixing(false); }
  };
  const fixOne = (it: QualityItem) => {
    const r = applyQualityFix(snap, it.fix!, { aspect, bounds: d.modelBounds, format: fmt, photos });
    void save(r.ok ? r.snapshot : snap, snap, 'Fixed. You can undo it here.');
  };
  const fixAll = () => void save(fixAllQuality(qInput).snapshot, snap, 'Fixed what could be fixed. You can undo it here.');
  const phone = cap?.mobile ?? false;
  const note = result.estimate ? localRenderNote(result.estimate, phone) : null;
  const limit = cap ? maxQualityNote(cap) : null;
  const project = `/studio/media/projects/${p.id}`;
  /** 편집기에서 고치기: 페이지는 편집기로 가는 링크, 패널은 닫기 (이미 편집기 위) */
  const toEditor = (label: string) => (onEdit
    ? <button type="button" className="lf-mx__fix" onClick={onEdit}>{label}</button>
    : <Link href={`${project}/edit`} className="lf-mx__fix">{label}</Link>);

  /** 문제 줄의 동작: 여기서 바꾸기(화질 · 형식 · 음악 확인) 또는 고치러 가는 곳 */
  const act = (it: CheckItem) => {
    const a = it.action; if (!a) return null;
    const label = t(a.label, it.params);
    if (a.kind === 'set_quality') return <button type="button" className="lf-mx__fix" onClick={() => setQuality(a.value as ExportQuality)}>{label}</button>;
    if (a.kind === 'set_format') {
      return <button type="button" className="lf-mx__fix" onClick={() => { if (a.value === 'png' || a.value === 'jpg') { setKind('image'); setStill(a.value); } else { setKind('video'); setVideo(a.value as 'mp4' | 'webm'); } }}>{label}</button>;
    }
    if (a.kind === 'reload') return <button type="button" className="lf-mx__fix" onClick={() => location.reload()}>{label}</button>;
    if (a.kind === 'confirm_rights') return null; // 아래 체크 상자
    // 파일 바꾸기 · 모델 버전 → 개요(파일 목록), 글자 · 길이 → 편집기
    if (a.kind === 'replace_asset' || a.kind === 'switch_model') return <Link href={`${project}/check`} className="lf-mx__fix">{label}</Link>;
    return toEditor(label);
  };

  /** 다른 것을 만드는 중이면(busy) 대기열에 — 지금 이 판(스냅샷 · 모델 버전)을 함께 걸어 두고, 차례가 되면 이 탭에서 시작한다 (lib/media/queue) */
  const queue = () => {
    setBusy(null);
    if (!viewer) return;
    const added = enqueue(viewer.id, {
      projectId: p.work?.id ?? '', mediaProjectId: p.id, kind: carousel ? 'image' : kind, aspect, format, title: p.title, labels: { title: p.title, byline: '' },
      settings: { background: 'studio_light', text: { title: true, byline: true, position: 'bottom_left' }, camera: null, speed: 'medium', clockwise: true, smaller: quality === '720p' },
      v2: { quality, fps, frame: carousel ? null : d.frame, ...(carousel ? { carousel: true } : {}), ...(kind === 'video' ? { outro: { lefa: lefaOn, logo: logoOn } } : {}),
        requested: { snapshot: snap, projectRevision: rev, modelRevisionId: p.model?.revisionId ?? null } },
    });
    toast(added === 'added' ? { title: t('Added to the queue'), tone: 'success' } : { title: t('The queue is full'), tone: 'danger' });
  };
  const start = async () => {
    if (inflight.current || !result.canStart || (kind === 'video' && cap === undefined) || (carousel && !slideSize)) return;
    inflight.current = true; setStarting(true); setBusy(null);
    try {
      const sent = carousel ? 'image' : kind;
      const r = await startExport({ mediaProjectId: p.id, kind: sent, format, aspect, quality, fps, frame: carousel ? null : d.frame, ...(carousel ? { carousel: true } : {}), ...(kind === 'video' ? { outro: { lefa: lefaOn, logo: logoOn } } : {}) });
      if ('error' in r) {
        if (r.code === 'busy' && r.same && r.active) onStarted(r.active.id); // 같은 요청을 또 보냈다 — 만들고 있는 그것을 연다
        else if (r.code === 'busy' && r.active) setBusy(r.active);
        else toast({ title: t(r.error), tone: 'danger' });
        return;
      }
      beginExport({ jobId: r.jobId, token: r.token, revisionId: r.revisionId, kind: sent, aspect, format, settings: r.settings }, r.snapshot, d.assets, p.title); // 이 작업에 얼린 스냅샷
      onStarted(r.jobId);
    } finally { inflight.current = false; setStarting(false); }
  };

  return <>
    <div className="lf-mx__body">
      {p.kind === 'image'
        ? <p className="lf-mx__kind" data-testid="export-image-only"><ImageIcon size={16} aria-hidden /> <b>{t('Still image')}</b></p>
        : <SegmentedControl<Kind> aria-label={t('What to make')} value={kind} onValueChange={(k) => { setKind(k); if (k === 'carousel' && !isCarouselAspect(aspect)) setAspect(P3_CONFIG.carousel.defaultAspect); }} fullWidth={variant === 'panel'}
        options={[{ value: 'video', label: video === 'webm' ? t('WebM video') : t('MP4 video'), icon: <Film size={16} aria-hidden /> }, { value: 'image', label: t('Still image'), icon: <ImageIcon size={16} aria-hidden /> },
          ...(isPhotoTemplate(snap.templateSlug) ? [{ value: 'carousel' as const, label: t('Carousel'), icon: <GalleryHorizontal size={16} aria-hidden /> }] : [])]} />}

      <div className="lf-stack lf-mx__group">
        <H className="lf-mx__label" id="mx-format">{t('Aspect ratio')}</H>
        <div role="radiogroup" aria-labelledby="mx-format" className="lf-mx__chips">
          {aspects.map((a) => (
            <button key={a} type="button" role="radio" aria-checked={aspect === a} className="lf-mx__chip" data-on={aspect === a || undefined} onClick={() => setAspect(a)}>{a}</button>
          ))}
        </div>
      </div>

      {kind === 'video' ? (
        <div className="lf-stack lf-mx__group">
          <H className="lf-mx__label">{t('Quality')}</H>
          <div className="lf-row lf-row--wrap lf-mx__quality">
            <SegmentedControl<ExportQuality> aria-label={t('Quality')} value={quality} onValueChange={setQuality} options={[{ value: '720p', label: '720p' }, { value: '1080p', label: '1080p' }]} />
            <SegmentedControl<string> aria-label={t('Frames per second')} value={String(fps)} onValueChange={(v) => setFps(Number(v) as ExportFps)} options={EXPORT_FPS.map((f) => ({ value: String(f), label: t('{n} fps', { n: f }) }))} />
            {result.estimate && <span className="lf-mx__size" data-testid="export-estimate">{t('About {n} MB', { n: result.estimate.sizeMB })}</span>}
          </div>
          {limit && <p className="lf-caption" data-testid="export-max-quality">{t(limit)}</p>}
        </div>
      ) : (
        <>
          <div className="lf-stack lf-mx__group">
            <H className="lf-mx__label">{t('File type')}</H>
            <SegmentedControl<'png' | 'jpg'> aria-label={t('File type')} value={still} onValueChange={setStill} options={[{ value: 'png', label: 'PNG' }, { value: 'jpg', label: 'JPG' }]} />
          </div>
          {carousel && slideSize && (
            <div className="lf-stack lf-mx__group" data-testid="carousel-plan">
              <H className="lf-mx__label">{t('Slides')}</H>
              <ol className="lf-p3-xgrid" aria-label={t('Slides')}>{plan.slides.map((sl, i) => <li key={sl.sceneId} data-testid="carousel-cell" title={sl.name}>{i + 1}</li>)}</ol>
              <p className="lf-caption" data-testid="carousel-count">{t('{n} slides · one for each scene', { n: plan.slides.length })}</p>
              <p className="lf-caption" data-testid="carousel-size">{t('Each slide is {w} × {h}. About {n} MB in all.', { w: String(slideSize.width), h: String(slideSize.height), n: carouselEstimateMB(slideSize, plan.slides.length, still) })}</p>
              {plan.left.length > 0 && <p className="lf-caption lf-p3-warn" role="status" data-testid="carousel-left">{(() => { const a = P3_CONFIG.carousel.maxSlides + 1; const b = P3_CONFIG.carousel.maxSlides + plan.left.length; const max = P3_CONFIG.carousel.maxSlides;
                return plan.left.length === 1 ? t('A carousel holds up to {max} slides. Scene {a} is left out.', { max, a }) : plan.left.length === 2 ? t('A carousel holds up to {max} slides. Scenes {a} and {b} are left out.', { max, a, b }) : t('A carousel holds up to {max} slides. Scenes {a} to {b} are left out.', { max, a, b }); })()}</p>}
              {techniqueOf(snap)?.steps.length === 1 && <p className="lf-caption" data-testid="carousel-one">{t('One step makes a {s} s video or {n} slides. Add steps for a longer one.', { s: Math.round(snap.durationFrames / snap.fps), n: plan.slides.length })}</p>}
              <p className="lf-caption" data-testid="carousel-device">{t('Made on this computer. Nothing is uploaded.')} {t('A carousel counts as 1 image.')}</p>
            </div>
          )}
        </>
      )}

      {kind === 'video' && <OutroGroup H={H} snap={snap} src={d} assets={d.assets} aspect={aspect} loop={isLoopTemplate(snap.templateSlug)} lefa={lefaOn} logo={logoOn} logoId={logoId} fit={fit} onLefa={setOutroOn} onLogo={setOutroLogo} />}

      <section className="lf-mx__checks" aria-labelledby="mx-checks" data-testid="export-checks">
        <H id="mx-checks" className="lf-mx__label">{t('Before you export')}</H>
        <ul>
          {kind === 'video' && stagedOrder(snap, buildStepsOf(p.model)) && (
            <li data-state="warn" data-testid="export-staged-order">{stateIcon(t, 'warn')}
              <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><span>{t('Staged order')}</span><span className="lf-caption lf-mx__detail">{t('This file has no build steps, so the order in this video is staged for looks. It isn’t how the model was built.')}</span></span></li>
          )}
          <li data-state="ok" data-testid="export-marks">{stateIcon(t, 'ok')}
            <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><span>{t('Name and watermark')}</span>
              <span className="lf-caption lf-mx__detail" data-testid="export-marks-name">{marks.name === 'ending' ? t('Your name is in the ending: {text}', { text: marks.nameText ?? '' }) : marks.name === 'text' ? t('Your name is in the text on screen.') : t('Your name isn’t shown.')}</span>
              <span className="lf-caption lf-mx__detail" data-testid="export-marks-watermark">{[marks.lefa ? t('The “Made with LEFA” watermark is included.') : null, marks.logo ? t('Your logo is included.') : null].filter(Boolean).join(' ') || t('No watermark is added.')}</span>
            </span></li>
          {result.items.filter((it) => !QUALITY_CARD_CHECKS.includes(it.check)).map((it) => it.check === 'music_rights' ? (
            <li key={it.id} data-state={it.state}>
              <Checkbox checked={rights} onChange={(e) => setRights(e.currentTarget.checked)} label={t('I own this music or have permission to use it.')} />
              {it.state === 'error' && <span className="lf-caption lf-mx__detail">{t(it.detail ?? '', it.params)}</span>}
            </li>
          ) : it.check === 'browser' && cap === undefined ? (
            <li key={it.id} data-state="ok"><Loader2 size={18} className="lf-spin" aria-hidden /><span className="lf-stack"><span>{t('Checking this browser…')}</span></span></li>
          ) : (
            <li key={it.id} data-state={it.state}>
              {stateIcon(t, it.state)}
              <span className="lf-stack" style={{ gap: 2, minWidth: 0 }}><span>{t(it.title, it.params)}</span>{it.detail && <span className="lf-caption lf-mx__detail">{it.check === 'files' && it.counts ? fileSummary(t, it.counts) : t(it.detail, it.params)}</span>}</span>
              {act(it)}
            </li>
          ))}
        </ul>
      </section>

      <QualityCard report={report} frames={frames} onFix={fixOne} onFixAll={fixAll} busy={fixing} headingLevel={H}
        manual={() => toEditor(t('Edit'))}
        footer={undoTo && <div className="lf-mqc__undo" role="status"><span>{t('The fix is saved.')}</span>
          <Button size="md" variant="ghost" disabled={fixing} onClick={() => void save(undoTo, null, 'Undone.')} data-testid="quality-undo">{t('Undo')}</Button></div>} />

      {kind === 'video' && note && (
        <div className="lf-mx__device" role="note">
          <Monitor size={18} aria-hidden />
          <span className="lf-stack" style={{ gap: 2 }}><b>{t(note.title)}</b><span>{t(note.detail, note.params)}</span></span>
        </div>
      )}
      {kind === 'image' && !carousel && <p className="lf-caption">{p.kind === 'image' ? t('The image is made on this device from your project. Nothing is uploaded.') : d.frame !== null ? t('The image is made on this device from the frame you picked in the editor. Nothing is uploaded.') : t('The image is made on this device from the last frame of the project. Nothing is uploaded.')}</p>}

      {variant === 'page' && usageLine(t, kind, usage)}

      {busy && <QueueOffer active={busy} onAdd={queue} onClose={() => setBusy(null)} />}

      <QueuePanel />
    </div>
    <div className="lf-mx__foot">
      {variant === 'panel' && usageLine(t, kind, usage)}
      {result.blocker && <span className="lf-mx__blocker" role="status">{t(result.blocker.text, result.blocker.params)}</span>}
      {variant === 'page' && <span className="lf-hide-mobile"><LinkButton href={project} variant="ghost">{t('Cancel')}</LinkButton></span>}
      <Button variant="primary" size="lg" fullWidth={variant === 'panel'} leadingIcon={<Upload size={16} />} disabled={!result.canStart || starting || (kind === 'video' && cap === undefined) || (carousel && !slideSize)} loading={starting} onClick={start} data-testid="export-start">{t('Start export')}</Button>
    </div>
  </>;
}

/** "Videos this month: 3 of 20" */
function usageLine(t: T, kind: Kind, usage: { used: number; limit: number | null }) {
  return <p className="lf-mx__usage lf-caption" data-testid="export-usage"><Gauge size={16} aria-hidden />{kind === 'video'
    ? (usage.limit === null ? t('Videos this month: {used}', { used: usage.used }) : t('Videos this month: {used} of {limit}', { used: usage.used, limit: usage.limit }))
    : (usage.limit === null ? t('Images this month: {used}', { used: usage.used }) : t('Images this month: {used} of {limit}', { used: usage.used, limit: usage.limit }))}</p>;
}

/** "1 model · 3 photos · 1 music file" — 화면 언어의 단위로 (unit:*) */
const NOUNS: [ExportAssetKind, string][] = [['model', 'model'], ['image', 'photo'], ['video', 'video clip'], ['audio', 'music file'], ['pdf', 'PDF']];
const fileSummary = (t: T, c: Partial<Record<ExportAssetKind, number>>) => NOUNS.filter(([k]) => c[k]).map(([k, w]) => t.plural(c[k]!, w)).join(' · ');

function stateIcon(t: T, s: CheckItem['state']) {
  return s === 'ok' ? <CheckCircle2 size={18} className="lf-mx__ok" aria-label={t('OK')} />
    : s === 'warn' ? <AlertTriangle size={18} className="lf-mx__warn" aria-label={t('Warning')} />
    : <CircleX size={18} className="lf-mx__err" aria-label={t('Needs fixing')} />;
}

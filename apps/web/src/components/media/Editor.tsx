// Media Lab 편집 화면 (MED13 Image · MED14 Turntable video · MED02 샘플 · MEDM02 · MEDM05): 가운데 미리보기, 오른쪽 설정, 아래 만들기 막대.
// 휴대폰은 미리보기가 위, 설정은 한 번에 하나만 펼치는 줄 (미리보기가 화면에 남게). 미리보기 = 파일 (같은 compose)
import { ChevronDown, Download, Info, ListPlus, Pause, Play, RotateCcw, Video } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Alert, Button, NativeSelect, SegmentedControl, Slider, Switch } from 'ultima-ds';
import type { CameraState } from '@lefa/viewer';
import { MEDIA_ASPECTS, MEDIA_BACKGROUNDS, MEDIA_CONFIG, TEXT_POSITIONS, type MediaAspect, type MediaBackground, type MediaFormat, type MediaKind, type MediaSpeed, type TextPosition } from '@api/lib/media-config';
import type { MediaSettings } from '@api/lib/media-jobs';
import { outputSize, turntable, turntableAngle } from '@api/lib/media-layout';
import { useT } from '@/lib/i18n';
import { presetCamera, zoomCamera, type LoadedModel } from '@/lib/media/model';
import { ASPECT_INFO, BACKGROUNDS, BG_NAME, POSITION_NAME, SPEED_NAME } from '@/lib/media/labels';
import type { VideoPath } from '@/lib/media/video';
import { Stage, type StageHandle } from './Stage';

type Preset = 'default' | 'front' | 'side' | 'top';

export type MakeInput = { kind: MediaKind; aspect: MediaAspect; format: MediaFormat; settings: MediaSettings; model: LoadedModel; path: VideoPath | null };
export type EditorWork = { id: string; title: string; revisionId: string; camera: CameraState | null; parts: number | null };
type Props = {
  mode: 'studio' | 'sample'; kind: MediaKind; onKind: (k: MediaKind) => void;
  work: EditorWork; creator: string;
  /** 샘플 작품의 원작자 표기 — 창작자 이름 아래 둘째 줄로 미리보기 · 파일에 늘 (끌 수 없다) */
  credit?: string | null;
  initial?: Partial<MediaSettings> & { aspect?: MediaAspect; format?: MediaFormat };
  /** 설정 위 (Work 카드) · 알림 (한 번에 하나 · 한도 · 큰 모델) */
  workPanel?: ReactNode; notices?: ReactNode;
  /** 아래 막대의 사용량 한 줄 */
  usage: ReactNode;
  busy: boolean; disabled?: boolean;
  /** 다른 것을 만드는 중: 만들기 버튼이 "Add to queue"가 된다 (누르면 onMake — 부르는 쪽이 대기열에 넣는다) */
  queue?: boolean;
  onMake: (m: MakeInput) => void | Promise<void>; onCancel?: () => void;
};

/** 좁은 화면 (≤ 760px): 설정을 한 번에 하나만 펼친다 */
function useNarrow() {
  const [n, setN] = useState(false);
  useEffect(() => { const q = matchMedia('(max-width: 760px)'); const f = () => setN(q.matches); f(); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, []);
  return n;
}

function Panel({ id, title, summary, narrow, open, onToggle, extra, children }: { id: string; title: string; summary?: ReactNode; narrow: boolean; open: boolean; onToggle: () => void; extra?: ReactNode; children: ReactNode }) {
  if (!narrow) return (
    <section className="lf-mpanel" aria-labelledby={`mp-${id}`}>
      <div className="lf-row lf-row--between"><h2 id={`mp-${id}`} className="lf-mpanel__title">{title}</h2>{extra}</div>
      {children}
    </section>
  );
  return (
    <section className="lf-mpanel" data-row>
      <h2 className="lf-mpanel__title">
        <button type="button" className="lf-mpanel__toggle" aria-expanded={open} aria-controls={`mp-${id}-body`} onClick={onToggle}>
          <span>{title}</span><span className="lf-mpanel__sum">{summary}<ChevronDown size={16} aria-hidden data-open={open || undefined} /></span>
        </button>
      </h2>
      {open && <div id={`mp-${id}-body`} className="lf-stack" style={{ gap: 12 }}>{extra}{children}</div>}
    </section>
  );
}

/** 회전 영상 미리보기 (MED14): 파일과 같은 각도 계산으로 한 바퀴를 실제 속도로 돌려 본다. 멈추면 시작 시점으로 */
function TurnPreview({ stage, seconds, clockwise, ready }: { stage: RefObject<StageHandle | null>; seconds: number; clockwise: boolean; ready: boolean }) {
  const t = useT(); const [at, setAt] = useState(0); const [playing, setPlaying] = useState(false);
  const start = useRef<CameraState | null>(null);
  useEffect(() => {
    if (!playing) return;
    const m = stage.current?.model; if (!m) return;
    const from = m.viewer.getCamera(); start.current = from; const t0 = performance.now(); let raf = 0;
    const [tx, , tz] = from.target; const [px, py, pz] = from.position; const dx = px - tx, dz = pz - tz;
    const tick = () => {
      const e = ((performance.now() - t0) / 1000) % seconds; setAt(e);
      const a = turntableAngle(e, seconds, clockwise); const c = Math.cos(a), s = Math.sin(a);
      // 위쪽(+y) 축으로 돌리기 — 파일을 만들 때와 같은 회전
      m.viewer.setCamera({ ...from, position: [tx + dx * c + dz * s, py, tz - dx * s + dz * c] });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); if (start.current) m.viewer.setCamera(start.current); setAt(0); };
  }, [playing, seconds, clockwise, stage]);
  const clock = (s: number) => `0:${String(Math.floor(s)).padStart(2, '0')}`;
  return (
    <div className="lf-mplay">
      <button type="button" className="lf-mplay__btn" onClick={() => setPlaying((p) => !p)} disabled={!ready} aria-label={playing ? t('Pause the turn') : t('Play the turn')} aria-pressed={playing}>
        {playing ? <Pause size={16} /> : <Play size={16} />}
      </button>
      <span className="lf-mplay__track" aria-hidden><span style={{ width: `${(at / seconds) * 100}%` }} /></span>
      <span className="lf-caption" aria-live="off">{clock(at)} / {clock(seconds)}</span>
    </div>
  );
}

export function Editor({ mode, kind, onKind, work, creator, credit, initial, workPanel, notices, usage, busy, disabled, queue, onMake, onCancel }: Props) {
  const t = useT(); const narrow = useNarrow(); const sample = mode === 'sample';
  const stage = useRef<StageHandle>(null);
  const [aspect, setAspect] = useState<MediaAspect>(initial?.aspect ?? (kind === 'video' ? '9:16' : '4:5'));
  const [background, setBackground] = useState<MediaBackground>(initial?.background ?? 'studio_light');
  const [title, setTitle] = useState(initial?.text?.title ?? true);
  const [byline, setByline] = useState(sample ? true : initial?.text?.byline ?? true);
  const [position, setPosition] = useState<TextPosition>(initial?.text?.position ?? 'bottom_left');
  const [imageFormat, setImageFormat] = useState<'png' | 'jpg'>(initial?.format === 'jpg' ? 'jpg' : 'png');
  const [speed, setSpeed] = useState<MediaSpeed>(initial?.speed ?? 'medium');
  const [clockwise, setClockwise] = useState(initial?.clockwise ?? true);
  const [preset, setPreset] = useState<Preset>('default'); const [zoom, setZoom] = useState(50);
  const [loaded, setLoaded] = useState(false);
  const [path, setPath] = useState<VideoPath | null | undefined>(undefined);
  const [open, setOpen] = useState<string>('aspect');
  const toggle = (id: string) => setOpen((o) => (o === id ? '' : id));

  // 영상에는 투명 배경이 없다 · JPG에도 (MO02 "Transparent · PNG only"). 샘플 이미지는 늘 PNG
  const transparentOk = kind === 'image' && (sample || imageFormat === 'png');
  useEffect(() => { if (background === 'transparent' && !transparentOk) setBackground('studio_light'); }, [transparentOk]); // eslint-disable-line react-hooks/exhaustive-deps
  const output = useMemo(() => outputSize(kind, aspect, initial?.smaller === true && kind === 'video'), [kind, aspect, initial?.smaller]);
  useEffect(() => { if (kind !== 'video') return; let live = true; setPath(undefined); void import('@/lib/media/video').then((v) => v.videoPath(output)).then((p) => live && setPath(p), () => live && setPath(null)); return () => { live = false; }; }, [kind, output]);
  const format: MediaFormat = kind === 'image' ? (sample ? 'png' : imageFormat) : path?.format ?? 'mp4';
  const text = { title, byline, position, credit: !!credit };
  const labels = useMemo(() => ({ title: work.title, byline: t('by {name}', { name: creator }), credit: credit ?? '' }), [work.title, creator, credit, t]);
  const turn = turntable(speed);

  const camera = (p: Preset) => {
    const m = stage.current?.model; if (!m) return;
    setPreset(p); setZoom(50);
    m.viewer.setCamera(p === 'default' ? m.home : presetCamera(m.home, p), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 350);
  };
  const onZoom = (v: number) => { const m = stage.current?.model; setZoom(v); if (m) m.viewer.setCamera(zoomCamera(m.viewer.getCamera(), m.home, v)); };

  const make = () => {
    const m = stage.current?.model; if (!m) return;
    void onMake({ kind, aspect, format, model: m, path: kind === 'video' ? path ?? null : null,
      settings: { background, text, camera: m.viewer.getCamera(), speed, clockwise, smaller: initial?.smaller === true && kind === 'video' } });
  };
  const fmt = format.toUpperCase();
  const summary = `${kind === 'image' ? t('Image') : t('Turntable video')} · ${aspect} · ${output.width} × ${output.height} · ${fmt}`;
  const noVideo = kind === 'video' && path === null;
  const bgs = MEDIA_BACKGROUNDS.filter((b) => b !== 'transparent' || transparentOk);
  const makeButton = (
    <Button variant="primary" loading={busy} disabled={!loaded || disabled || noVideo || (kind === 'video' && path === undefined)} onClick={make} fullWidth={sample}
      leadingIcon={queue ? <ListPlus size={16} /> : kind === 'image' ? <Download size={16} /> : <Video size={16} />} data-testid="media-make">
      {queue ? t('Add to queue') : kind === 'image' ? t('Download {format}', { format: fmt }) : path?.format === 'webm' ? t('Make WebM video') : t('Make video')}
    </Button>
  );

  return (
    <div className="lf-medit">
      <div className="lf-medit__kind">
        <SegmentedControl aria-label={t('What to make')} size="sm" fullWidth={narrow} value={kind} onValueChange={(v) => onKind(v as MediaKind)} options={[{ value: 'image', label: t('Image') }, { value: 'video', label: t('Turntable video') }]} />
      </div>
      <div className="lf-medit__main">
        <Stage ref={stage} revisionId={work.revisionId} camera={work.camera} output={output} background={background} text={text} labels={labels} title={work.title}
          badge={`${aspect} · ${output.width} × ${output.height}`} hint={narrow ? t('Drag to turn · pinch to zoom') : t('Drag to turn · scroll to zoom')}
          onLoaded={(m) => { setLoaded(true); if (initial?.camera) m.viewer.setCamera(initial.camera); }} />
        {kind === 'video' && <TurnPreview stage={stage} seconds={turn.seconds} clockwise={clockwise} ready={loaded} />}
        <p className="lf-caption lf-row"><Info size={14} aria-hidden />{kind === 'video'
          ? t('This preview plays the real turn at the chosen speed. The video file has the same frames, at full size.')
          : sample ? t('The preview is the file. Sample images carry the creator’s name.') : t('The preview is the same picture as the file, just smaller. What you see is what you download.')}</p>
      </div>
      <div className="lf-medit__side">
        {workPanel}
        {notices}
        {(work.parts ?? 0) > MEDIA_CONFIG.largeModelParts && (
          <Alert tone="warning" title={t('This model is large ({n} pieces)', { n: t.num(work.parts!) })}>{t('Rendering may be slow on this device. A smaller size is faster.')}</Alert>
        )}
        {kind === 'video' && path?.format === 'webm' && (
          <Alert tone="info" title={t('You’ll get a WebM video')}>{t('This browser can’t make MP4 files. WebM plays in most browsers, but some apps (like Instagram) may not accept it. For MP4, open Media Lab in a recent desktop browser.')}</Alert>
        )}
        {noVideo && <Alert tone="danger" title={t('This browser can’t make videos')}>{t('Try a recent Chrome, Edge or Safari, or make an image instead.')}</Alert>}

        <Panel id="aspect" title={t('Aspect ratio')} summary={`${aspect} ${t(ASPECT_INFO[aspect].name)}`} narrow={narrow} open={open === 'aspect'} onToggle={() => toggle('aspect')}>
          <div className="lf-maspects" role="radiogroup" aria-label={t('Aspect ratio')}>
            {MEDIA_ASPECTS.map((a) => (
              <label key={a} className="lf-maspect" data-on={a === aspect || undefined}>
                <input type="radio" name="media-aspect" value={a} checked={a === aspect} onChange={() => setAspect(a)} className="lf-visually-hidden" />
                <span className="lf-maspect__shape" data-aspect={a} aria-hidden /><b className="lf-maspect__ratio">{a}</b>
                <span className="lf-maspect__name">{t(ASPECT_INFO[a].name)}</span><span className="lf-maspect__use">{t(ASPECT_INFO[a].use)}</span>
              </label>
            ))}
          </div>
        </Panel>

        <Panel id="bg" title={t('Background')} summary={<><span className="lf-mswatch__dot" style={{ background: BACKGROUNDS[background].swatch }} aria-hidden />{t(BG_NAME[background])}</>} narrow={narrow} open={open === 'bg'} onToggle={() => toggle('bg')}>
          {kind === 'video' && <p className="lf-caption">{t('Transparent is only for PNG images.')}</p>}
          <div className="lf-mswatches" role="radiogroup" aria-label={t('Background')}>
            {bgs.map((b) => (
              <label key={b} className="lf-mswatch" data-on={b === background || undefined}>
                <input type="radio" name="media-bg" value={b} checked={b === background} onChange={() => setBackground(b)} className="lf-visually-hidden" />
                <span className="lf-mswatch__chip" style={{ background: BACKGROUNDS[b].swatch }} aria-hidden /><span>{t(BG_NAME[b])}</span>
              </label>
            ))}
          </div>
        </Panel>

        <Panel id="camera" title={t('Camera')} summary={t(preset === 'default' ? 'Default view' : preset === 'front' ? 'Front' : preset === 'side' ? 'Side' : 'Top')} narrow={narrow} open={open === 'camera'} onToggle={() => toggle('camera')}
          extra={!sample && <Button variant="ghost" size="sm" leadingIcon={<RotateCcw size={14} />} onClick={() => camera('default')} disabled={!loaded}>{t('Reset')}</Button>}>
          <SegmentedControl aria-label={t('Camera angle')} size="sm" fullWidth value={preset} onValueChange={(v) => camera(v as Preset)}
            options={[{ value: 'default', label: t('Default view'), disabled: !loaded }, { value: 'front', label: t('Front'), disabled: !loaded }, { value: 'side', label: t('Side'), disabled: !loaded }, { value: 'top', label: t('Top'), disabled: !loaded }]} />
          {!sample && <>
            <div className="lf-row" style={{ gap: 12 }}><span className="lf-caption" id="media-zoom">{t('Zoom')}</span><Slider aria-labelledby="media-zoom" min={0} max={100} value={zoom} onChange={onZoom} disabled={!loaded} style={{ flex: 1 }} /></div>
            <p className="lf-caption">{t('Or drag the model in the preview. “Default view” is the angle saved in Showcase.')}</p>
          </>}
        </Panel>

        {kind === 'video' && (
          <Panel id="motion" title={t('Motion')} summary={`${t(SPEED_NAME[speed])} · ${turn.seconds} s`} narrow={narrow} open={open === 'motion'} onToggle={() => toggle('motion')}>
            <p className="lf-caption">{t('Speed sets how many seconds one full turn takes.')}</p>
            <span className="lf-caption" id="media-speed">{t('Speed')}</span>
            <SegmentedControl aria-label={t('Speed')} size="sm" value={speed} onValueChange={(v) => setSpeed(v as MediaSpeed)} options={(['slow', 'medium', 'fast'] as const).map((s) => ({ value: s, label: t(SPEED_NAME[s]) }))} />
            <span className="lf-caption">{t('Direction')}</span>
            <SegmentedControl aria-label={t('Direction')} size="sm" value={clockwise ? 'cw' : 'ccw'} onValueChange={(v) => setClockwise(v === 'cw')} options={[{ value: 'cw', label: t('Clockwise') }, { value: 'ccw', label: t('Counter-clockwise') }]} />
            <div className="lf-row lf-row--between"><span className="lf-caption">{t('Length · one full turn')}</span><b>{t('{n} s', { n: turn.seconds })}</b></div>
          </Panel>
        )}

        <Panel id="text" title={t('Text on the image')} summary={sample ? t('Creator name always on') : [title && t('Work name'), byline && t('creator')].filter(Boolean).join(', ') || t('No text')} narrow={narrow} open={open === 'text'} onToggle={() => toggle('text')}>
          <Switch label={t('Work name')} checked={title} onChange={(e) => setTitle(e.currentTarget.checked)} />
          <Switch label={sample ? t('Creator name · always on for samples') : t('Creator name')} checked={byline} disabled={sample} onChange={(e) => setByline(e.currentTarget.checked)} />
          {!sample && (
            <label className="lf-row lf-row--between"><span className="lf-caption">{t('Position')}</span>
              <NativeSelect value={position} onChange={(e) => setPosition(e.currentTarget.value as TextPosition)} style={{ width: 180 }}>
                {TEXT_POSITIONS.map((p) => <option key={p} value={p}>{t(POSITION_NAME[p])}</option>)}
              </NativeSelect>
            </label>
          )}
        </Panel>

        {!sample && (
          <Panel id="file" title={t('File')} summary={fmt} narrow={narrow} open={open === 'file'} onToggle={() => toggle('file')}>
            {kind === 'image' ? <>
              <SegmentedControl aria-label={t('File type')} size="sm" value={imageFormat} onValueChange={(v) => setImageFormat(v as 'png' | 'jpg')} options={[{ value: 'png', label: 'PNG' }, { value: 'jpg', label: 'JPG' }]} />
              <p className="lf-caption">{t('PNG keeps a transparent background. JPG is smaller.')}</p>
            </> : <>
              <div className="lf-row lf-row--between"><span className="lf-caption">{t('Format')}</span><b>{path === undefined ? '…' : path === null ? '—' : path.format === 'mp4' ? 'MP4 · H.264' : `WebM · ${path.codec === 'recorder' ? 'VP9/VP8' : path.codec.toUpperCase()}`}</b></div>
              <div className="lf-row lf-row--between"><span className="lf-caption">{t('Resolution')}</span><b>{output.width} × {output.height}</b></div>
              <p className="lf-caption">{t('If this browser can’t make MP4, you get WebM instead and we tell you before you start.')}</p>
            </>}
          </Panel>
        )}
        {narrow && <p className="lf-caption">{t('Tap a row to change it. Only one opens at a time, so the preview stays in view.')}</p>}
        {sample && !narrow && <section className="lf-mpanel" aria-label={t('Download')}>{makeButton}<span className="lf-caption">{usage}</span></section>}
      </div>
      {sample && !narrow ? null : (
        <div className="lf-mbar">
          <div className="lf-stack lf-grow" style={{ gap: 2 }}>{!sample && <b className="lf-mbar__sum">{summary}</b>}<span className="lf-caption">{usage}</span></div>
          {onCancel && <Button variant="ghost" onClick={onCancel} className="lf-hide-mobile">{t('Cancel')}</Button>}
          {makeButton}
        </div>
      )}
    </div>
  );
}

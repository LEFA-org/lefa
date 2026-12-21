// Media Lab v2 편집기 미리보기 (MLE01 가운데 · MLM03 위): evaluate(snapshot, frame) 하나로 그린다 — 앞 프레임의 상태가 없으니 어디로 스크럽해도 같은 그림.
// 3D는 지금의 뷰어(lib/media/model · loadModel)를 그대로 — 카메라 · 빛 · 부품 · 강조 외곽선은 내보내기와 같은 한 줄(viewer.showSceneFrame(sceneFrameView(fs))), 배경 · 사진 · 글자는 그 위아래의 HTML.
// 편집기(edit)에서는 뷰포트 도구(ViewportTools: Orbit · Select · Move · Fit · 미리보기 해상도 · 머리표)를 위아래 줄에 — 손으로 옮긴 카메라는 재생 헤드의 키프레임이 된다
import { Box, Loader2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type CSSProperties } from 'react';
import type { PartsFile } from '@lefa/model-package';
import { fitInside, type Size } from '@api/lib/media-layout';
import { MEDIA_CONFIG } from '@api/lib/media-config';
import { LENS_CONFIG } from '@api/lib/media-lens-config';
import { LIGHT_KEY_CONFIG } from '@api/lib/media-light-key-config';
import { transitionMix } from '@api/lib/media-export/render-plan';
import type { ProjectDetail } from '@api/lib/media-projects';
import { aspectRatio, evaluate, modelInfoOf, projectBox, safeZoneRect, sceneFrameView, transitionChoiceOf, type BindingValue, type Bounds, type FrameState, type ModelInfo, type ProjectSnapshot, type TextFormatter } from '@api/lib/media-scene';
import { useT, type T } from '@/lib/i18n';
import { textFormatter } from '@/lib/media/text-format';
import { BACKGROUNDS } from '@/lib/media/labels';
import { BackgroundPhotoLayer } from './BackgroundPhotoLayer';
import type { LoadedModel } from '@/lib/media/model';
import { PreviewText, type PreviewEdit } from './TextLayer';
import { SelectionLayer } from './SelectionLayer';
import { LabelLeaders } from './LabelLeaders';
import '@/styles/media-w3h.css';
import '@/styles/media-ft-transitions.css';
import { usePreviewAudio } from './usePreviewAudio';
import { usePreviewSfx } from './usePreviewSfx';
import { paintBackdrop, paintStill } from './transition-still';
import { mediaFramesOf, PreviewMedia } from './PreviewMedia';
import { useViewport, ViewportBadge, ViewportFooter, ViewportToolbar } from './ViewportTools';

export { textFormatter };

type Props = {
  snapshot: ProjectSnapshot; frame: number;
  project: Pick<ProjectDetail, 'title' | 'model' | 'assets'>;
  /** 모델 파일 id (snapshot.assets의 'model') */
  modelAssetId: string | null;
  safeZone: boolean; grid: boolean;
  /** 휴대폰: 상자 높이를 화면 높이의 이 비율까지 */
  maxHeightVh?: number;
  /** 모델 상자와 모델 정보 (불러온 뒤 · 없어지면 null) — 템플릿 바꾸기가 디렉터 템플릿의 디테일을 고를 때 */
  onModel?: (bounds: Bounds | null, info?: ModelInfo | null) => void;
  /** 모델을 불러오지 못했다 (편집기 — 모델을 기다리던 템플릿 바꾸기를 알리고 버린다) */
  onModelFailed?: () => void;
  /** 재생 중이면 소리를 낸다 (MLE05) */
  playing?: boolean;
  /** 있으면 뷰포트 도구와 함께 글자 · 요소를 눌러 고르고 끌어 편집한다 (MLE04 · 슬라이스 B) */
  edit?: PreviewEdit;
  /** 뷰포트 도구 없이 선택 층만 (폰 — 손잡이 + 아래 툴바는 편집기 껍데기가 그린다) */
  direct?: PreviewEdit;
};

export function Preview({ snapshot, frame, project, modelAssetId, safeZone, grid, maxHeightVh, onModel, onModelFailed, playing = false, edit, direct }: Props) {
  const t = useT();
  const wrap = useRef<HTMLDivElement>(null); const host = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<Size>({ width: 1, height: 1 });
  const [model, setModel] = useState<{ loaded: LoadedModel; info: ModelInfo; names: Map<string, string> } | null>(null);
  const loaded = useRef<LoadedModel | null>(null);
  // 전환 중의 앞 장면 한 장 (transition-still): 같은 전환 안에서는 다시 그리지 않는다
  const fromRef = useRef<HTMLCanvasElement>(null);
  const stillFor = useRef<{ snapshot: ProjectSnapshot; scene: string; w: number; h: number; late: number; model: unknown } | null>(null);
  const [late, bumpLate] = useReducer((n: number) => n + 1, 0);
  const blank = useRef<{ x: number; y: number } | null>(null);
  const [state, setState] = useState<'none' | 'loading' | 'ready' | 'error'>('none');
  const [pct, setPct] = useState(0);
  const revisionId = project.model?.state === 'ready' ? project.model.revisionId : null;
  const [w, h] = MEDIA_CONFIG.image.size[snapshot.aspect];
  const sound = usePreviewAudio(snapshot, frame, playing, project.assets);
  const sfxModels = useMemo(() => (model && modelAssetId ? { [modelAssetId]: model.info } : undefined), [model, modelAssetId]);
  usePreviewSfx(snapshot, frame, playing, sfxModels);

  // 상자: 칸 안에서 출력 비율 그대로
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const fit = () => {
      const maxH = maxHeightVh ? (innerHeight * maxHeightVh) / 100 : el.clientHeight;
      setBox(fitInside({ width: w, height: h }, { width: Math.max(80, el.clientWidth - 24), height: Math.max(120, maxH - 24) }));
    };
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect();
  }, [w, h, maxHeightVh]);

  // 모델: 고정한 버전을 한 번 불러온다 (부품 목록은 애니메이션 순서용)
  useEffect(() => {
    if (!revisionId || !host.current) { setState('none'); return; }
    let gone = false; const ac = new AbortController();
    setState('loading'); setPct(0);
    (async () => {
      try {
        const { loadModel } = await import('@/lib/media/model');
        const [m, parts] = await Promise.all([
          loadModel(host.current!, revisionId, { signal: ac.signal, onProgress: (f) => !gone && setPct(Math.round(f * 100)) }),
          fetch(`/api/revisions/${revisionId}/parts.json`, { signal: ac.signal }).then((r) => (r.ok ? (r.json() as Promise<PartsFile>) : null)).catch(() => null),
        ]);
        if (gone) { m.viewer.dispose(); return; }
        m.viewer.controls.enabled = false; m.viewer.autoRotate = false; // 카메라는 장면이 정한다 (뷰포트 도구가 켤 때만 끈다)
        // 내보내기와 같은 모델 정보 (modelInfoOf) — 같은 프레임 = 같은 그림. 부품 이름은 고른 부품 표시용
        const names = new Map((parts?.instances ?? []).map((i) => [i.id, parts?.parts?.[i.part]?.name ?? '']));
        const info = modelInfoOf(m.bounds, parts?.instances ?? [], m.extras);
        loaded.current = m; setModel({ loaded: m, info, names }); setState('ready'); onModel?.(m.bounds, info);
      } catch (e) {
        if (!gone && !(e instanceof DOMException && e.name === 'AbortError')) { setState('error'); onModelFailed?.(); }
      }
    })();
    return () => { gone = true; ac.abort(); loaded.current?.viewer.dispose(); loaded.current = null; setModel(null); onModel?.(null); };
  }, [revisionId]); // eslint-disable-line react-hooks/exhaustive-deps

  const format = useMemo(() => textFormatter(t), [t]);
  const credit = project.model?.credit ?? null;
  const fs = useMemo(() => {
    const models = model && modelAssetId ? { [modelAssetId]: model.info } : undefined;
    // 샘플 모델의 원작자 표기가 있으면 아래 끝 글자를 그 줄 높이만큼 올린다 — Quick 미리보기 · 내보내기와 같은 ctx
    return evaluate(snapshot, frame, { ...(models ? { models } : {}), format, mediaFrames: mediaFramesOf(project.assets, snapshot.fps), ...(credit ? { credit: true } : {}) });
  }, [snapshot, frame, model, modelAssetId, format, project.assets, credit]);

  const urlOfAsset = (id: string | undefined) => (id ? project.assets.find((a) => a.id === id)?.url ?? null : null);
  // 3D: 이 프레임의 카메라 · 빛 · 부품 상태 · 강조 (내보내기 scene-render와 같은 줄)
  useLayoutEffect(() => {
    const v = model?.loaded.viewer; const view = fs ? sceneFrameView(fs) : null;
    const tr = fs?.transition; const from = tr?.from; const still = fromRef.current;
    if (tr && still) {
      const k = stillFor.current; // 앞 장면의 키 = 장면 + 그 장면이 보여 준 사진 (장면 안 사진 디졸브 — 같은 장면에서 앞 사진이 바뀌어도 처음 그린 사진이 남지 않게)
      const scene = from ? `${from.sceneId}:${from.media?.assetId ?? ''}` : `backdrop:${fs!.environment.background}`;
      if (!k || k.snapshot !== snapshot || k.scene !== scene || k.w !== still.width || k.h !== still.height || k.late !== late || k.model !== v) {
        const assetId = from?.media?.assetId ?? null;
        if (from) paintStill(still, from, { viewer: v ?? null, mediaUrl: assetId ? project.assets.find((a) => a.id === assetId)?.url ?? null : null, onLate: bumpLate, backgroundUrl: urlOfAsset(from.environment.backgroundImage?.assetId) });
        else paintBackdrop(still, fs!.environment.background, { bg: fs!.environment.backgroundImage, url: urlOfAsset(fs!.environment.backgroundImage?.assetId), onLate: bumpLate }); // 앞 장면이 없다 (첫 장면): 내보내기처럼 이번 장면의 배경
        stillFor.current = { snapshot, scene, w: still.width, h: still.height, late, model: v };
      }
    }
    if (v) v.setShadowStep(LIGHT_KEY_CONFIG.shadowStepDeg.preview); // 조명 키프레임으로 빛이 움직일 때 그림자 지도를 다시 그리는 최소 변화 (미리보기만 — 내보내기는 0)
    if (v) v.setLensPolicy({ enabled: !(playing && LENS_CONFIG.preview.mode === 'still') }); // 렌즈 효과(S11): 설정이 'still'이면 재생 중에는 끈다 (느린 기기 — 내보내기는 늘 켠다)
    if (v && view) v.showSceneFrame(view);
  }, [fs, model, late, playing]); // eslint-disable-line react-hooks/exhaustive-deps
  const vp = useViewport({ viewer: model?.loaded.viewer ?? null, host, snapshot, fs, bounds: model?.info.bounds ?? null, ...(edit ? { edit } : {}), playing });

  if (!fs) return null;
  const urlOf = (id: string | null) => (id ? project.assets.find((a) => a.id === id)?.url ?? null : null);
  const scale = Math.min(box.width, box.height) / 1080; // 글자 크기는 짧은 변 1080 기준
  const tr = fs.transition;
  // 전환: 내보내기(scene-render paintFrame)와 같은 transitionMix — 이번 장면 겹은 옆으로 밀리고 · 잘리고 · 확대되고, 앞 장면 한 장이 아래에서 사라지거나 밀려 나간다
  const mix = tr ? transitionMix(tr, tr.progress) : null;
  const content: CSSProperties = !mix ? {} : {
    opacity: mix.to, transform: `translate(${mix.shiftX * 100}%, ${mix.shiftY * 100}%) scale(${mix.scale})`,
    ...(mix.clip ? { clipPath: `inset(${mix.clip.y * 100}% ${(1 - mix.clip.x - mix.clip.w) * 100}% ${(1 - mix.clip.y - mix.clip.h) * 100}% ${mix.clip.x * 100}%)` } : {}),
  };
  const dpr = typeof devicePixelRatio === 'number' ? Math.min(2, devicePixelRatio) : 1;
  const media = fs.media; const mediaUrl = urlOf(media?.assetId ?? null);
  const z = safeZoneRect(snapshot.aspect);
  const pctOf = (n: number) => `${n * 100}%`;
  const label = t('Preview of {title}, frame {frame}', { title: project.title, frame: fs.frame });
  // 이 프레임에서 모델 상자가 화면에 놓인 자리 (0..1) — Template 미리보기의 data-model-box와 같은 값 (E2E가 글자를 옮겨도 모델이 그대로인지 읽는다)
  const modelBox = fs.kind === 'model' && fs.camera && model ? projectBox(fs.camera, model.info.bounds, snapshot.aspect) : null;

  const body = (
    <div className="lf-mle-preview" ref={wrap}>
      <div className="lf-mle-preview__box" role="img" aria-label={label} style={{ width: box.width, height: box.height, background: BACKGROUNDS[fs.environment.background].swatch, gridArea: '1 / 1' }} data-testid="editor-preview" data-frame={fs.frame} data-scene={fs.sceneId}
        {...(tr ? { 'data-transition': transitionChoiceOf(tr), 'data-transition-progress': tr.progress.toFixed(3) } : {})} data-model-box={modelBox ? [modelBox.x, modelBox.y, modelBox.w, modelBox.h].map((v) => v.toFixed(4)).join(',') : undefined}
        onPointerDown={(e) => { blank.current = { x: e.clientX, y: e.clientY }; }}
        onPointerUp={(e) => {
          // 빈 곳을 누르면(끌지 않았으면) 고른 글자 · 요소 대신 장면을 고른다 (슬라이스 B — 카메라 끌기는 그대로)
          const b = blank.current; blank.current = null; const pick = edit ?? direct;
          if (b && pick && pick.selection?.kind === 'clip' && Math.hypot(e.clientX - b.x, e.clientY - b.y) < 4) pick.select({ kind: 'scene', id: fs.sceneId });
        }}>
        <canvas ref={fromRef} className="lf-mle-preview__from" hidden={!mix} aria-hidden width={Math.round(box.width * dpr)} height={Math.round(box.height * dpr)}
          style={mix ? { opacity: mix.from, transform: `translate(${mix.fromShiftX * 100}%, ${mix.fromShiftY * 100}%)` } : undefined} />
        <div className="lf-mle-preview__layer" style={{ background: BACKGROUNDS[fs.environment.background].swatch, ...content }}>
          {fs.environment.backgroundImage && <BackgroundPhotoLayer bg={fs.environment.backgroundImage} url={urlOf(fs.environment.backgroundImage.assetId)} box={box} dpr={dpr} />}
          {fs.kind === 'media' && <PreviewMedia media={media} asset={mediaUrl ? project.assets.find((a) => a.id === media?.assetId) ?? null : null} playing={playing} fps={snapshot.fps} aspect={aspectRatio(snapshot.aspect)} />}
          <div ref={host} className="lf-mle-preview__gl" hidden={fs.kind !== 'model'} />
          {fs.kind === 'model' && state === 'none' && <span className="lf-mle-preview__empty"><Box size={22} aria-hidden />{project.model?.state === 'converting' ? t('The 3D model is still being prepared.') : t('No 3D model in this project')}</span>}
          {fs.kind === 'model' && state === 'loading' && <span className="lf-mle-preview__empty" role="status"><Loader2 size={18} className="lf-spin" aria-hidden />{t('Loading the 3D model…')} {pct > 0 && pct < 100 ? `${pct}%` : ''}</span>}
          {fs.kind === 'model' && state === 'error' && <span className="lf-mle-preview__empty" role="alert">{t('Couldn’t load the 3D model. Check your connection and try again.')}</span>}
        </div>
        {mix && mix.flash > 0 && <div className="lf-mle-preview__flash" aria-hidden style={{ opacity: mix.flash }} />}
        <LabelLeaders overlays={fs.overlays} box={box} />
        {fs.overlays.map((ov) => (
          <div key={ov.clipId} className="lf-mle-preview__overlay" data-kind={ov.kind} style={{
            left: pctOf(ov.box?.x ?? 0), top: pctOf(ov.box?.y ?? 0), width: pctOf(ov.box?.w ?? 1), height: pctOf(ov.box?.h ?? 1), opacity: ov.opacity,
            ...(ov.rotationDeg ? { transform: `rotate(${ov.rotationDeg}deg)`, transformOrigin: '50% 50%' } : {}),
            ...(ov.kind === 'text' && ov.textStyle ? { color: ov.textStyle.color, fontSize: ov.textStyle.size * scale, fontWeight: ov.textStyle.weight, textAlign: ov.textStyle.align } : {}),
            ...(ov.kind === 'shape' ? { background: 'currentColor', borderRadius: ov.shape === 'ellipse' ? '50%' : 0 } : {}),
          }}>
            {ov.kind === 'text' ? <PreviewText ov={ov} box={box} /> : ov.kind === 'image' && urlOf(ov.assetId) ? <img src={urlOf(ov.assetId)!} alt="" /> : null}
          </div>
        ))}
        {grid && <div className="lf-mle-preview__grid" aria-hidden />}
        {credit && <span className="lf-mq-preview__credit" data-dark={BACKGROUNDS[fs.environment.background].dark || undefined} data-testid="credit-line" style={{ left: pctOf(z.x), bottom: pctOf(1 - z.y - z.h), width: pctOf(z.w), fontSize: MEDIA_CONFIG.sample.creditBand.sizePx * scale }}>{credit}</span>}
        {safeZone && <div className="lf-mle-preview__safe" aria-hidden style={{ left: pctOf(z.x), top: pctOf(z.y), width: pctOf(z.w), height: pctOf(z.h) }} />}
      </div>
      {(edit ?? direct) && <SelectionLayer snapshot={snapshot} overlays={fs.overlays} box={box} frame={fs.frame} edit={(edit ?? direct)!} {...(direct && !edit ? { compact: true, dock: true } : {})} />}
      {sound.loading && <span className="lf-mle-txt-sound" role="status">{t('Loading the music…')}</span>}
      {edit && <ViewportBadge vp={vp} fps={snapshot.fps} />}
    </div>
  );
  if (!edit) return body;
  return (
    <div className="lf-mlv">
      <ViewportToolbar vp={vp} playing={playing} />
      {body}
      <ViewportFooter vp={vp} partName={vp.picked ? model?.names.get(vp.picked) || null : null} />
    </div>
  );
}

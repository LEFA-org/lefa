// Media Lab v2 내보내기 어댑터 (MLX01 · MLS06): 프로젝트 스냅샷 → 진짜 이미지 · 영상 파일. 브라우저 전용 — 늘 import()로 (three · mediabunny).
// 지금 Media Lab의 엔진을 그대로 쓴다: 3D는 lib/media/model loadModel(같은 뷰어 · 같은 /api/revisions 권한), 바닥 그림자 · 배경 색은 ./render · ./labels,
// 인코딩은 ./video와 같은 mediabunny 길(H.264 → MP4, 안 되면 VP9/VP8 → WebM — videoPath), 파일 확인은 ./render checkFile.
// 새로 더한 것은 "프레임마다 evaluate(snapshot, frame, ctx)"뿐이다 — 에디터 미리보기와 같은 함수가 카메라 · 부품 움직임 · 글자 · 전환을 정하고,
// 이 파일은 그 상태를 캔버스에 칠한다 (숫자는 @api/lib/media-export/render-plan, 테스트는 apps/api/test/media-export-render-plan)
import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH, WebMOutputFormat, canEncodeAudio, type AudioCodec, type VideoCodec } from 'mediabunny';
import { MEDIA_CONFIG, type MediaAspect, type MediaBackground, type MediaFormat } from '@api/lib/media-config';
import { LEFA_MARK } from '@api/lib/media-outro-config';
import { AUDIO_CODEC_ORDER } from '@api/lib/media-export/capability';
import { BitmapCache, maxMediaZoom } from '@api/lib/media-export/photo-decode';
import { boxRect, containRect, creditLine, sourceFrame, stillFrame, transitionMix, wrapText } from '@api/lib/media-export/render-plan';
import type { Size } from '@api/lib/media-layout';
import { evaluate, leaderPx, modelInfoOf, sceneFrameView, videoAudioPlan, tagFailedAsset, type EvalContext, type FrameState, type Leader, type ModelInfo, type OverlayState, type ProjectSnapshot, type SceneFrame, type TextFormatter } from '@api/lib/media-scene';
import { projectAudioSchedule } from '@api/lib/media-scene/audio-edit';
import { audioEvents } from '@api/lib/media-scene/audio-events';
import { scheduleSfx } from './sfx-synth';
import { BACKGROUNDS } from './labels';
import { retouchCanvas } from './retouch-paint';
import { postCanvas } from './post-paint';
import { loadModel, type LoadedModel } from './model';
import { drawMedia } from './draw-media';
import { decodePhoto } from './photo-bitmap';
import { paintBackgroundPhoto } from './background-photo';
import { backgroundImageIds } from '@api/lib/media-scene/background-image';
import { canvasOf, floorEllipse, floorStrength, paintFloorShadow } from './render';
import { loadTextFonts } from './fonts';
import { DEFAULT_TEXT_STYLE, paintText } from './text-paint';
import { Cancelled, videoPath, type VideoPath } from './video';

/** credit: 샘플 모델의 원작자 표기 — 스냅샷이 이 모델을 쓰면 모든 프레임에 그린다 (끌 수 없다) */
export type SceneAsset = { id: string; kind: 'model' | 'image' | 'video' | 'audio'; url: string | null; revisionId: string | null; credit?: string | null; /** 장면에 안 쓰여도 표기 줄을 그린다 */ creditOnly?: boolean };
/** 내보내기 하나: 스냅샷과 그 자산, 출력 fps · 프레임 수 (서버 settings.v2와 같은 값), 스틸이면 그 프레임 */
export type ProjectRun = { snapshot: ProjectSnapshot; assets: SceneAsset[]; fps: number; frames: number; seconds: number; still: number | null; format?: TextFormatter;
  /** Photo carousel (P3): 슬라이드마다 그릴 프로젝트 프레임 (장면 길이의 60% 시점) — 있으면 이미지 내보내기는 장면마다 한 장 */
  carousel?: number[] };
export type SceneProgress = { stage: 'frames' | 'encoding'; frame: number; frames: number; format?: MediaFormat };

const FONT = '"Wanted Sans Variable", "Wanted Sans", system-ui, -apple-system, sans-serif';
type Ctx = CanvasRenderingContext2D;
type Loaded = {
  models: Map<string, LoadedModel>;
  /** 얹은 그림(로고 · 그림 요소)의 사진: 작아서 다 풀어 둔다 */
  images: Map<string, ImageBitmap>;
  /** 배경 사진 (장면 환경의 backgroundImage): 출력 크기에 맞춰 풀어 둔다. 못 불러온 것은 없다 — 그 장면은 배경 프리셋을 그린다 */
  bgPhotos: Map<string, ImageBitmap>;
  /** 장면 사진: 파일(압축된 채)만 들고, 그릴 때 출력 크기에 맞춰 풀어 한꺼번에 몇 장만 들고 있는다 (P0 — 40장 × 1,200만 화소가 2 GB가 되지 않게) */
  blobs: Map<string, Blob>;
  photos: BitmapCache<ImageBitmap>;
  videos: Map<string, HTMLVideoElement>;
  audio: Map<string, AudioBuffer>;
  ctx: EvalContext;
  hosts: HTMLElement[];
  /** 그릴 원작자 표기 (쓰는 샘플 모델의 것, 없으면 null) · 그 자리를 정하는 출력 비율 */
  credit: string | null; aspect: MediaAspect;
};

/** 프레임 사이에 잠깐 쉬어 화면 · 입력에 차례를 준다 (./video와 같은 방법 — 숨은 탭에서도 느려지지 않게) */
const breathe = () => new Promise<void>((r) => { const ch = new MessageChannel(); ch.port1.onmessage = () => { ch.port1.close(); r(); }; ch.port2.postMessage(0); });

async function fetchOk(url: string, signal?: AbortSignal) {
  const r = await fetch(url, { signal, credentials: 'same-origin' });
  if (!r.ok) throw new Error(r.status === 403 || r.status === 404 ? 'EXPIRED_ASSET: a file in this project is no longer available.' : 'Couldn’t load a file. Check your connection and try again.');
  return r;
}

/** 어느 파일을 못 불러왔는지 실패 사유에 남긴다 — Try again이 그 파일을 바꾼 새 파일로 넣는다 (취소는 그대로) */
const tagged = (e: unknown, assetId: string | null) => (assetId && e instanceof Error && !(e instanceof Cancelled) ? new Error(tagFailedAsset(e.message, assetId)) : e);

async function loadAssets(run: ProjectRun, size: Size, signal?: AbortSignal, skip: ReadonlySet<SceneAsset['kind']> = new Set()): Promise<Loaded> {
  const at: { id: string | null } = { id: null }; // 지금 불러오는 파일 (모델은 버전으로 가리니 적지 않는다)
  try { return await loadEach(at, run, size, signal, skip); } catch (e) { throw signal?.aborted ? e : tagged(e, at.id); }
}

/** 스냅샷이 쓰는 자산만 불러온다: 모델은 출력 크기의 화면 밖 상자에 뷰어 하나씩, 사진은 ImageBitmap, 영상은 video 요소, 음원은 AudioBuffer */
async function loadEach(at: { id: string | null }, run: ProjectRun, size: Size, signal: AbortSignal | undefined, skip: ReadonlySet<SceneAsset['kind']>): Promise<Loaded> {
  const s = run.snapshot;
  const bgIds = new Set(backgroundImageIds(s));
  const used = new Set([...s.scenes.flatMap((sc) => sc.assetRefs), ...bgIds, ...s.tracks.flatMap((t) => (t.hidden ? [] : t.clips.map((c) => c.assetId).filter((a): a is string => !!a)))]);
  const credit = run.assets.find((a) => a.credit && (used.has(a.id) || a.creditOnly))?.credit ?? null;
  // 원작자 표기가 있으면 evaluate()가 아래 끝 글자를 그 줄 높이만큼 올린다 — 미리보기(QuickPreview)와 같은 ctx
  const sceneRefs = new Set(s.scenes.flatMap((sc) => sc.assetRefs));
  const overlayRefs = new Set(s.tracks.flatMap((t) => (t.hidden ? [] : t.clips.map((c) => c.assetId).filter((x): x is string => !!x))));
  const blobs = new Map<string, Blob>(); const zoom = maxMediaZoom(s.scenes);
  const out: Loaded = { models: new Map(), images: new Map(), bgPhotos: new Map(), blobs, photos: new BitmapCache((id) => decodePhoto(blobs.get(id)!, size, zoom).catch((e: unknown) => { throw tagged(e, id); }), (b) => b.close()), videos: new Map(), audio: new Map(), ctx: { models: {}, format: run.format, ...(credit ? { credit: true } : {}) }, hosts: [],
    credit, aspect: s.aspect };
  for (const a of run.assets) {
    if (!used.has(a.id) || skip.has(a.kind)) continue;
    if (signal?.aborted) throw new Cancelled();
    at.id = a.kind === 'model' ? null : a.id;
    if (a.kind === 'model') {
      if (!a.revisionId) throw new Error('MISSING_PARTS: the 3D model of this project is missing.');
      const host = document.createElement('div');
      host.style.cssText = `position:fixed;left:-10000px;top:0;width:${size.width}px;height:${size.height}px;pointer-events:none`;
      host.setAttribute('aria-hidden', 'true'); document.body.append(host); out.hosts.push(host);
      const m = await loadModel(host, a.revisionId, { signal });
      const r = m.viewer.renderer; r.setPixelRatio(1); r.setSize(size.width, size.height, false);
      m.viewer.autoRotate = false; m.viewer.controls.enabled = false;
      m.viewer.camera.aspect = size.width / size.height; m.viewer.camera.clearViewOffset(); m.viewer.camera.updateProjectionMatrix();
      out.models.set(a.id, m);
      (out.ctx.models as Record<string, ModelInfo>)[a.id] = modelInfoOf(m.bounds, m.instances, m.extras);
    } else if (a.kind === 'image' && a.url) {
      // 배경 사진: 못 불러오면 (지워짐 · 네트워크 · 깨진 파일) 내보내기를 멈추지 않고 그 배경 프리셋으로 — 다른 곳에 쓰이는 같은 파일은 아래에서 따로 알린다
      if (bgIds.has(a.id)) {
        try { out.bgPhotos.set(a.id, await decodePhoto(await (await fetchOk(a.url, signal)).blob(), size, maxBackgroundScale(s))); }
        catch (e) { if (e instanceof Cancelled || signal?.aborted) throw e; }
        if (!sceneRefs.has(a.id) && !overlayRefs.has(a.id)) continue;
      }
      // 파일은 지금 받아 없어진 파일을 처음에 알린다. 장면 사진은 그릴 때 풀고, 얹은 그림은 지금 푼다
      const blob = await (await fetchOk(a.url, signal)).blob();
      if (sceneRefs.has(a.id)) blobs.set(a.id, blob);
      if (overlayRefs.has(a.id)) out.images.set(a.id, await decodePhoto(blob, size));
    } else if (a.kind === 'video' && a.url) {
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous'; v.src = a.url;
      await new Promise<void>((res, rej) => { v.onloadeddata = () => res(); v.onerror = () => rej(new Error('INVALID_FORMAT: a video clip couldn’t be read.')); });
      out.videos.set(a.id, v);
      // 되풀이 · 멈춤은 원본 길이로 (evaluate의 mediaFrames). 브라우저로 녹화한 WebM은 길이가 머리에 없다 — 끝으로 한 번 옮겨 길이를 알아낸다
      if (!Number.isFinite(v.duration)) {
        await new Promise<void>((res) => { const done = () => { clearTimeout(tm); res(); }; const tm = setTimeout(done, 5000); v.addEventListener('durationchange', done, { once: true }); v.currentTime = 1e101; });
        v.currentTime = 0;
      }
      if (Number.isFinite(v.duration) && v.duration > 0) (out.ctx.mediaFrames ??= {})[a.id] = v.duration * s.fps;
      // 소리를 켠 영상 장면이 있으면 그 소리를 믹스에 (소리가 없는 영상이면 건너뛴다)
      if (videoAudioPlan(s, () => null).some((p) => p.assetId === a.id)) {
        try { out.audio.set(a.id, await new OfflineAudioContext(2, 48000, 48000).decodeAudioData(await (await fetchOk(a.url, signal)).arrayBuffer())); } catch (e) { if (e instanceof Cancelled) throw e; }
      }
    } else if (a.kind === 'audio' && a.url) {
      const data = await (await fetchOk(a.url, signal)).arrayBuffer();
      const ac = new OfflineAudioContext(2, 48000, 48000);
      out.audio.set(a.id, await ac.decodeAudioData(data));
    }
  }
  return out;
}

function release(l: Loaded) {
  for (const m of l.models.values()) { m.viewer.renderer.forceContextLoss(); m.viewer.dispose(); }
  for (const h of l.hosts) h.remove();
  for (const i of l.images.values()) i.close();
  for (const i of l.bgPhotos.values()) i.close();
  l.photos.clear(); l.blobs.clear();
  for (const v of l.videos.values()) { v.removeAttribute('src'); v.load(); }
}

const seek = (v: HTMLVideoElement, t: number) => new Promise<void>((res) => {
  const to = Math.max(0, Math.min((v.duration || 0) - 0.001, t));
  if (Math.abs(v.currentTime - to) < 1 / 120) { res(); return; }
  const done = () => { v.removeEventListener('seeked', done); res(); };
  v.addEventListener('seeked', done); v.currentTime = to;
});

const maxBackgroundScale = (s: ProjectSnapshot) => Math.max(1, ...s.scenes.map((sc) => sc.environment.backgroundImage?.scale ?? 1));

/** 배경: 프리셋 → (있으면) 배경 사진. 사진은 화면에 고정된 2D 뒷판 — 3D 카메라와 무관하다. 사진을 못 불러왔으면 프리셋만 (미리보기 QuickPreview와 같은 background-photo 함수) */
function paintBackground(c: Ctx, size: Size, env: SceneFrame['environment'], l: Loaded, keepAlpha: boolean) {
  c.clearRect(0, 0, size.width, size.height);
  // 투명 배경은 PNG에서만 — 영상 · JPG는 밝은 스튜디오로 (확인 목록이 PNG만 고르게 한다)
  const bg = env.background;
  const preset = bg === 'transparent' && !keepAlpha ? BACKGROUNDS.studio_light : BACKGROUNDS[bg];
  preset.paint(c, size);
  const bmp = env.backgroundImage ? l.bgPhotos.get(env.backgroundImage.assetId) : null;
  if (bmp) paintBackgroundPhoto(c, size, { el: bmp, width: bmp.width, height: bmp.height }, env.backgroundImage);
}

/** 장면 하나 (전환이 없을 때는 이것이 곧 그 프레임): 배경 → (사진 · 영상 | 그림자 + 3D) */
async function paintScene(c: Ctx, size: Size, f: SceneFrame, l: Loaded, fps: number, keepAlpha: boolean) {
  paintBackground(c, size, f.environment, l, keepAlpha);
  if (f.kind === 'media' && f.media?.assetId) {
    const img = l.blobs.has(f.media.assetId) ? await l.photos.get(f.media.assetId) : l.images.get(f.media.assetId); const vid = l.videos.get(f.media.assetId);
    if (vid) await seek(vid, f.media.video ? f.media.video.seconds : f.localFrame / fps);
    const src = img ?? vid;
    if (src) {
      const dims = img ? { width: img.width, height: img.height } : { width: vid!.videoWidth, height: vid!.videoHeight };
      drawMedia(c, src, dims, f.media, size);
    }
    return;
  }
  const m = f.model?.assetId ? l.models.get(f.model.assetId) : null;
  if (!m || !f.camera) return;
  const v = m.viewer;
  // 편집기 미리보기와 같은 한 줄 (카메라 · 빛 · 부품 · 강조 외곽선) — sceneFrameView
  v.showSceneFrame(sceneFrameView(f)!);
  v.renderFrame(); // 렌즈 효과(S11 — 피사계 심도 · 속도 블러)가 켜진 프레임이면 그것까지, 아니면 평소 그림 한 번 — 미리보기와 같은 그리기
  const shadow = f.environment.background === 'transparent' ? null : floorEllipse(v, m.bounds, size, floorStrength(f.model?.assembled));
  if (shadow) paintFloorShadow(c, shadow, BACKGROUNDS[f.environment.background].dark);
  c.drawImage(v.renderer.domElement, 0, 0, size.width, size.height);
}

/** 돌린 글자 · 요소 (OverlayState.rotationDeg — 슬라이스 B): 상자 가운데를 기준으로 시계 방향. 미리보기 CSS rotate()와 같은 기준 */
function turnAboutCentre(c: Ctx, r: { x: number; y: number; w: number; h: number }, deg: number | undefined) {
  if (!deg) return;
  const x = r.x + r.w / 2, y = r.y + r.h / 2;
  c.translate(x, y); c.rotate((deg * Math.PI) / 180); c.translate(-x, -y);
}

function paintOverlay(c: Ctx, size: Size, o: OverlayState, l: Loaded) {
  if (!o.box || o.opacity <= 0) return;
  const r = boxRect(o.box, size);
  c.save(); c.globalAlpha = Math.max(0, Math.min(1, o.opacity));
  if (o.kind === 'text' && o.text) {
    if (o.leader) paintLeader(c, size, o.leader, (o.textStyle ?? DEFAULT_TEXT_STYLE).color);
    turnAboutCentre(c, r, o.rotationDeg);
    paintText(c, size, r, o);
  } else if (o.kind === 'image' && o.assetId) {
    turnAboutCentre(c, r, o.rotationDeg);
    const img = l.images.get(o.assetId);
    // 로고 · 그림은 자르지 않고 상자 안에 다 보이게 (미리보기 object-fit: contain과 같다)
    if (img) { const q = containRect({ width: img.width, height: img.height }, r); c.drawImage(img, q.x, q.y, q.w, q.h); }
  } else if (o.kind === 'shape' && o.shape === 'lefa-mark') {
    // 엔딩 카드의 Lefa 로고: 로고 컴포넌트와 같은 그림 데이터(LEFA_MARK)를 글자 색 한 색으로, 상자 안에 정사각으로
    turnAboutCentre(c, r, o.rotationDeg);
    paintLefaMark(c, r, o.textStyle?.color ?? '#fff');
  } else if (o.kind === 'shape') {
    turnAboutCentre(c, r, o.rotationDeg);
    c.fillStyle = 'rgba(255,255,255,0.9)'; c.beginPath();
    if (o.shape === 'ellipse') c.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2); else c.rect(r.x, r.y, r.w, r.h);
    c.fill();
  }
  c.restore();
}

/** Lefa 로고를 한 색으로 (LEFA_MARK의 막대 + 점). 상자 안 가운데에 정사각으로 */
function paintLefaMark(c: Ctx, r: { x: number; y: number; w: number; h: number }, color: string) {
  const k = Math.min(r.w, r.h) / LEFA_MARK.size;
  c.save(); c.translate(r.x + (r.w - LEFA_MARK.size * k) / 2, r.y + (r.h - LEFA_MARK.size * k) / 2); c.scale(k, k);
  c.fillStyle = color; c.fill(new Path2D(LEFA_MARK.bar));
  c.beginPath(); c.arc(LEFA_MARK.dot.cx, LEFA_MARK.dot.cy, LEFA_MARK.dot.r, 0, Math.PI * 2); c.fill();
  c.restore();
}

/** 라벨의 선 (ML-102): 상자 테두리 → 부품 자리, 끝에 점. 미리보기 LabelLeaders와 같은 점 · 두께(leaderPx) · 글자 색 */
function paintLeader(c: Ctx, size: Size, l: Leader, color: string) {
  const px = leaderPx(size); const x = l.to.x * size.width, y = l.to.y * size.height;
  c.save(); c.strokeStyle = color; c.fillStyle = color; c.lineWidth = px.width; c.lineCap = 'round';
  c.beginPath(); c.moveTo(l.from.x * size.width, l.from.y * size.height); c.lineTo(x, y); c.stroke();
  c.beginPath(); c.arc(x, y, px.dot, 0, Math.PI * 2); c.fill();
  c.restore();
}

/**
 * 프레임 하나를 칠한다: evaluate()의 장면(전환이면 이전 장면과 섞어) → 글자 · 덧붙인 그림. scratch는 전환용 캔버스 둘 (출력 크기)
 */
export async function paintFrame(c: Ctx, size: Size, fs: FrameState, l: Loaded, fps: number, scratch: [HTMLCanvasElement, HTMLCanvasElement], keepAlpha = false) {
  const t = fs.transition;
  if (!t) await paintScene(c, size, fs, l, fps, keepAlpha);
  else {
    // 편집기 미리보기(Preview)와 같은 transitionMix: 이번 장면은 밀리고 · 잘리고 · 확대되고, 앞 장면은 사라지거나 함께 밀려 나가고, flash는 흰 겹이 덮는다
    const mix = transitionMix(t, t.progress);
    const [a, b] = scratch.map((x) => x.getContext('2d')!) as [Ctx, Ctx];
    // 이전 장면 (첫 장면이면 이번 장면의 배경)
    if (t.from) await paintScene(a, size, t.from, l, fps, keepAlpha); else paintBackground(a, size, fs.environment, l, keepAlpha);
    await paintScene(b, size, fs, l, fps, keepAlpha);
    paintBackground(c, size, fs.environment, l, keepAlpha);
    if (mix.from > 0) { c.globalAlpha = mix.from; c.drawImage(scratch[0], mix.fromShiftX * size.width, mix.fromShiftY * size.height); }
    if (mix.to > 0) {
      c.save(); c.globalAlpha = mix.to;
      if (mix.clip) { c.beginPath(); c.rect(mix.clip.x * size.width, mix.clip.y * size.height, mix.clip.w * size.width, mix.clip.h * size.height); c.clip(); }
      const w = size.width * mix.scale, h = size.height * mix.scale;
      c.drawImage(scratch[1], (size.width - w) / 2 + mix.shiftX * size.width, (size.height - h) / 2 + mix.shiftY * size.height, w, h);
      c.restore();
    }
    if (mix.flash > 0) { c.globalAlpha = mix.flash; c.fillStyle = '#fff'; c.fillRect(0, 0, size.width, size.height); }
    c.globalAlpha = 1;
  }
  // 이미지 보정(Retouch): 배경 + 사진 · 3D까지 그린 직후, 글자 · 로고 전 — 미리보기(QuickPreview.draw)와 같은 자리 · 같은 함수
  if (fs.retouch) retouchCanvas(c, size, fs.retouch);
  // 프레임 후처리(S6): 비네트 · 그레인 · 플래시 — 보정 다음, 글자 전. 알파는 그대로 두고(source-atop) 투명 PNG에도 같다. 미리보기(QuickPreview.draw)와 같은 함수
  if (fs.post) postCanvas(c, size, fs.post);
  for (const o of fs.overlays) paintOverlay(c, size, o, l);
  if (l.credit) paintCredit(c, size, l.credit, fs.environment.background, l.aspect);
}

/** 원작자 표기 줄: 안전영역 아래 끝 안쪽 띠에 작게 (@api/lib/media-export/render-plan creditLine) — 글자는 evaluate()가 띠 위로 올려 둔다 */
function paintCredit(c: Ctx, size: Size, credit: string, bg: MediaBackground, aspect: MediaAspect) {
  const line = creditLine(size, aspect); const dark = BACKGROUNDS[bg].dark;
  c.save(); c.globalAlpha = 1;
  c.font = `500 ${line.px}px ${FONT}`; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  // 사진 · 영상 장면 위에서도 읽히게 옅은 그림자
  c.shadowColor = dark ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.6)'; c.shadowBlur = line.px * 0.25;
  c.fillStyle = dark ? 'rgba(255,255,255,0.78)' : 'rgba(22,22,22,0.66)';
  const lines = wrapText(credit, line.maxWidth, (s) => c.measureText(s).width, 1);
  c.fillText(lines[0] ?? '', line.x, line.y);
  c.restore();
}

/** 음원 믹스 (audioMix 계획 → audioSchedule — 편집기 미리보기와 같은 일정 · 페이드 · 되풀이) + 이벤트 효과음(S8: 미리보기와 같은 audioEvents · 같은 합성기). 소리가 없으면 null — 효과음만 켜도 트랙이 생긴다 */
async function mixAudio(run: ProjectRun, l: Loaded): Promise<AudioBuffer | null> {
  const plan = projectAudioSchedule(run.snapshot, 0, (id) => l.audio.get(id)?.duration).filter((p) => l.audio.has(p.assetId));
  // 소리를 켠 영상 장면 (되풀이면 조각마다)
  const clips = videoAudioPlan(run.snapshot, (id) => l.videos.get(id)?.duration).filter((p) => l.audio.has(p.assetId));
  const sfx = audioEvents(run.snapshot, l.ctx);
  if (!plan.length && !clips.length && !sfx.length) return null;
  const rate = 48000; const ac = new OfflineAudioContext(2, Math.max(1, Math.ceil(run.seconds * rate)), rate);
  for (const p of clips) { const src = ac.createBufferSource(); src.buffer = l.audio.get(p.assetId)!; src.connect(ac.destination); src.start(p.when, p.offset, p.duration); }
  for (const p of plan) {
    const src = ac.createBufferSource(); src.buffer = l.audio.get(p.assetId)!; src.loop = p.loop;
    const g = ac.createGain(); src.connect(g).connect(ac.destination);
    for (const k of p.gains) { if (k.ramp) g.gain.linearRampToValueAtTime(k.value, k.at); else g.gain.setValueAtTime(k.value, k.at); }
    src.start(p.when, p.offset, p.duration);
  }
  if (sfx.length) scheduleSfx(ac, ac.destination, sfx, { at: 0 });
  return ac.startRendering();
}

/** 표본 프레임 하나 (품질 점검 — ./frame-check): 칠한 그림(투명 배경은 투명 그대로)과 그 프레임의 3D 캔버스(모델만, 배경 없음 — 모델 장면이 아니면 null) */
export type RenderedSample = { frame: number; pixels: ImageData; model: ImageData | null };
/**
 * 품질 점검용 저해상도 프레임 몇 장 (계획 3.4): 내보내기와 같은 loadAssets · evaluate() · paintFrame으로 그린다. 음원 · 영상은 불러오지 않는다 (영상 장면 프레임은 부르는 쪽이 빼고 준다).
 * 서버에 아무것도 보내지 않는다 — 모델 파일은 편집기 · 내보내기와 같은 /api/revisions 주소 (브라우저 캐시)
 */
export async function renderSamples(run: ProjectRun, frames: number[], size: Size, signal?: AbortSignal): Promise<RenderedSample[]> {
  const check = () => { if (signal?.aborted) throw new Cancelled(); };
  const out = canvasOf(size); const c = out.getContext('2d', { willReadFrequently: true })!;
  const model = canvasOf(size); const mc = model.getContext('2d', { willReadFrequently: true })!;
  const scratch: [HTMLCanvasElement, HTMLCanvasElement] = [canvasOf(size), canvasOf(size)];
  const l = await loadAssets(run, size, signal, new Set(['audio', 'video']));
  await loadTextFonts(run.snapshot, l.ctx, signal ? { signal } : {});
  try {
    const res: RenderedSample[] = [];
    for (const f of frames) {
      check();
      const fs = evaluate(run.snapshot, f, l.ctx); if (!fs) continue;
      const { post: _post, ...plain } = fs; void _post; // 품질 점검은 구도 · 글자 · 모델 윤곽을 본다 — 후처리(그레인 · 플래시)는 점검 결과에 영향을 주지 않는다
      await paintFrame(c, size, plain, l, run.snapshot.fps, scratch, true);
      const m = fs.kind === 'model' && fs.model?.assetId ? l.models.get(fs.model.assetId) : null;
      let alpha: ImageData | null = null;
      if (m) { mc.clearRect(0, 0, size.width, size.height); mc.drawImage(m.viewer.renderer.domElement, 0, 0, size.width, size.height); alpha = mc.getImageData(0, 0, size.width, size.height); }
      res.push({ frame: fs.frame, pixels: c.getImageData(0, 0, size.width, size.height), model: alpha });
      await breathe();
    }
    return res;
  } finally {
    release(l);
    for (const x of [out, model, ...scratch]) x.width = x.height = 0;
  }
}

/** 썸네일에 넘기는 불러온 모델 (./thumbs가 뷰어 하나를 여러 그림에 쓴다) */
export type StillModel = { loaded: LoadedModel; info: ModelInfo };
/**
 * 정지 그림 하나 (편집기 D5 썸네일 — ./thumbs): 내보내기 · 미리보기와 같은 evaluate() · paintFrame으로 canvas 크기에 그린다.
 * models = 이미 불러온 모델 (자산 id → 모델): 그 뷰어의 그리기 크기 · 카메라 비율을 canvas에 맞추고, 끝나도 닫지 않는다 (부르는 쪽이 여러 번 쓴다).
 * 사진 · 영상은 run.assets에서 불러와 그리고 닫는다. 음원은 읽지 않는다. 서버에 아무것도 보내지 않는다.
 * text: false = 글자 · 라벨은 그리지 않는다 (작은 카드 — 구도는 글자 자리를 피한 그대로)
 */
export async function paintStill(canvas: HTMLCanvasElement, run: ProjectRun, frame: number, models: ReadonlyMap<string, StillModel>, o: { signal?: AbortSignal; text?: boolean; transition?: boolean } = {}): Promise<void> {
  const signal = o.signal;
  const size = { width: canvas.width, height: canvas.height };
  const l = await loadAssets(run, size, signal, new Set(['audio', 'model']));
  await loadTextFonts(run.snapshot, l.ctx, signal ? { signal } : {});
  const scratch: [HTMLCanvasElement, HTMLCanvasElement] = [canvasOf(size), canvasOf(size)];
  try {
    for (const [id, m] of models) {
      const v = m.loaded.viewer; const host = v.renderer.domElement.parentElement;
      if (host) { host.style.width = `${size.width}px`; host.style.height = `${size.height}px`; }
      v.renderer.setPixelRatio(1); v.renderer.setSize(size.width, size.height, false);
      v.camera.aspect = size.width / size.height; v.camera.clearViewOffset(); v.camera.updateProjectionMatrix();
      l.models.set(id, m.loaded); (l.ctx.models as Record<string, ModelInfo>)[id] = m.info;
    }
    if (signal?.aborted) throw new Cancelled();
    const fs = evaluate(run.snapshot, frame, l.ctx);
    // transition: false = 들어오는 전환을 빼고 그 장면만 (Quick "Camera"의 시작 시점 그림 — 전환 0% 자리라 이전 장면만 보이지 않게)
    const shown = fs && o.transition === false ? { ...fs, transition: null } : fs;
    if (shown) await paintFrame(canvas.getContext('2d')!, size, o.text === false ? { ...shown, overlays: shown.overlays.filter((x) => x.kind !== 'text') } : shown, l, run.snapshot.fps, scratch);
  } finally {
    l.models.clear(); release(l);
    for (const x of scratch) x.width = x.height = 0;
  }
}

/**
 * Photo carousel (P3): 슬라이드마다 evaluate() → paintFrame으로 한 장씩 (미리보기와 같은 프레임) → PNG · JPG. 장마다 비트맵을 놓고 다음 장 (메모리는 한 장씩 풀린다).
 * 사진은 출력 크기에 맞춰 풀어 한꺼번에 몇 장만 들고 있다 (P0). 서버에 아무것도 보내지 않는다
 */
export async function renderCarousel(run: ProjectRun, o: { format: 'png' | 'jpg'; size: Size; canvas: HTMLCanvasElement; signal?: AbortSignal; onProgress: (p: SceneProgress) => void; onFontsFailed?: (fonts: string[]) => void }): Promise<{ slides: Blob[] }> {
  const { size, signal } = o; const check = () => { if (signal?.aborted) throw new Cancelled(); };
  const frames = run.carousel ?? []; if (!frames.length) throw new Error('This project has no scenes.');
  const keepAlpha = o.format === 'png';
  const out = o.canvas; out.width = size.width; out.height = size.height;
  const c = out.getContext('2d', { alpha: keepAlpha })!;
  const scratch: [HTMLCanvasElement, HTMLCanvasElement] = [canvasOf(size), canvasOf(size)];
  const l = await loadAssets(run, size, signal, new Set(['audio']));
  const s = run.snapshot;
  try {
    check();
    const fonts = await loadTextFonts(s, l.ctx, { signal });
    check();
    if (fonts.failed.length) o.onFontsFailed?.(fonts.failed);
    const slides: Blob[] = []; const type = o.format === 'png' ? 'image/png' : 'image/jpeg';
    for (let i = 0; i < frames.length; i++) {
      check();
      const fs = evaluate(s, frames[i]!, l.ctx);
      if (!fs) throw new Error('This project has no scenes.');
      await paintFrame(c, size, { ...fs, transition: null }, l, s.fps, scratch, keepAlpha); // 슬라이드는 한 장면의 정지 — 들어오는 전환은 쓰지 않는다
      slides.push(await new Promise<Blob>((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('The browser couldn’t make the image.'))), type, MEDIA_CONFIG.image.jpgQuality)));
      o.onProgress({ stage: 'frames', frame: i + 1, frames: frames.length });
      await breathe();
    }
    return { slides };
  } finally {
    release(l);
    for (const x of scratch) x.width = x.height = 0;
  }
}

/** 상자마다 음원 코덱 순서 — 내보내기 전 확인(capability AUDIO_CODEC_ORDER)과 같다 */
const AUDIO_CODECS: Record<'mp4' | 'webm', AudioCodec[]> = AUDIO_CODEC_ORDER;

/**
 * 프로젝트 → 파일. kind는 서버가 잡은 자리 그대로 (이미지면 still 프레임 하나, 영상이면 frames개).
 * canvas: 지금 그리는 프레임 (화면에 붙여 진행을 보인다). 영상의 형식은 이 브라우저가 만들 수 있는 첫 길 (H.264 MP4 → WebM) — 고른 형식이 안 되면 ./video와 같이 WebM
 */
export async function renderProject(run: ProjectRun, o: { kind: 'image' | 'video'; format: MediaFormat; size: Size; canvas: HTMLCanvasElement; signal?: AbortSignal; onProgress: (p: SceneProgress) => void; onFontsFailed?: (fonts: string[]) => void }):
  Promise<{ blob: Blob; format: MediaFormat; codec: string | null }> {
  const { size, signal } = o; const check = () => { if (signal?.aborted) throw new Cancelled(); };
  const keepAlpha = o.kind === 'image' && o.format === 'png';
  const out = o.canvas; out.width = size.width; out.height = size.height;
  const c = out.getContext('2d', { alpha: keepAlpha })!;
  const scratch: [HTMLCanvasElement, HTMLCanvasElement] = [canvasOf(size), canvasOf(size)];
  const l = await loadAssets(run, size, signal);
  const s = run.snapshot; const sfps = s.fps;
  const frameAt = (projectFrame: number) => evaluate(s, projectFrame, l.ctx);
  try {
    check();
    // 쓰는 글꼴(고른 글꼴 · 글자 조각)을 다 불러온 뒤에 그린다 — 캔버스는 안 불러온 글꼴을 조용히 대체 글꼴로 그려서, 기다리지 않으면 미리보기와 다른 프레임이 나온다.
    // 오래 걸리면(TEXT_FONT_LOAD) 대체 글꼴로 그리고 알린다 (onFontsFailed)
    const fonts = await loadTextFonts(s, l.ctx, { signal });
    check();
    if (fonts.failed.length) o.onFontsFailed?.(fonts.failed);
    if (o.kind === 'image') {
      o.onProgress({ stage: 'frames', frame: 0, frames: 1 });
      const fs = frameAt(stillFrame(s, run.still));
      if (!fs) throw new Error('This project has no scenes.');
      await paintFrame(c, size, fs, l, sfps, scratch, keepAlpha);
      o.onProgress({ stage: 'frames', frame: 1, frames: 1 });
      const type = o.format === 'png' ? 'image/png' : 'image/jpeg';
      const blob = await new Promise<Blob>((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('The browser couldn’t make the image.'))), type, 0.92));
      return { blob, format: o.format, codec: null };
    }
    const path: VideoPath | null = await videoPath(size);
    if (!path || path.codec === 'recorder') throw new Error('UNSUPPORTED_CODEC: This browser can’t make videos. Try a recent Chrome, Edge or Safari, or make an image instead.');
    // 고른 형식이 WebM이면 WebM 길을 먼저 (MP4만 될 때는 MP4로 — finishJob이 실제 형식을 받는다)
    const webm = o.format === 'webm' && path.format === 'mp4' ? await videoPath(size, 'webm') : null;
    const want = webm && webm.codec !== 'recorder' ? webm : path;
    o.onProgress({ stage: 'frames', frame: 0, frames: run.frames, format: want.format });
    const audio = await mixAudio(run, l);
    const output = new Output({ format: want.format === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(), target: new BufferTarget() });
    const source = new CanvasSource(out, { codec: want.codec as VideoCodec, bitrate: QUALITY_HIGH, keyFrameInterval: 2 });
    output.addVideoTrack(source, { frameRate: run.fps });
    let audioSource: AudioBufferSource | null = null;
    if (audio) {
      let codec: AudioCodec | null = null;
      for (const a of AUDIO_CODECS[want.format]) if (await canEncodeAudio(a, { numberOfChannels: 2, sampleRate: 48000 }).catch(() => false)) { codec = a; break; }
      // 음원을 넣을 수 없으면 소리 없는 파일을 몰래 만들지 않는다 — 실패로 알린다
      if (!codec) throw new Error('UNSUPPORTED_CODEC: This browser can’t add the music to the video.');
      audioSource = new AudioBufferSource({ codec, quality: QUALITY_HIGH });
      output.addAudioTrack(audioSource);
    }
    await output.start();
    try {
      let rest = performance.now();
      for (let i = 0; i < run.frames; i++) {
        check();
        const fs = frameAt(sourceFrame(i, s, run.fps));
        if (!fs) throw new Error('This project has no scenes.');
        await paintFrame(c, size, fs, l, sfps, scratch);
        await source.add(i / run.fps, 1 / run.fps);
        o.onProgress({ stage: 'frames', frame: i + 1, frames: run.frames, format: want.format });
        if (performance.now() - rest > 32) { await breathe(); rest = performance.now(); }
      }
      check();
      if (audioSource && audio) await audioSource.add(audio);
      o.onProgress({ stage: 'encoding', frame: run.frames, frames: run.frames, format: want.format });
      await output.finalize();
    } catch (e) { await output.cancel().catch(() => undefined); throw e; }
    const type = want.format === 'mp4' ? 'video/mp4' : 'video/webm';
    return { blob: new Blob([output.target.buffer!], { type }), format: want.format, codec: want.codec };
  } finally {
    release(l);
    for (const x of scratch) x.width = x.height = 0;
  }
}

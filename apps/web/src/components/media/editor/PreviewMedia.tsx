// 미리보기의 사진 · 영상 장면 (ML-004 · N4.5d): fit/fill과 느린 확대는 evaluate()의 media 상태 그대로.
// 영상은 HTML video 요소를 재생 헤드가 끈다 — 멈춰 있거나 스크럽하면 evaluate가 정한 원본 시각으로 정확히 옮기고(currentTime),
// 재생 중에는 요소가 스스로 돌되 0.25초 넘게 어긋나면(되풀이로 처음으로 돌아갈 때 등) 다시 맞춘다. 멈춤(hold)이면 마지막 화면에서 세운다.
// 소리는 재생 중 · 소리를 켠 장면에서만 (편집하면서 스크럽할 때는 늘 조용하다)
import { Box } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { ProjectAsset } from '@api/lib/media-projects';
import type { MediaState } from '@api/lib/media-scene';
import { mediaRect } from '@api/lib/media-export/render-plan';
import { cropPixels, photoLight } from '@api/lib/media-scene/photo-edit';
import { P2_CONFIG } from '@api/lib/media-physical-p2-config';
import { useT } from '@/lib/i18n';

/** evaluate의 mediaFrames: 영상 자산 id → 원본 길이 (프로젝트 fps의 프레임). 길이를 모르는 영상은 빠진다 */
export function mediaFramesOf(assets: Pick<ProjectAsset, 'id' | 'kind' | 'durationS'>[], fps: number): Record<string, number> {
  return Object.fromEntries(assets.filter((a) => a.kind === 'video' && a.durationS && a.durationS > 0).map((a) => [a.id, a.durationS! * fps]));
}

/**
 * aspect = 영상 칸의 가로 / 세로. 초점(focus) · 사진 전체에서 시작(fromFit)이 있는 장면은 내보내기와 같은 mediaRect로 자리를 정해 퍼센트로 놓는다
 * (사진 크기는 불러온 뒤에 안다 — 그 전에는 예전 방식). 없는 장면은 예전 CSS 확대 그대로
 */
export function PreviewMedia({ media, asset, playing, fps, aspect }: { media: MediaState | null; asset: Pick<ProjectAsset, 'url' | 'poster' | 'kind'> | null; playing: boolean; fps: number; aspect: number }) {
  const t = useT();
  const url = asset?.url ?? null;
  const [dims, setDims] = useState<{ id: string | null; w: number; h: number } | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  // 그림이 이미 불러와진 채 그려지면(캐시 · 하이드레이션 앞) load 이벤트가 오지 않는다 — url이 바뀔 때마다 직접 본다
  useEffect(() => { const el = imgRef.current; if (el && el.complete && el.naturalWidth > 0) setDims({ id: url, w: el.naturalWidth, h: el.naturalHeight }); }, [url]);
  const known = dims && dims.id === (url ?? null) ? dims : null;
  // 그릴 칸(Scene.mediaBox — 슬라이드의 글자 아래 사진 칸)이 있으면 그 상자 안에서 놓고 칸 밖은 자른다. 칸 안 단위: 높이 1, 폭 box.w × aspect / box.h (내보내기의 mediaBoxRect와 같은 칸)
  const box = media?.box;
  const dst = box ? { x: 0, y: 0, w: (box.w * aspect) / box.h, h: 1 } : { x: 0, y: 0, w: aspect, h: 1 };
  const crop = media?.crop; const light = photoLight(media?.brightness);
  const edited = !!crop || !!light;
  const cut = known && crop ? cropPixels({ width: known.w, height: known.h }, crop) : null;
  const placed = media && (media.focus || media.fromFit !== undefined || box || edited) && known ? mediaRect(cut ? { width: cut.w, height: cut.h } : { width: known.w, height: known.h }, dst, media) : null;
  const frame: CSSProperties | null = placed ? { left: `${(placed.x / dst.w) * 100}%`, top: `${placed.y * 100}%`, width: `${(placed.w / dst.w) * 100}%`, height: `${placed.h * 100}%` } : null;
  // 자른 사진: 자리(frame)만큼의 창 안에 원본을 키워 놓는다. 밝기는 그 위의 한 겹 (캔버스의 photoLight와 같은 계산)
  const style: CSSProperties = placed && crop
    ? { inset: 'auto', left: `${(-crop.x / crop.w) * 100}%`, top: `${(-crop.y / crop.h) * 100}%`, width: `${100 / crop.w}%`, height: `${100 / crop.h}%`, maxWidth: 'none', maxHeight: 'none', objectFit: 'fill' }
    : placed
    ? { inset: 'auto', left: `${(placed.x / dst.w) * 100}%`, top: `${placed.y * 100}%`, width: `${(placed.w / dst.w) * 100}%`, height: `${placed.h * 100}%`, maxWidth: 'none', maxHeight: 'none', objectFit: 'fill' }
    : { transform: `scale(${media?.zoom ?? 1})`, objectFit: media?.fit === 'fit' ? 'contain' : 'cover' };
  if (!url || !media) return <span className="lf-mle-preview__empty"><Box size={22} aria-hidden />{t('No photo or video in this scene')}</span>;
  const inBox = (el: ReactNode) => (box ? <span className="lf-mle-preview__mbox" style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }} data-testid="preview-media-box">{el}</span> : el);
  if (asset?.kind === 'video' && media.video) return inBox(<PreviewVideo src={url} poster={asset.poster ?? null} seconds={media.video.seconds} muted={media.video.muted} rate={media.video.rate ?? 1} playing={playing} fps={fps} style={style} onSize={(w, h) => setDims({ id: url, w, h })} />);
  const img = <img ref={imgRef} src={url} alt="" className="lf-mle-preview__media" style={style} onLoad={(e) => setDims({ id: url, w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />;
  if (!edited || !frame) return inBox(img);
  return inBox(<>
    {crop ? <span style={{ position: 'absolute', overflow: 'hidden', ...frame }} data-testid="preview-media-crop">{img}</span> : img}
    {light && <span aria-hidden style={{ position: 'absolute', ...frame, background: light.color, mixBlendMode: light.blend }} data-testid="preview-media-light" />}
  </>);
}

/**
 * 배속(rate): 브라우저가 소리 없이도 매끄럽게 되는 범위(P2_CONFIG.speed.nativePlayback)면 playbackRate로 돌리고,
 * 그 밖(아주 빠르거나 느림)이면 재생 헤드가 가리키는 원본 시각으로 프레임마다 옮긴다 (내보내기와 같은 시각 — 소리는 배속이 1이 아니면 늘 꺼져 있다)
 */
function PreviewVideo({ src, poster, seconds, muted, rate, playing, fps, style, onSize }: { src: string; poster: string | null; seconds: number; muted: boolean; rate: number; playing: boolean; fps: number; style: CSSProperties; onSize: (w: number, h: number) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const last = useRef(seconds);
  useEffect(() => {
    const v = ref.current; if (!v) return;
    const advancing = seconds !== last.current; last.current = seconds;
    const native = rate >= P2_CONFIG.speed.nativePlayback.min && rate <= P2_CONFIG.speed.nativePlayback.max;
    v.muted = muted || !playing || rate !== 1;
    if (v.playbackRate !== (native ? rate : 1)) v.playbackRate = native ? rate : 1;
    const off = Math.abs(v.currentTime - seconds);
    if (!playing || !advancing || !native) {
      if (!v.paused) v.pause();
      if (off > 1 / (2 * fps) && !v.seeking) v.currentTime = seconds; // 이미 옮기는 중이면 다시 정하지 않는다 (밖의 배속에서 버벅이지 않게)
      return;
    }
    if (off > 0.25 * Math.max(1, rate) && !v.seeking) v.currentTime = seconds;
    if (v.paused) void v.play().catch(() => undefined);
  }, [seconds, muted, rate, playing, fps]);
  useEffect(() => { const v = ref.current; if (v && v.readyState >= 1 && v.videoWidth > 0) onSize(v.videoWidth, v.videoHeight); }, [src]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { const v = ref.current; if (v) v.pause(); }, []);
  return <video ref={ref} src={src} poster={poster ?? undefined} className="lf-mle-preview__media" style={style} muted playsInline preload="auto" aria-hidden data-testid="preview-video"
    onSeeked={(e) => { const v = e.currentTarget; if (v.paused && Math.abs(v.currentTime - last.current) > 1 / (2 * fps)) v.currentTime = last.current; }} // 옮기는 중에 온 새 시각은 다 옮긴 뒤에 맞춘다
    onLoadedData={(e) => { const v = e.currentTarget; v.currentTime = last.current; if (v.videoWidth > 0) onSize(v.videoWidth, v.videoHeight); }} />;
}

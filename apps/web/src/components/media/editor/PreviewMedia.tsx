// 미리보기의 사진 · 영상 장면 (ML-004 · N4.5d): fit/fill과 느린 확대는 evaluate()의 media 상태 그대로.
// 영상은 HTML video 요소를 재생 헤드가 끈다 — 멈춰 있거나 스크럽하면 evaluate가 정한 원본 시각으로 정확히 옮기고(currentTime),
// 재생 중에는 요소가 스스로 돌되 0.25초 넘게 어긋나면(되풀이로 처음으로 돌아갈 때 등) 다시 맞춘다. 멈춤(hold)이면 마지막 화면에서 세운다.
// 소리는 재생 중 · 소리를 켠 장면에서만 (편집하면서 스크럽할 때는 늘 조용하다)
import { Box } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ProjectAsset } from '@api/lib/media-projects';
import type { MediaState } from '@api/lib/media-scene';
import { useT } from '@/lib/i18n';

/** evaluate의 mediaFrames: 영상 자산 id → 원본 길이 (프로젝트 fps의 프레임). 길이를 모르는 영상은 빠진다 */
export function mediaFramesOf(assets: Pick<ProjectAsset, 'id' | 'kind' | 'durationS'>[], fps: number): Record<string, number> {
  return Object.fromEntries(assets.filter((a) => a.kind === 'video' && a.durationS && a.durationS > 0).map((a) => [a.id, a.durationS! * fps]));
}

export function PreviewMedia({ media, asset, playing, fps }: { media: MediaState | null; asset: Pick<ProjectAsset, 'url' | 'poster' | 'kind'> | null; playing: boolean; fps: number }) {
  const t = useT();
  const url = asset?.url ?? null;
  const style = { transform: `scale(${media?.zoom ?? 1})`, objectFit: media?.fit === 'fit' ? 'contain' as const : 'cover' as const };
  if (!url || !media) return <span className="lf-mle-preview__empty"><Box size={22} aria-hidden />{t('No photo or video in this scene')}</span>;
  if (asset?.kind === 'video' && media.video) return <PreviewVideo src={url} poster={asset.poster ?? null} seconds={media.video.seconds} muted={media.video.muted} playing={playing} fps={fps} style={style} />;
  return <img src={url} alt="" className="lf-mle-preview__media" style={style} />;
}

function PreviewVideo({ src, poster, seconds, muted, playing, fps, style }: { src: string; poster: string | null; seconds: number; muted: boolean; playing: boolean; fps: number; style: React.CSSProperties }) {
  const ref = useRef<HTMLVideoElement>(null);
  const last = useRef(seconds);
  useEffect(() => {
    const v = ref.current; if (!v) return;
    const advancing = seconds !== last.current; last.current = seconds;
    v.muted = muted || !playing;
    const off = Math.abs(v.currentTime - seconds);
    if (!playing || !advancing) {
      if (!v.paused) v.pause();
      if (off > 1 / (2 * fps)) v.currentTime = seconds;
      return;
    }
    if (off > 0.25) v.currentTime = seconds;
    if (v.paused) void v.play().catch(() => undefined);
  }, [seconds, muted, playing, fps]);
  useEffect(() => () => { const v = ref.current; if (v) v.pause(); }, []);
  return <video ref={ref} src={src} poster={poster ?? undefined} className="lf-mle-preview__media" style={style} muted playsInline preload="auto" aria-hidden data-testid="preview-video"
    onLoadedData={(e) => { e.currentTarget.currentTime = last.current; }} />;
}

// 음악 클립 안의 파형 (Fine-tune 슬라이스 D · FT-D04): 클립이 파일의 어느 구간을 어떻게 틀지(시작점 · 길이 · 되풀이)대로 봉우리를 그린다 — 점이나 선 없이도 "어디서 컷을 칠지"가 보인다.
// 그리기만 한다 (그림이므로 스크린리더에는 숨기고, 클립의 이름이 말한다). 색은 CSS color
import { useEffect, useRef } from 'react';
import { peakIndexAt, type Peaks } from '@api/lib/media-scene';

const BAR = 2; const GAP = 1;
/** 그림 한 장의 가로 픽셀 한도 (아주 크게 늘려도 캔버스가 터지지 않게 — 넘으면 CSS로 늘린다) */
const MAX_PX = 8192;

export function Waveform({ peaks, clip, width, height }: { peaks: Peaks; clip: { inS: number; durS: number; loop: boolean }; width: number; height: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const dpr = typeof devicePixelRatio === 'number' ? Math.min(2, devicePixelRatio) : 1;
  const px = Math.max(1, Math.min(MAX_PX, Math.round(width * dpr)));
  useEffect(() => {
    const el = ref.current; const c = el?.getContext('2d'); if (!el || !c) return;
    c.clearRect(0, 0, el.width, el.height);
    c.fillStyle = getComputedStyle(el).color || '#fff';
    const unit = (BAR + GAP) * dpr * (px / (width * dpr)); const cols = Math.max(1, Math.floor(px / unit));
    const mid = el.height / 2;
    for (let i = 0; i < cols; i++) {
      const k = peakIndexAt(peaks, i, cols, clip);
      // 그릴 수 없는 곳(파일이 끝난 뒤 · 분석하지 않은 뒷부분)은 가는 점선
      const h = k === null ? 1 : Math.max(1.5 * dpr, peaks.peaks[k]! * (el.height - 8 * dpr));
      c.fillRect(Math.round(i * unit), mid - h / 2, Math.max(1, BAR * dpr), h);
    }
  }, [peaks, clip.inS, clip.durS, clip.loop, px, width, height, dpr]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} className="lf-ftw-wave" width={px} height={Math.round(height * dpr)} style={{ width, height }} aria-hidden />;
}

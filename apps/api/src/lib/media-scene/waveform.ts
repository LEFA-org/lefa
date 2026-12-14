// 음악 줄의 파형 (Fine-tune 슬라이스 D — 보여 주기만 한다, 내보내기에 영향 없음). 순수: 풀어 둔 소리(채널별 샘플)에서 봉우리 n개를 구하고, 클립 한 칸(픽셀)이 어느 봉우리를 보는지 정한다.
// 웹의 E/waveform.ts가 loadAudio가 이미 푼 소리에서 한 번 계산해 파일마다 메모리에만 둔다 (저장하지 않는다 — 설계 §7-4)
import { WAVEFORM_CONFIG } from '../media-ft-audio-config';

export type Peaks = {
  /** 0..1 — 구간마다 가장 큰 소리 (채널 중 가장 큰 쪽), 가장 큰 봉우리가 1이 되게 맞춘 값 */
  peaks: number[];
  /** 봉우리가 덮는 파일 앞부분 (초) — 아주 긴 파일은 앞 maxSeconds만 */
  analysedSeconds: number;
  /** 파일 전체 길이 (초) */
  fileSeconds: number;
  /** 소리가 거의 없다 (모두 0) — 그릴 수는 있어도 평평하다 */
  silent: boolean;
};

/** 채널별 샘플 → 봉우리. sampleRate · length는 풀어 둔 소리(AudioBuffer)의 값 */
export function peaksOf(channels: ArrayLike<number>[], sampleRate: number, o: { count?: number; maxSeconds?: number } = {}): Peaks | null {
  const length = channels[0]?.length ?? 0;
  if (!length || !(sampleRate > 0)) return null;
  const count = Math.max(1, o.count ?? WAVEFORM_CONFIG.peaks);
  const fileSeconds = length / sampleRate;
  const use = Math.min(length, Math.floor((o.maxSeconds ?? WAVEFORM_CONFIG.maxSeconds) * sampleRate));
  const peaks = new Array<number>(count).fill(0);
  let top = 0;
  for (let i = 0; i < count; i++) {
    const a = Math.floor((i * use) / count), b = Math.max(a + 1, Math.floor(((i + 1) * use) / count));
    let m = 0;
    for (const ch of channels) for (let k = a; k < b; k++) { const v = Math.abs(ch[k] ?? 0); if (v > m) m = v; }
    peaks[i] = m; if (m > top) top = m;
  }
  if (top > 1e-6) for (let i = 0; i < count; i++) peaks[i] = peaks[i]! / top;
  return { peaks, analysedSeconds: use / sampleRate, fileSeconds, silent: top <= 1e-6 };
}

/**
 * 클립의 칸 x(0..cols-1)가 가리키는 봉우리 순번 (그릴 수 없는 곳은 null): 클립은 파일의 inS초부터 durS초 동안, 되풀이하면 파일 끝에서 처음으로, 아니면 파일 끝에서 조용하다.
 * audioSchedule의 되풀이와 같은 접기 (offset % fileS)
 */
export function peakIndexAt(p: Pick<Peaks, 'peaks' | 'analysedSeconds' | 'fileSeconds'>, col: number, cols: number, clip: { inS: number; durS: number; loop: boolean }): number | null {
  const t = clip.inS + ((col + 0.5) / cols) * clip.durS;
  const at = clip.loop ? t % p.fileSeconds : t;
  if (at >= p.fileSeconds || at >= p.analysedSeconds) return null;
  return Math.min(p.peaks.length - 1, Math.floor((at / p.analysedSeconds) * p.peaks.length));
}

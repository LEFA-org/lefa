// 음원 비트 찾기 (ML-109) — 브라우저에서: 미리보기와 같은 Web Audio로 파일을 풀고, 앞 BEAT_CONFIG.analyseSeconds초를 모노로 모아 순수 beatSteps에 넘긴다.
// 화면이 멈추지 않게 조금씩(한 번에 ~12ms) 돌리고 진행률을 알린다. 시간 예산을 넘기면 멈춘다 (반쯤 찾은 결과는 쓰지 않는다). 서버로 소리를 보내지 않는다
import { beatSteps } from '@api/lib/media-scene/beat-detect';
import { BEAT_CONFIG, type AudioBeats } from '@api/lib/media-scene/beats';
import { loadAudio } from '@/components/media/editor/usePreviewAudio';

export type BeatOutcome = { ok: true; beats: AudioBeats } | { ok: false; reason: 'unreadable' | 'no-beat' | 'too-slow' | 'cancelled' };

const SLICE_MS = 12;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

export async function findBeats(url: string, onProgress: (fraction: number) => void, cancelled: () => boolean): Promise<BeatOutcome> {
  const started = performance.now();
  const buffer = await loadAudio(url);
  if (!buffer || !buffer.length) return { ok: false, reason: 'unreadable' };
  if (cancelled()) return { ok: false, reason: 'cancelled' };
  const rate = buffer.sampleRate;
  const n = Math.min(buffer.length, Math.floor(BEAT_CONFIG.analyseSeconds * rate));
  const mono = new Float32Array(n);
  for (let c = 0; c < buffer.numberOfChannels; c++) { const d = buffer.getChannelData(c); for (let i = 0; i < n; i++) mono[i]! += d[i]! / buffer.numberOfChannels; }
  const steps = beatSteps(mono, rate, { minBpm: BEAT_CONFIG.minBpm, maxBpm: BEAT_CONFIG.maxBpm });
  for (;;) {
    const slice = performance.now();
    let r = steps.next();
    while (!r.done && performance.now() - slice < SLICE_MS) r = steps.next();
    if (r.done) {
      if (!r.value) return { ok: false, reason: 'no-beat' };
      return { ok: true, beats: { v: 1, bpm: r.value.bpm, beats: r.value.beats, analysedSeconds: round3(n / rate), fileSeconds: round3(buffer.duration) } };
    }
    onProgress(r.value);
    await new Promise((res) => setTimeout(res, 0));
    if (cancelled()) return { ok: false, reason: 'cancelled' };
    if (performance.now() - started > BEAT_CONFIG.budgetMs) return { ok: false, reason: 'too-slow' };
  }
}

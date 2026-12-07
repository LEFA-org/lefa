// 음원 비트 찾기 (ML-109): 순수 · 결정적 — 같은 소리를 넣으면 언제나 같은 박자와 비트가 나온다. 서버 처리 없음 (브라우저가 Web Audio로 푼 소리를 넘긴다).
// 단계: 줄여 뽑기(약 11 kHz) → 스펙트럼 변화(onset 세기) → 박자 고르기(규칙적인 격자가 onset을 가장 잘 설명하는 주기) → 동적 계획법으로 비트 잇기 → 소리 안에서 비트 시각 다듬기.
// 제너레이터라 부르는 쪽이 단계 사이에서 진행률을 보이고 시간 예산을 볼 수 있다 (예산을 넘기면 결과 없이 멈춘다 — 반쯤 찾은 결과는 쓰지 않는다)

export type BeatDetectOptions = { minBpm: number; maxBpm: number };
/** bpm은 소수 한 자리, beats는 초 (소수 셋째 자리, 오름차순) */
export type BeatResult = { bpm: number; beats: number[] };

const TARGET_RATE = 11025;
const FFT_SIZE = 512;
const HOP_SECONDS = 0.01;
/** 박자 후보의 선호 (120 BPM 가운데, 옥타브 단위 폭) — 두 배 · 절반 박자 사이에서 고를 때만 조금 기운다 */
const PRIOR_CENTER_BPM = 120;
const PRIOR_OCTAVES = 1.5;
/** 비트 사이 간격이 박자와 다를 때의 벌점 (librosa tightness와 같은 뜻) */
const TIGHTNESS = 100;

// ── FFT (radix-2, 크기 FFT_SIZE 하나만) ──
let fftTables: { rev: Uint16Array; cos: Float64Array; sin: Float64Array } | null = null;
function tables() {
  if (fftTables) return fftTables;
  const n = FFT_SIZE; const bits = Math.log2(n);
  const rev = new Uint16Array(n);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  const cos = new Float64Array(n / 2); const sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((-2 * Math.PI * i) / n); sin[i] = Math.sin((-2 * Math.PI * i) / n); }
  return (fftTables = { rev, cos, sin });
}
function fft(re: Float64Array, im: Float64Array) {
  const { rev, cos, sin } = tables(); const n = re.length;
  for (let i = 0; i < n; i++) { const j = rev[i]!; if (j > i) { let t = re[i]!; re[i] = re[j]!; re[j] = t; t = im[i]!; im[i] = im[j]!; im[j] = t; } }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1; const step = n / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const wr = cos[k * step]!, wi = sin[k * step]!;
        const a = start + k, b = a + half;
        const tr = re[b]! * wr - im[b]! * wi, ti = re[b]! * wi + im[b]! * wr;
        re[b] = re[a]! - tr; im[b] = im[a]! - ti; re[a] = re[a]! + tr; im[a] = im[a]! + ti;
      }
    }
  }
}

/** 배열의 소수 위치 값 (선형 보간, 밖은 0) */
const at = (a: Float64Array, x: number) => {
  const i = Math.floor(x); if (i < 0 || i >= a.length - 1) return 0;
  const f = x - i; return a[i]! * (1 - f) + a[i + 1]! * f;
};

/**
 * 비트 찾기. samples = 모노 소리 (-1..1), sampleRate = Hz. 진행률(0..1)을 내놓다가 끝에 결과를 돌려준다.
 * 2초보다 짧거나 거의 조용하면 null (비트를 지어내지 않는다)
 */
export function* beatSteps(samples: Float32Array, sampleRate: number, o: BeatDetectOptions): Generator<number, BeatResult | null> {
  // 1. 줄여 뽑기 (평균) + 크기 맞추기 — 소리 크기와 표본율이 결과를 바꾸지 않게
  const m = Math.max(1, Math.floor(sampleRate / TARGET_RATE)); const rate = sampleRate / m;
  const len = Math.floor(samples.length / m);
  if (len < rate * 2) return null;
  const x = new Float64Array(len);
  let peak = 0;
  for (let i = 0; i < len; i++) { let s = 0; for (let j = 0; j < m; j++) s += samples[i * m + j]!; x[i] = s / m; peak = Math.max(peak, Math.abs(x[i]!)); }
  if (peak < 1e-4) return null;
  for (let i = 0; i < len; i++) x[i] = x[i]! / peak;

  // 2. onset 세기: 로그 스펙트럼이 커진 만큼의 합 (spectral flux)
  const hop = Math.max(1, Math.round(rate * HOP_SECONDS)); const envRate = rate / hop;
  const frames = Math.floor((len - FFT_SIZE) / hop) + 1;
  if (frames < 8) return null;
  const win = new Float64Array(FFT_SIZE); for (let i = 0; i < FFT_SIZE; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT_SIZE);
  const bins = FFT_SIZE / 2;
  let prev = new Float64Array(bins); let cur = new Float64Array(bins);
  const re = new Float64Array(FFT_SIZE); const im = new Float64Array(FFT_SIZE);
  const flux = new Float64Array(frames); const energy = new Float64Array(frames);
  for (let t = 0; t < frames; t++) {
    const off = t * hop; let e = 0;
    for (let i = 0; i < FFT_SIZE; i++) { const v = x[off + i]!; re[i] = v * win[i]!; im[i] = 0; if (i < hop) e += v * v; }
    energy[t] = Math.sqrt(e / hop);
    fft(re, im);
    let f = 0;
    for (let k = 1; k <= bins; k++) {
      const v = Math.log1p(100 * Math.hypot(re[k % FFT_SIZE]!, im[k % FFT_SIZE]!)); cur[k - 1] = v;
      if (t > 0 && v > prev[k - 1]!) f += v - prev[k - 1]!;
    }
    flux[t] = f;
    const swap = prev; prev = cur; cur = swap;
    if (t % 256 === 255) yield 0.6 * (t / frames);
  }

  // 3. 가까운 평균을 빼고(느린 변화 지우기) 음수는 0, 살짝 부드럽게, 표준편차로 나눈다
  const half = Math.max(1, Math.round(envRate * 0.15));
  const csum = new Float64Array(frames + 1); for (let t = 0; t < frames; t++) csum[t + 1] = csum[t]! + flux[t]!;
  const hp = new Float64Array(frames);
  for (let t = 0; t < frames; t++) { const a = Math.max(0, t - half), b = Math.min(frames, t + half + 1); hp[t] = Math.max(0, flux[t]! - (csum[b]! - csum[a]!) / (b - a)); }
  const env = new Float64Array(frames); const K = [1, 4, 6, 4, 1];
  for (let t = 0; t < frames; t++) { let s = 0, w = 0; for (let j = -2; j <= 2; j++) { const u = t + j; if (u >= 0 && u < frames) { s += hp[u]! * K[j + 2]!; w += K[j + 2]!; } } env[t] = s / w; }
  let mean = 0; for (let t = 0; t < frames; t++) mean += env[t]!; mean /= frames;
  let sd = 0; for (let t = 0; t < frames; t++) sd += (env[t]! - mean) ** 2; sd = Math.sqrt(sd / frames);
  if (sd < 1e-9) return null;
  for (let t = 0; t < frames; t++) env[t] = env[t]! / sd;
  yield 0.62;

  // 4. 박자: 주기 P의 격자 위 onset 평균 - 격자 사이(반 박자) 평균이 가장 큰 것. 두 배 · 절반 박자는 사이 값이 벌점이 되어 갈린다
  const periodScore = (bpm: number) => {
    const P = (60 / bpm) * envRate; let best = -Infinity;
    for (let phase = 0; phase < Math.ceil(P); phase++) {
      let on = 0, offv = 0, n = 0;
      for (let p = phase; p + P / 2 < frames - 1; p += P) { on += at(env, p); offv += at(env, p + P / 2); n++; }
      if (n < 2) continue;
      best = Math.max(best, (on - offv) / n);
    }
    const prior = Math.exp(-0.5 * (Math.log2(bpm / PRIOR_CENTER_BPM) / PRIOR_OCTAVES) ** 2);
    return best * prior;
  };
  let bestBpm = o.minBpm, bestScore = -Infinity;
  const steps = Math.round((o.maxBpm - o.minBpm) / 0.5);
  for (let i = 0; i <= steps; i++) {
    const bpm = o.minBpm + i * 0.5; const s = periodScore(bpm);
    if (s > bestScore) { bestScore = s; bestBpm = bpm; }
    if (i % 40 === 39) yield 0.62 + 0.28 * (i / steps);
  }
  // 0.05 BPM 단위로 다듬기
  const coarse = bestBpm;
  for (let b = Math.max(o.minBpm, coarse - 0.5); b <= Math.min(o.maxBpm, coarse + 0.5) + 1e-9; b += 0.05) {
    const bpm = Math.round(b * 100) / 100; const s = periodScore(bpm);
    if (s > bestScore) { bestScore = s; bestBpm = bpm; }
  }
  if (!(bestScore > 0)) return null;
  yield 0.92;

  // 5. 비트 잇기 (Ellis 2007): score[t] = env[t] + max(score[τ] - tightness·log((t-τ)/P)²), τ ∈ [t-2P, t-P/2]
  const P = (60 / bestBpm) * envRate;
  const score = new Float64Array(frames); const back = new Int32Array(frames).fill(-1);
  const lo = Math.round(2 * P), hi = Math.max(1, Math.round(P / 2));
  for (let t = 0; t < frames; t++) {
    let best = 0, from = -1;
    for (let tau = Math.max(0, t - lo); tau <= t - hi; tau++) {
      const v = score[tau]! - TIGHTNESS * Math.log((t - tau) / P) ** 2;
      if (from < 0 || v > best) { best = v; from = tau; }
    }
    score[t] = env[t]! + (from >= 0 && best > 0 ? best : 0); back[t] = from >= 0 && best > 0 ? from : -1;
  }
  let end = frames - 1;
  for (let t = Math.max(0, frames - Math.ceil(P)); t < frames; t++) if (score[t]! > score[end]!) end = t;
  const picked: number[] = [];
  for (let t = end; t >= 0; t = back[t]!) picked.push(t);
  picked.reverse();

  // 6. 조용한 앞 · 뒤의 비트는 뺀다
  let rms = 0; for (let t = 0; t < frames; t++) rms += energy[t]! ** 2; rms = Math.sqrt(rms / frames);
  let first = 0; while (first < frames && energy[first]! < 0.1 * rms) first++;
  let last = frames - 1; while (last > 0 && energy[last]! < 0.1 * rms) last--;
  const kept = picked.filter((t) => t >= first - P / 2 && t <= last + P / 2);

  // 7. 비트 시각 다듬기: 거친 시각 근처에서 짧은 에너지가 가장 크게 뛰는 곳 (onset의 시작)
  const block = Math.max(4, Math.round(rate * 0.003));
  const reach = Math.min(Math.round(rate * 0.06), Math.round((0.3 * P * hop)));
  const blockEnergy = (s: number) => { let e = 0; for (let i = s; i < s + block; i++) { const v = i >= 0 && i < len ? x[i]! : 0; e += v * v; } return e; };
  const beats: number[] = [];
  for (const t of kept) {
    const centre = t * hop + FFT_SIZE / 2;
    let bestAt = centre, bestJump = 0;
    for (let s = Math.max(block * 3, centre - reach); s <= Math.min(len - block, centre + reach); s += Math.max(1, block >> 1)) {
      const before = (blockEnergy(s - block) + blockEnergy(s - 2 * block) + blockEnergy(s - 3 * block)) / 3;
      const jump = blockEnergy(s) - before;
      if (jump > bestJump) { bestJump = jump; bestAt = s; }
    }
    const sec = Math.round((bestAt / rate) * 1000) / 1000;
    if (!beats.length || sec > beats[beats.length - 1]!) beats.push(sec);
  }
  yield 1;
  return beats.length >= 2 ? { bpm: Math.round(bestBpm * 10) / 10, beats } : null;
}

/** 끝까지 한 번에 (테스트 · 예산 없는 곳) */
export function detectBeats(samples: Float32Array, sampleRate: number, o: BeatDetectOptions): BeatResult | null {
  const g = beatSteps(samples, sampleRate, o);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

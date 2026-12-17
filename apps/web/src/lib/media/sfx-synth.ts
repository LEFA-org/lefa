// 이벤트 효과음 합성기 (S8): audioEvents(일정)를 Web Audio로 소리로 만든다. 샘플 파일 없이 잡음 · 사인 · 필터로만 (계약 9장).
// 미리보기(AudioContext)와 내보내기(OfflineAudioContext)가 같은 scheduleSfx를 부른다 — 같은 일정 · 같은 파라미터(./sfx-params voiceOf) = 같은 소리.
// 맨 끝에 눌러 주는 곡선(softClipCurve)이 있어 합성 소리만으로는 −1 dBFS(ceiling)를 넘지 않는다. 브라우저 전용
import type { AudioEvent } from '@api/lib/media-scene/audio-events';
import { SFX_SYNTH as C } from './sfx-config';
import { noiseSamples, softClipCurve, voiceOf, type Voice } from './sfx-params';

export type SfxHandle = { stop(): void };
const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();
function noiseBuffer(ac: BaseAudioContext): AudioBuffer {
  let b = noiseCache.get(ac);
  if (!b) { const n = Math.ceil(C.noiseSeconds * ac.sampleRate); b = ac.createBuffer(1, n, ac.sampleRate); b.copyToChannel(noiseSamples(n), 0); noiseCache.set(ac, b); }
  return b;
}

/** 감쇠 곡선: t0에 level로 짧게 올라가(attack) decayS 동안 거의 0까지 지수로 내려간다 */
function decay(g: GainNode, t0: number, level: number, decayS: number, attackS = 0.0006) {
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(Math.max(0.0001, level), t0 + attackS);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + attackS + Math.max(0.004, decayS));
}

/** 소리 하나를 t0(ac 시각)에 울린다. 만든 소리 원천(stop용)을 돌려준다 */
function play(ac: BaseAudioContext, bus: AudioNode, v: Voice, t0: number, sources: AudioScheduledSourceNode[]) {
  const out = ac.createGain(); out.gain.value = v.gain;
  const pan = ac.createStereoPanner(); pan.pan.value = Math.max(-1, Math.min(1, v.pan));
  out.connect(pan).connect(bus);
  const end = t0 + v.lengthS;
  for (const t of v.tones) {
    const o = ac.createOscillator(); o.type = t.type; o.frequency.setValueAtTime(t.hz, t0);
    if (t.toHz && t.sweepS) o.frequency.exponentialRampToValueAtTime(Math.max(1, t.toHz), t0 + t.sweepS);
    const g = ac.createGain(); decay(g, t0, t.level, Math.min(t.decayS, v.lengthS));
    o.connect(g).connect(out); o.start(t0); o.stop(end); sources.push(o);
  }
  const nb = noiseBuffer(ac);
  for (const h of v.hisses) {
    const src = ac.createBufferSource(); src.buffer = nb; src.loop = true;
    const f = ac.createBiquadFilter(); f.type = h.filter; f.frequency.setValueAtTime(h.hz, t0); if (h.q) f.Q.value = h.q;
    if (h.toHz) f.frequency.exponentialRampToValueAtTime(Math.max(20, h.toHz), end);
    const g = ac.createGain();
    if (h.bell) {
      const peak = t0 + v.lengthS * h.bell.peakAt;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(Math.max(0.0001, h.level), peak); g.gain.exponentialRampToValueAtTime(0.0001, end);
    } else decay(g, t0, h.level, Math.min(h.decayS ?? v.lengthS, v.lengthS));
    src.connect(f).connect(g).connect(out);
    // 잡음 조각 안의 자리는 seed로 (이벤트마다 다른 부분을 잘라 쓴다)
    src.start(t0, v.noiseAt * Math.max(0, nb.duration - v.lengthS)); src.stop(end); sources.push(src);
  }
}

/**
 * 이벤트를 ac에 건다. at = 프로젝트 fromS초에 해당하는 ac 시각 (내보내기: 0, 미리보기: 재생 시작 시각), fromS보다 앞선 이벤트는 건너뛴다 (재생을 중간에서 시작하면 그 뒤만).
 * 반환한 stop()은 아직 안 울린 소리와 울리는 소리를 모두 끈다 (스크럽 · 멈춤)
 */
export function scheduleSfx(ac: BaseAudioContext, dest: AudioNode, events: readonly AudioEvent[], o: { at: number; fromS?: number }): SfxHandle {
  const from = o.fromS ?? 0;
  const bus = ac.createWaveShaper(); bus.curve = softClipCurve(); bus.oversample = '2x'; bus.connect(dest);
  const sources: AudioScheduledSourceNode[] = [];
  for (const e of events) {
    if (e.timeSec < from - 1e-6) continue;
    play(ac, bus, voiceOf(e), o.at + (e.timeSec - from), sources);
  }
  return { stop() { for (const s of sources) { try { s.stop(); } catch { /* 이미 끝남 */ } } bus.disconnect(); } };
}

/** 효과음만 렌더 (seconds 길이, 스테레오) — 귀 확인용 wav · 단독 시험. 내보내기는 음악과 한 OfflineAudioContext에서 섞으니 scheduleSfx를 직접 부른다 */
export async function renderSfx(events: readonly AudioEvent[], seconds: number, rate: number = C.sampleRate): Promise<AudioBuffer> {
  const ac = new OfflineAudioContext(2, Math.max(1, Math.ceil(seconds * rate)), rate);
  scheduleSfx(ac, ac.destination, events, { at: 0 });
  return ac.startRendering();
}

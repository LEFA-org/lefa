// 음악 줄의 파형 읽기 (Fine-tune 슬라이스 D · FT-D04 · D06): loadAudio가 이미 푼 소리(미리보기가 쓰는 같은 풀이)에서 봉우리를 한 번 계산해 파일마다 메모리에만 둔다 (저장하지 않는다).
// 비트 분석과 같은 시간 예산(WAVEFORM_CONFIG.budgetMs) — 넘으면 멈추고 "Try again". 브라우저는 이미 시작한 풀기를 끊을 수 없어서 Cancel은 기다리기만 멈춘다.
// 같은 파일을 보는 화면 조각(파형 · 점 층 · 패널)이 한 상태를 나눠 보도록 주소별로 모듈에 둔다
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { WAVEFORM_CONFIG } from '@api/lib/media-ft-audio-config';
import { peaksOf, type Peaks } from '@api/lib/media-scene';
import { loadAudio } from './usePreviewAudio';

export type WaveformState =
  | { state: 'loading' }
  | { state: 'ready'; peaks: Peaks }
  /** 이 브라우저가 풀지 못하는 파일 — 파형만 없다 (재생과 내보내기는 그대로) */
  | { state: 'none' }
  | { state: 'slow' }
  | { state: 'stopped' };

const NONE: WaveformState = { state: 'none' };
const LOADING: WaveformState = { state: 'loading' };
const STOPPED: WaveformState = { state: 'stopped' };
const states = new Map<string, WaveformState>();
/** 끝난 결과 (멈춘 뒤에 끝나도 다음 Try again이 바로 보인다) */
const finished = new Map<string, WaveformState>();
const waiting = new Set<string>();
const subs = new Set<() => void>();
const put = (url: string, s: WaveformState) => { states.set(url, s); subs.forEach((f) => f()); };

function start(url: string) {
  const hit = finished.get(url); if (hit) { put(url, hit); return; }
  if (waiting.has(url)) { put(url, LOADING); return; }
  waiting.add(url); put(url, LOADING);
  const slow = new Promise<'slow'>((res) => setTimeout(() => res('slow'), WAVEFORM_CONFIG.budgetMs));
  void Promise.race([loadAudio(url), slow]).then((b) => {
    if (b === 'slow') { if (states.get(url)?.state === 'loading') put(url, { state: 'slow' }); return; }
    const peaks = b ? peaksOf(Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i)), b.sampleRate) : null;
    const next: WaveformState = peaks ? { state: 'ready', peaks } : NONE;
    waiting.delete(url); finished.set(url, next);
    if (states.get(url)?.state !== 'stopped') put(url, next);
  });
}

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** 주소의 파형. url이 없으면(올리는 중 · 지운 파일) none */
export function useWaveform(url: string | null): { wave: WaveformState; retry: () => void; cancel: () => void } {
  const wave = useSyncExternalStore(subscribe, () => (url ? states.get(url) ?? LOADING : NONE), () => NONE);
  useEffect(() => { if (url && !states.has(url)) start(url); }, [url]);
  const retry = useCallback(() => { if (url) { if (states.get(url)?.state === 'slow') waiting.delete(url); start(url); } }, [url]);
  // Cancel: 기다리기만 멈춘다 (풀기는 계속 되어 다음에 Try again이 바로 끝난다)
  const cancel = useCallback(() => { if (url && states.get(url)?.state === 'loading') put(url, STOPPED); }, [url]);
  return { wave, retry, cancel };
}

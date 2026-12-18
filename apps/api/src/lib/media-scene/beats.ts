// 음악 비트 마커 (ML-109): 저장 모양 · 검증 · 타임라인의 비트 프레임 · "Cut to the beat". 순수 — 편집기 · 서버 액션이 같이 쓴다.
// 비트는 스냅샷이 아니라 음원 파일(media_project_assets.meta.beats)에 붙는다: 같은 파일이면 어느 클립 · 복제본에서도 같은 비트, 장면 그래프 스키마는 그대로.
// 장면 길이를 바꾸는 것은 평범한 장면 데이터라 미리보기와 내보내기가 같은 결과를 낸다
import { setSceneDuration } from './ops';
import { editMinSceneFrames, secondsToFrames, sortedScenes, SCENE_LIMITS, type ProjectSnapshot } from './schema';

/** 한도. TBD — 사람이 정하지 않은 임시값 */
export const BEAT_CONFIG = {
  /** 파일의 앞 몇 초를 볼지 (영상은 60초까지 — 클립이 파일 중간에서 시작해도 닿게) */
  analyseSeconds: 90,
  /** 브라우저 분석 시간 예산 (ms) — 넘기면 멈추고 알린다 */
  budgetMs: 15_000,
  minBpm: 60,
  maxBpm: 200,
  /** 저장하는 비트 수 상한 (200 BPM × 90초 = 300 — 넉넉히) */
  maxBeats: 1000,
  /** "Cut to the beat"가 장면 끝을 옮기는 최대 거리 (초) */
  cutMaxShiftSeconds: 0.5,
} as const;

/** 음원 파일 하나의 비트. beats = 파일 안의 초 (오름차순), analysedSeconds = 본 길이, fileSeconds = 파일 길이 (모르면 null) */
export type AudioBeats = { v: 1; bpm: number; beats: number[]; analysedSeconds: number; fileSeconds: number | null };

const KEYS = ['v', 'bpm', 'beats', 'analysedSeconds', 'fileSeconds'];
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** 저장 · 읽기 전에 모양 · 범위를 본다. 맞지 않으면 null */
export function parseAudioBeats(x: unknown): AudioBeats | null {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  if (Object.keys(o).some((k) => !KEYS.includes(k))) return null;
  if (o.v !== 1 || !num(o.bpm) || o.bpm < BEAT_CONFIG.minBpm || o.bpm > BEAT_CONFIG.maxBpm) return null;
  if (!num(o.analysedSeconds) || o.analysedSeconds <= 0 || o.analysedSeconds > BEAT_CONFIG.analyseSeconds + 1) return null;
  if (o.fileSeconds !== null && (!num(o.fileSeconds) || o.fileSeconds <= 0 || o.fileSeconds > 24 * 3600)) return null;
  if (!Array.isArray(o.beats) || o.beats.length > BEAT_CONFIG.maxBeats) return null;
  const limit = o.analysedSeconds + 0.001;
  for (let i = 0; i < o.beats.length; i++) {
    const b = o.beats[i];
    if (!num(b) || b < 0 || b > limit || (i > 0 && b <= (o.beats[i - 1] as number))) return null;
  }
  return { v: 1, bpm: o.bpm, beats: [...(o.beats as number[])], analysedSeconds: o.analysedSeconds, fileSeconds: o.fileSeconds as number | null };
}

/**
 * 음원 클립마다 비트가 놓이는 프로젝트 프레임 (오름차순). 파일 안의 시각 → 클립 시작 + (시각 - 파일 안의 시작점).
 * 되풀이(loop)하는 클립은 파일 전체를 본 경우에만 비트도 되풀이한다 (못 본 곳에 비트를 지어내지 않는다). 숨긴 줄은 뺀다
 */
export function clipBeatFrames(s: ProjectSnapshot, beatsByAsset: Record<string, AudioBeats | null | undefined>): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const t of s.tracks) {
    if (t.type !== 'audio' || t.hidden) continue;
    for (const c of t.clips) {
      const b = c.assetId ? beatsByAsset[c.assetId] : null;
      if (!b || !b.beats.length) continue;
      const inS = c.inFrame / s.fps; const lenS = c.durationFrames / s.fps;
      const whole = b.fileSeconds !== null && b.analysedSeconds >= b.fileSeconds - 0.01;
      const loop = c.loop !== false && whole && b.fileSeconds! > 0;
      const frames = new Set<number>();
      // 파일 끝을 지나면 처음부터 (audioSchedule과 같은 되풀이)
      for (let k = 0; ; k++) {
        const base = k * (b.fileSeconds ?? 0) - inS;
        if (k > 0 && (!loop || base >= lenS)) break;
        for (const x of b.beats) {
          const at = base + x;
          if (at < 0 || at >= lenS) continue;
          if (!loop && b.fileSeconds !== null && x >= b.fileSeconds) continue;
          frames.add(c.startFrame + Math.round(at * s.fps));
        }
        if (!loop) break;
      }
      const list = [...frames].filter((f) => f < c.startFrame + c.durationFrames).sort((a, z) => a - z);
      if (list.length) out[c.id] = list;
    }
  }
  return out;
}

/** 붙기에 쓰는 비트 프레임 (모든 클립, 겹치는 것은 하나로) */
export function beatSnapFrames(byClip: Record<string, number[]>): number[] {
  return [...new Set(Object.values(byClip).flat())].sort((a, b) => a - b);
}

export type CutToBeatResult = { ok: true; snapshot: ProjectSnapshot; moved: number } | { ok: false; reason: 'no-beats-near' };

/**
 * 장면 끝을 가장 가까운 비트로 (앞에서부터 차례로 — 앞 장면이 바뀌면 뒤 장면은 새 자리에서 원래 길이로 시작해 다시 맞춘다).
 * 한도: 옮기는 거리 ≤ cutMaxShiftSeconds, 장면 ≥ 최소 길이, 영상 전체 ≥ 최소 · ≤ 최대, 텍스트 · 음악이 끝 뒤로 밀리지 않는다 (setSceneDuration 규칙).
 * 아무 장면도 못 옮기면 no-beats-near. 결과는 스냅샷 하나 — 편집기는 replace 한 번(되돌리기 한 단계)으로 넣는다
 */
export function cutToBeat(s: ProjectSnapshot, beatFrames: readonly number[], o: { maxShiftFrames?: number } = {}): CutToBeatResult {
  const maxShift = o.maxShiftFrames ?? secondsToFrames(BEAT_CONFIG.cutMaxShiftSeconds, s.fps);
  const min = editMinSceneFrames(s.fps); const minTotal = secondsToFrames(SCENE_LIMITS.minTotalSeconds, s.fps);
  const beats = [...new Set(beatFrames)].sort((a, b) => a - b);
  let cur = s; let moved = 0;
  const count = s.scenes.length;
  for (let i = 0; i < count; i++) {
    const sc = sortedScenes(cur.scenes)[i]!;
    const end = sc.startFrame + sc.durationFrames;
    let best: number | null = null;
    for (const b of beats) {
      const d = Math.abs(b - end);
      if (d > maxShift || b - sc.startFrame < min) continue;
      if (cur.durationFrames + (b - end) < minTotal) continue;
      if (best === null || d < Math.abs(best - end)) best = b;
    }
    if (best === null || best === end) continue;
    const r = setSceneDuration(cur, sc.id, best - sc.startFrame);
    if (r.ok) { cur = r.snapshot; moved++; }
  }
  return moved ? { ok: true, snapshot: cur, moved } : { ok: false, reason: 'no-beats-near' };
}

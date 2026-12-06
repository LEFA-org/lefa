// 렌더 작업 화면의 상태 기계 (PRD 4.3 "Render: queued → rendering → encoding → succeeded / failed / canceled" · IA 4.6 · MLS06a ~ d).
// 순수 함수: nextJobState(state, event) — 맞지 않는 사건은 무시하고 같은 객체를 돌려준다 (늦게 온 succeed가 취소를 뒤집지 않는다).
// 서버의 media_jobs 상태(@lefa/db MEDIA_JOB_STATUSES)는 바꾸지 않는다 — toDbStatus · fromDbJob으로 오간다
import type { MediaJobStatus } from '@lefa/db';
import type { CopyParams } from './copy';
import { codeFromError, type MediaErrorCode } from './errors';

export const JOB_PHASES = ['queued', 'loading', 'rendering', 'encoding', 'succeeded', 'failed', 'canceled'] as const;
export type JobPhase = (typeof JOB_PHASES)[number];
const ACTIVE: readonly JobPhase[] = ['queued', 'loading', 'rendering', 'encoding'];
const TERMINAL: readonly JobPhase[] = ['succeeded', 'failed', 'canceled'];
export const isActivePhase = (p: JobPhase) => ACTIVE.includes(p);
export const isTerminalPhase = (p: JobPhase) => TERMINAL.includes(p);

export type JobFailure = {
  /** 아는 코드면 errors.userMessage로 문구를. null이면 일반 문구 */
  code: MediaErrorCode | null;
  /** 멈춘 프레임 ("stopped at frame 412 of 600") */
  frame: number | null;
  /** 탭을 닫았거나 기기가 잠들어 끊겼다 (media_jobs interrupted — 한도에 세지 않는다) */
  interrupted: boolean;
};

export type JobState = {
  phase: JobPhase;
  frame: number;
  frames: number;
  /** 인코딩 진행 (0 ~ 1) */
  encode: number;
  /** 화면의 퍼센트 (0 ~ 100). 끝나지 않았으면 100이 되지 않는다 */
  progress: number;
  /** 이 기기에서 만든다 — 탭을 열어 둬야 한다. 서버 렌더(P2)는 false */
  local: boolean;
  /** 몇 번째 시도 (다시 하기마다 +1) — 멱등 키에 들어간다 */
  attempt: number;
  failure: JobFailure | null;
};

export type JobEvent =
  | { type: 'start' }
  | { type: 'loaded'; frames?: number }
  | { type: 'frame'; frame: number; frames?: number }
  | { type: 'encode'; progress?: number }
  | { type: 'succeed' }
  | { type: 'fail'; code?: MediaErrorCode | null; frame?: number | null; interrupted?: boolean }
  | { type: 'cancel' }
  | { type: 'retry' };

/** 퍼센트 배분: 기다림 0, 불러오기 5, 프레임 10 ~ 90, 인코딩 90 ~ 99, 다 됨 100 (MLS06b "Almost done 90%") */
export function jobProgress(s: Pick<JobState, 'phase' | 'frame' | 'frames' | 'encode' | 'progress'>): number {
  switch (s.phase) {
    case 'queued': return 0;
    case 'loading': return 5;
    case 'rendering': return Math.round(10 + 80 * (s.frames > 0 ? Math.min(1, s.frame / s.frames) : 0));
    case 'encoding': return Math.min(99, Math.round(90 + 10 * clamp01(s.encode)));
    case 'succeeded': return 100;
    default: return s.progress; // failed · canceled: 멈춘 자리
  }
}
const clamp01 = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0);
const count = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

export function initialJobState(o: { frames?: number; local?: boolean; attempt?: number } = {}): JobState {
  return { phase: 'queued', frame: 0, frames: count(o.frames), encode: 0, progress: 0, local: o.local ?? true, attempt: o.attempt ?? 1, failure: null };
}

const set = (s: JobState, patch: Partial<JobState>): JobState => { const n = { ...s, ...patch }; n.progress = jobProgress(n); return n; };

export function nextJobState(s: JobState, e: JobEvent): JobState {
  switch (e.type) {
    case 'start': return s.phase === 'queued' ? set(s, { phase: 'loading' }) : s;
    case 'loaded': return s.phase === 'loading' ? set(s, { phase: 'rendering', frames: count(e.frames) || s.frames }) : s;
    case 'frame': {
      if (s.phase !== 'loading' && s.phase !== 'rendering') return s;
      const frames = count(e.frames) || s.frames;
      // 프레임은 뒤로 가지 않는다 (늦게 온 알림)
      const frame = Math.max(s.frame, Math.min(count(e.frame), frames || Infinity));
      return set(s, { phase: 'rendering', frames, frame });
    }
    case 'encode': {
      if (s.phase === 'loading' || s.phase === 'rendering') return set(s, { phase: 'encoding', frame: s.frames || s.frame, encode: clamp01(e.progress) });
      if (s.phase === 'encoding') return set(s, { encode: Math.max(s.encode, clamp01(e.progress)) });
      return s;
    }
    case 'succeed': return s.phase === 'loading' || s.phase === 'rendering' || s.phase === 'encoding' ? set(s, { phase: 'succeeded', encode: 1, frame: s.frames || s.frame }) : s;
    case 'fail': {
      if (!isActivePhase(s.phase)) return s;
      const frame = e.frame != null ? count(e.frame) : s.phase === 'rendering' ? s.frame : null;
      return { ...s, phase: 'failed', failure: { code: e.code ?? null, frame, interrupted: e.interrupted === true } };
    }
    // 인코딩 중에도 멈출 수 있다 — 만들던 파일은 버린다 (lib/media/video의 output.cancel)
    case 'cancel': return isActivePhase(s.phase) ? { ...s, phase: 'canceled' } : s;
    // 다시 하기는 새 작업이다 (서버 retryJob이 새 줄을 만든다): 처음부터, 시도 수 +1
    case 'retry': return s.phase === 'failed' || s.phase === 'canceled' ? initialJobState({ frames: s.frames, local: s.local, attempt: s.attempt + 1 }) : s;
  }
}

export const canCancel = (s: JobState) => isActivePhase(s.phase);
export const canRetry = (s: JobState) => s.phase === 'failed' || s.phase === 'canceled';
/** "Keep this tab open" (MLS06a): 이 기기에서 만드는 중이면. 서버 렌더는 다른 화면으로 가도 된다 */
export const keepTabOpen = (s: JobState) => s.local && isActivePhase(s.phase);

// ── 화면: 진행 목록 (MLS06a · b "Progress")
export type StepStatus = 'done' | 'active' | 'todo' | 'failed' | 'canceled';
export type JobStep = { id: 'queued' | 'loading' | 'rendering' | 'encoding' | 'ready'; label: string; status: StepStatus; detail?: string; params: CopyParams };

/** 진행 목록. format은 'mp4' · 'webm' (인코딩 줄의 이름) 또는 스틸('png' · 'jpg' — 인코딩 줄이 없다) */
export function jobSteps(s: JobState, format: string): JobStep[] {
  const still = format === 'png' || format === 'jpg';
  const order: JobStep['id'][] = still ? ['queued', 'loading', 'rendering', 'ready'] : ['queued', 'loading', 'rendering', 'encoding', 'ready'];
  const at = s.phase === 'succeeded' ? order.length : s.phase === 'failed' || s.phase === 'canceled' ? stoppedAt(s, order) : order.indexOf(s.phase as JobStep['id']);
  return order.map((id, k) => {
    const status: StepStatus = k < at ? 'done' : k > at ? 'todo' : s.phase === 'failed' ? 'failed' : s.phase === 'canceled' ? 'canceled' : 'active';
    const step: JobStep = { id, status, params: {}, label: LABEL[id] };
    if (id === 'encoding') step.params.format = format.toUpperCase() === 'WEBM' ? 'WebM' : format.toUpperCase();
    if (id === 'rendering' && still) step.label = 'Making the image';
    if (id === 'rendering' && !still && s.frames && (status === 'active' || status === 'done' || status === 'failed')) { step.detail = '{frame} of {frames}'; step.params.frame = s.frame; step.params.frames = s.frames; }
    if (id === 'encoding' && status === 'active') { step.detail = '{pct}%'; step.params.pct = Math.round(s.encode * 100); }
    return step;
  });
}
const LABEL: Record<JobStep['id'], string> = { queued: 'Waiting in line', loading: 'Loading the 3D model', rendering: 'Rendering frames', encoding: 'Encoding the {format}', ready: 'Ready to download' };
/** 멈춘 줄: 프레임을 그리던 중이면 rendering, 인코딩 퍼센트가 있으면 encoding, 아니면 퍼센트로 어림 */
function stoppedAt(s: JobState, order: JobStep['id'][]): number {
  const id: JobStep['id'] = s.encode > 0 && order.includes('encoding') ? 'encoding' : s.frame > 0 || s.progress >= 10 ? 'rendering' : s.progress > 0 ? 'loading' : 'queued';
  return order.indexOf(id);
}

/** 큰 제목 (MLS06a "Making your video" · b "Almost done"). 실패는 errors.userMessage의 title을 쓴다 */
export function jobHeadline(s: JobState, still = false): string {
  switch (s.phase) {
    case 'queued': return 'Waiting in line';
    case 'loading': return 'Loading the 3D model';
    case 'rendering': return still ? 'Making your image' : 'Making your video';
    case 'encoding': return 'Almost done';
    case 'succeeded': return still ? 'Your image is ready' : 'Your video is ready';
    case 'failed': return s.failure?.interrupted ? 'This one stopped' : 'This one didn’t finish';
    case 'canceled': return 'Canceled';
  }
}

// ── 서버 media_jobs와 오가기 (상태 값은 그대로 둔다)
/** 화면 상태 → media_jobs.status. 기다림 · 불러오기 · 그리기 · 인코딩은 모두 rendering (서버는 자리만 안다) */
export function toDbStatus(p: JobPhase): MediaJobStatus {
  switch (p) {
    case 'succeeded': return 'ready';
    case 'failed': return 'failed';
    case 'canceled': return 'cancelled';
    default: return 'rendering';
  }
}

/**
 * media_jobs 줄 → 화면 상태 (다른 탭 · 목록에서 볼 때). rendering의 세부 단계는 서버 진행률로 어림한다 —
 * 지금 lib/media/runner.ts percent()는 불러오기 5 · 프레임 10 ~ 95 · 인코딩 95를 보낸다
 */
export function fromDbJob(j: { status: MediaJobStatus; progress: number; error?: string | null }, o: { frames?: number; local?: boolean } = {}): JobState {
  const base = initialJobState({ frames: o.frames, local: o.local });
  const pct = Math.max(0, Math.min(100, Math.round(Number.isFinite(j.progress) ? j.progress : 0)));
  switch (j.status) {
    case 'ready': return set(base, { phase: 'succeeded', encode: 1, frame: base.frames });
    case 'cancelled': return { ...base, phase: 'canceled', progress: pct };
    case 'failed': return { ...base, phase: 'failed', progress: pct, failure: { code: codeFromError(j.error ?? ''), frame: null, interrupted: false } };
    case 'interrupted': return { ...base, phase: 'failed', progress: pct, failure: { code: null, frame: null, interrupted: true } };
    case 'rendering': {
      if (pct < 10) return set(base, { phase: 'loading' });
      if (pct >= 95) return set(base, { phase: 'encoding' });
      const frame = base.frames ? Math.round(((pct - 10) / 85) * base.frames) : 0;
      return { ...base, phase: 'rendering', frame, progress: base.frames ? jobProgress({ ...base, phase: 'rendering', frame }) : pct };
    }
  }
}

/** 웹 실행기(lib/media/runner RunState.stage) → 화면 단계 */
export function phaseOfRunStage(stage: 'loading' | 'frames' | 'encoding' | 'ready' | 'failed' | 'cancelled'): JobPhase {
  return stage === 'frames' ? 'rendering' : stage === 'ready' ? 'succeeded' : stage === 'cancelled' ? 'canceled' : stage;
}

// ── 멱등 키: 같은 누름(같은 설정 · 같은 시도)은 같은 키 → 두 번 눌러도 작업 하나. 다시 하기는 attempt가 달라 새 키
/** 정렬된 JSON (키 순서와 무관하게 같은 값 → 같은 문자열) */
function stable(v: unknown): string {
  if (v === undefined) return 'null';
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(',')}}`;
}
/** cyrb53 (공개 도메인 해시) — 암호용이 아니다. node:crypto 없이 웹 · 서버 모두 */
function cyrb53(s: string, seed: number): number {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}
export type ExportKeyInput = { projectId: string; revision: number | string; settings: unknown; attempt: number };
/** Idempotency-Key 헤더 값 (서버 lib/idempotency.ts가 받는 형식: 짧은 ASCII) */
export function exportIdempotencyKey(i: ExportKeyInput): string {
  const s = stable({ p: i.projectId, r: i.revision, s: i.settings, a: i.attempt });
  return `mx1-${cyrb53(s, 0).toString(16).padStart(14, '0')}${cyrb53(s, 7).toString(16).padStart(14, '0')}`;
}

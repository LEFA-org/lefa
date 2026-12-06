// 편집 이력과 저장 상태 (ML-024): 되돌리기 · 다시 하기(불변, 상한), dirty, 서버 revision 충돌 판단 — 덮어쓰지 않는다
import type { ProjectSnapshot } from './schema';

export const HISTORY_LIMIT = 100;

export type History<T = ProjectSnapshot> = {
  past: readonly T[]; present: T; future: readonly T[];
  /** 마지막으로 저장된 상태 (같은 객체면 깨끗하다) */
  saved: T;
  /** 서버에서 받은 revision — 다음 저장의 If-Match */
  baseRevision: number;
  limit: number;
  /** 연속된 같은 편집(슬라이더 끌기 등)은 한 단계로 묶는다 */
  coalesceKey: string | null;
};

export function createHistory<T = ProjectSnapshot>(present: T, baseRevision = 0, limit = HISTORY_LIMIT): History<T> {
  return { past: [], present, future: [], saved: present, baseRevision, limit: Math.max(1, limit), coalesceKey: null };
}

/** 새 상태를 쌓는다. 같은 객체면 그대로. coalesceKey가 바로 앞 편집과 같으면 앞 단계를 바꿔 끼운다 */
export function commit<T>(h: History<T>, next: T, o: { coalesceKey?: string } = {}): History<T> {
  if (next === h.present) return h;
  const key = o.coalesceKey ?? null;
  if (key && key === h.coalesceKey && h.past.length) return { ...h, present: next, future: [] };
  const past = [...h.past, h.present];
  return { ...h, past: past.length > h.limit ? past.slice(past.length - h.limit) : past, present: next, future: [], coalesceKey: key };
}
export const canUndo = (h: History<unknown>) => h.past.length > 0;
export const canRedo = (h: History<unknown>) => h.future.length > 0;
export function undo<T>(h: History<T>): History<T> {
  if (!h.past.length) return h;
  return { ...h, past: h.past.slice(0, -1), present: h.past[h.past.length - 1]!, future: [h.present, ...h.future], coalesceKey: null };
}
export function redo<T>(h: History<T>): History<T> {
  if (!h.future.length) return h;
  return { ...h, past: [...h.past, h.present], present: h.future[0]!, future: h.future.slice(1), coalesceKey: null };
}
/** 저장한 뒤와 다르면 dirty — 되돌려서 저장한 상태로 오면 다시 깨끗하다 */
export const isDirty = (h: History<unknown>) => h.present !== h.saved;
/** 서버가 저장을 받았다: 그 상태와 새 revision을 기억 (이력은 그대로 — 저장 뒤에도 되돌릴 수 있다) */
export function markSaved<T>(h: History<T>, savedState: T, revision: number): History<T> {
  return { ...h, saved: savedState, baseRevision: revision, coalesceKey: null };
}
/** 서버의 다른 상태로 바꾼다 (새로 불러오기 · 충돌에서 "최신" 고르기). 이력은 비운다 */
export function resetHistory<T>(h: History<T>, present: T, revision: number): History<T> {
  return createHistory(present, revision, h.limit);
}

export type ConflictResult =
  | { kind: 'clean'; action: 'save'; ifMatch: number }
  | { kind: 'clean'; action: 'none' }
  | { kind: 'clean'; action: 'take-remote'; revision: number }
  | { kind: 'conflict'; localBase: number; remoteRevision: number; choices: ['use-latest', 'save-as-copy'] };

/**
 * 저장 전 · 서버 revision을 받은 뒤의 판단 (revision 기반, PRD 4.4 409 / IA 7 "덮어쓰기 금지").
 * - 서버가 그대로(remote = base): 고친 게 있으면 save(If-Match: base)
 * - 서버가 앞섰고 여기서 고친 게 없음: 서버 것을 받는다
 * - 서버가 앞섰고 여기서도 고침: 내용이 같지 않으면 충돌 — 사용자가 최신 받기 / 복제로 저장 중 고른다
 * - 서버 revision이 base보다 뒤: 알 수 없는 상태라 충돌로 본다
 */
export function mergeConflict(
  local: { baseRevision: number; snapshot: unknown; dirty: boolean },
  remote: { revision: number; snapshot: unknown },
): ConflictResult {
  const conflict: ConflictResult = { kind: 'conflict', localBase: local.baseRevision, remoteRevision: remote.revision, choices: ['use-latest', 'save-as-copy'] };
  if (remote.revision === local.baseRevision) return local.dirty ? { kind: 'clean', action: 'save', ifMatch: local.baseRevision } : { kind: 'clean', action: 'none' };
  if (remote.revision < local.baseRevision) return conflict;
  if (!local.dirty) return { kind: 'clean', action: 'take-remote', revision: remote.revision };
  return sameContent(local.snapshot, remote.snapshot) ? { kind: 'clean', action: 'take-remote', revision: remote.revision } : conflict;
}

/** 키 순서와 상관없는 내용 비교 (JSON 값) */
export function sameContent(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) { const bb = b as unknown[]; return a.length === bb.length && a.every((x, i) => sameContent(x, bb[i])); }
  const ka = Object.keys(a as object), kb = Object.keys(b as object);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && sameContent((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

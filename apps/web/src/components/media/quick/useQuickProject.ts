// Quick Create의 편집 상태: 되돌리기 · 다시 하기(media-scene history) + 자동 저장(잠깐 기다렸다가, 하나씩, revision을 맞춰서).
// 충돌이면 덮어쓰지 않고 멈춘다 — 사용자가 "최신 불러오기"를 누른다 (afterSave · takeLatest)
import { useCallback, useEffect, useRef, useState } from 'react';
import { saveMediaProjectSnapshot } from '@/actions/media-project-save';
import { AUTOSAVE_DELAY_MS, SAVE_RETRY_MS, afterSave, takeLatest, type SaveState } from '@api/lib/media-quick';
import { canRedo, canUndo, commit, createHistory, isDirty, redo, undo, type History, type OpResult, type ProjectSnapshot } from '@api/lib/media-scene';

export type QuickProject = ReturnType<typeof useQuickProject>;

export function useQuickProject(projectId: string, initial: ProjectSnapshot, revision: number) {
  const [h, setH] = useState<History<ProjectSnapshot>>(() => createHistory(initial, revision));
  const [state, setState] = useState<SaveState>('saved');
  const [latest, setLatest] = useState<{ revision: number; snapshot: ProjectSnapshot } | null>(null);
  const hRef = useRef(h); hRef.current = h;
  const busy = useRef(false);
  const slow = useRef(false); // 서버가 저장이 너무 잦다고 했다 — 다음 저장을 조금 늦춘다
  const [tick, setTick] = useState(0); // 저장이 끝난 뒤 다시 살펴보게

  /** 편집 하나. 규칙을 어기면 바꾸지 않고 이유를 돌려준다 */
  const apply = useCallback((op: (s: ProjectSnapshot) => OpResult, coalesceKey?: string): OpResult => {
    const r = op(hRef.current.present);
    if (r.ok && r.snapshot !== hRef.current.present) setH((x) => commit(x, r.snapshot, coalesceKey ? { coalesceKey } : {}));
    return r;
  }, []);

  const save = useCallback(async () => {
    const cur = hRef.current;
    if (busy.current || !isDirty(cur)) return;
    busy.current = true; setState('saving');
    const sent = cur.present;
    try {
      const r = await saveMediaProjectSnapshot(projectId, sent, cur.baseRevision);
      slow.current = !r.ok && r.code === 'rate_limited';
      const next = afterSave(hRef.current, sent, r);
      setH(next.history); hRef.current = next.history;
      setState(next.state); setLatest(next.latest);
    } catch { setState('error'); }
    finally { busy.current = false; setTick((n) => n + 1); }
  }, [projectId]);

  // 고친 뒤 잠깐 멈추면 저장 (충돌 · 실패 중에는 기다린다 — 사용자가 고른다)
  const dirty = isDirty(h);
  useEffect(() => {
    if (!dirty || state === 'conflict' || state === 'error') return;
    const id = setTimeout(() => void save(), slow.current ? SAVE_RETRY_MS : AUTOSAVE_DELAY_MS);
    return () => clearTimeout(id);
  }, [h.present, dirty, state, tick, save]);

  // 저장하지 않은 것이 있으면 떠나기 전에 묻는다
  useEffect(() => {
    if (!dirty && state !== 'saving') return;
    const f = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f);
  }, [dirty, state]);

  /** 저장이 끝날 때까지 (이름 바꾸기 · 복제 · 떠나기 전) */
  const flush = useCallback(async () => {
    for (let i = 0; i < 50 && (busy.current || isDirty(hRef.current)); i++) {
      if (!busy.current) await save(); else await new Promise((r) => setTimeout(r, 100));
      if (state === 'conflict' || slow.current) break;
    }
    return !isDirty(hRef.current);
  }, [save, state]);

  return {
    snapshot: h.present, history: h, state: dirty && state === 'saved' ? ('saving' as SaveState) : state, latest,
    changes: h.past.length,
    apply, flush,
    canUndo: canUndo(h), canRedo: canRedo(h),
    undo: () => setH((x) => undo(x)), redo: () => setH((x) => redo(x)),
    retry: () => { setState('saved'); void save(); },
    useLatest: () => { if (!latest) return; setH((x) => takeLatest(x, latest)); setLatest(null); setState('saved'); },
    /** 다른 곳(이름 바꾸기)에서 revision이 올랐다 — 스냅샷은 그대로라 기준만 옮긴다 */
    rebase: (rev: number) => setH((x) => ({ ...x, baseRevision: rev })),
  };
}

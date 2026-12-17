// Media Lab v2 편집기 상태 (ML-024 · MLST "Autosave failed" · "Edit conflict"): 되돌리기 이력 + 자동 저장 + 충돌.
// - 편집은 applyOp(순수)로만. 이력은 media-scene/history (불변, 상한)
// - 마지막 편집 뒤 EDITOR_CONFIG.autosaveMs 조용하면 저장 (revision을 맞춰야 한다). 실패하면(서버가 너무 잦다고 해도) 이 탭에 남기고 다시 해 본다 (늘어나는 간격 · 온라인이 되면 바로)
// - 저장하지 못한 편집은 이 기기에도 둔다 (localStorage) — 탭이 먼저 닫혀도 다음에 열면 되살리기를 묻는다
// - 서버가 앞서 있으면: 서버 쪽 장면이 마지막 저장과 같으면(이름만 바뀜 등) 새 revision 위에 그대로 저장, 다르면 mergeConflict → 충돌 (덮어쓰지 않는다)
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { saveMediaProjectAsCopy, saveMediaProjectSnapshot } from '@/actions/media-project-save';
import { EDITOR_CONFIG } from '@api/lib/media-editor-config';
import {
  canRedo, canUndo, commit, createHistory, isDirty, markSaved, mergeConflict, migrateSnapshot, redo, resetHistory, sameContent, sortedScenes, undo,
  type History, type OpResult, type ProjectSnapshot,
} from '@api/lib/media-scene';
import { applyOp, type EditorOp, type EditorSelection, type OpOutcome } from './panels';

export type SaveState = 'saved' | 'unsaved' | 'saving' | 'offline' | 'failed' | 'conflict';
export type Conflict = { remote: { revision: number; snapshot: ProjectSnapshot } };
type Draft = { baseRevision: number; snapshot: ProjectSnapshot; at: number };

const draftKey = (id: string) => `lefa-media-draft:${id}`;
function readDraft(id: string): Draft | null {
  // 예전 판(v1)으로 남은 것은 지금 판으로 올려서 (migrateSnapshot — 값은 그대로)
  try { const raw = localStorage.getItem(draftKey(id)); if (!raw) return null; const d = JSON.parse(raw) as Draft; return { ...d, snapshot: migrateSnapshot(d.snapshot) as ProjectSnapshot }; } catch { return null; }
}
function writeDraft(id: string, d: Draft | null) {
  try { if (d) localStorage.setItem(draftKey(id), JSON.stringify(d)); else localStorage.removeItem(draftKey(id)); } catch { /* 저장소가 가득 차거나 막혀 있으면 서버 저장만 */ }
}

/** 고른 것이 아직 스냅샷에 있는지 (되돌리기로 사라질 수 있다) */
function stillThere(s: ProjectSnapshot, sel: EditorSelection): boolean {
  if (!sel) return true;
  if (sel.kind === 'scene') return s.scenes.some((x) => x.id === sel.id);
  if (sel.kind === 'animation') return s.scenes.some((x) => x.animationTracks.some((a) => a.id === sel.id));
  return s.tracks.some((t) => t.id === sel.trackId && t.clips.some((c) => c.id === sel.id));
}

export function useEditor(o: { projectId: string; snapshot: ProjectSnapshot; revision: number; onCopied: (id: string) => void; copySuffix?: string;
  /** 이미지 프로젝트: 편집이 끝날 때마다 스냅샷을 이미지 규칙에 맞춘다 (글자가 프레임 0에서 보이게 — media-scene/still) */
  normalize?: (s: ProjectSnapshot) => ProjectSnapshot }) {
  const norm = useRef(o.normalize); norm.current = o.normalize;
  const [h, setH] = useState<History<ProjectSnapshot>>(() => createHistory(o.snapshot, o.revision));
  const hr = useRef(h); hr.current = h;
  const [state, setState] = useState<SaveState>('saved');
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [restore, setRestore] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selection, setSelection] = useState<EditorSelection>(() => ({ kind: 'scene', id: sortedScenes(o.snapshot.scenes)[0]?.id ?? '' }));
  const saving = useRef(false); const attempt = useRef(0); const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const conflictRef = useRef<Conflict | null>(null);
  /** 다시 해도 안 되는 실패 (규칙 · 없는 프로젝트) — "Try now"까지 멈춘다 */
  const failed = useRef(false);
  const [tick, setTick] = useState(0);

  // 처음: 이 기기에 저장하지 못한 편집이 남아 있으면 되살리기를 묻는다 (같은 revision 위의 것만 — 아니면 충돌로)
  useEffect(() => {
    const d = readDraft(o.projectId);
    if (!d || sameContent(d.snapshot, o.snapshot)) { writeDraft(o.projectId, null); return; }
    if (d.baseRevision === o.revision) setRestore(d);
    else {
      const m = mergeConflict({ baseRevision: d.baseRevision, snapshot: d.snapshot, dirty: true }, { revision: o.revision, snapshot: o.snapshot });
      if (m.kind === 'conflict') { conflictRef.current = { remote: { revision: o.revision, snapshot: o.snapshot } }; setConflict(conflictRef.current); setH((x) => commit(x, d.snapshot)); }
      else writeDraft(o.projectId, null);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const save = useCallback(async () => {
    const cur = hr.current;
    if (saving.current || !isDirty(cur) || conflictRef.current) return;
    saving.current = true; setState('saving');
    const sent = cur.present;
    try {
      const r = await saveMediaProjectSnapshot(o.projectId, sent, cur.baseRevision);
      // 너무 잦다(rate_limited): 실패처럼 늘어나는 간격으로 다시 — "Couldn't save · We'll keep trying", 편집은 이 탭과 기기에 남는다
      if (!r.ok && r.code === 'rate_limited') { attempt.current += 1; return; }
      attempt.current = 0;
      if (r.ok) {
        const next = markSaved(hr.current, sent, r.revision); hr.current = next; setH(next);
        if (next.present === sent) writeDraft(o.projectId, null);
        setError(null);
      } else if (r.code === 'conflict' && r.current) {
        const remote = r.current;
        // 서버 쪽 장면이 마지막으로 저장한 것과 같다 (이름 바꾸기 · 작품 연결만 있었다): 새 revision 위에 다시 저장
        if (sameContent(remote.snapshot, hr.current.saved)) { const next = { ...hr.current, baseRevision: remote.revision }; hr.current = next; setH(next); }
        else {
          const m = mergeConflict({ baseRevision: cur.baseRevision, snapshot: hr.current.present, dirty: true }, remote);
          if (m.kind === 'clean' && m.action === 'take-remote') setH((x) => markSaved(x, x.present, remote.revision));
          else { conflictRef.current = { remote }; setConflict({ remote }); }
        }
      } else {
        setError(r.code === 'not_found' ? 'This project was deleted, or you can no longer open it.' : 'Some changes don’t fit the rules for a video, so they weren’t saved. Undo the last change and try again.');
        failed.current = true;
      }
    } catch {
      attempt.current += 1;
    } finally {
      saving.current = false;
      setTick((n) => n + 1);
    }
  }, [o.projectId]);
  // 상태 표시 + 다음 저장 예약 (편집 뒤 조용해지면 · 실패하면 늘어나는 간격으로)
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (conflictRef.current) { setState('conflict'); return; }
    if (saving.current) return;
    // 되돌리기 · 다시 하기로 저장된 상태에 돌아왔다: 이 기기에 둔 편집도 지운다 (다음에 열 때 되살리기를 묻지 않게). 처음 연 때는 그대로 (되살리기를 아직 고르지 않았다)
    if (!isDirty(h)) { if (h.past.length || h.future.length) writeDraft(o.projectId, null); setState('saved'); return; }
    writeDraft(o.projectId, { baseRevision: h.baseRevision, snapshot: h.present, at: Date.now() });
    if (failed.current) { setState('failed'); return; }
    const retry = attempt.current > 0;
    setState(retry ? (navigator.onLine ? 'failed' : 'offline') : 'unsaved');
    const wait = retry ? EDITOR_CONFIG.retryMs[Math.min(attempt.current - 1, EDITOR_CONFIG.retryMs.length - 1)]! : EDITOR_CONFIG.autosaveMs;
    timer.current = setTimeout(() => void save(), wait);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [h, tick, save, o.projectId]);

  // 다시 온라인이 되면 바로 · 저장 안 된 편집이 있으면 떠나기 전에 묻는다
  useEffect(() => {
    const online = () => { if (attempt.current > 0) void save(); };
    const leave = (e: BeforeUnloadEvent) => { if (isDirty(hr.current)) { e.preventDefault(); e.returnValue = ''; } };
    addEventListener('online', online); addEventListener('beforeunload', leave);
    return () => { removeEventListener('online', online); removeEventListener('beforeunload', leave); };
  }, [save]);

  const dispatch = useCallback((op: EditorOp): OpOutcome => {
    const r0 = applyOp(hr.current.present, op);
    const r = r0.ok && norm.current ? { ...r0, snapshot: norm.current(r0.snapshot) } : r0;
    if (r.ok) {
      const next = commit(hr.current, r.snapshot, op.coalesceKey ? { coalesceKey: op.coalesceKey } : {});
      hr.current = next; setH(next);
      if (r.created && (op.type === 'add-scene' || op.type === 'duplicate-scene')) setSelection({ kind: 'scene', id: r.created });
      if (r.created && op.type === 'split-clip') setSelection((s) => (s?.kind === 'clip' ? { ...s, id: r.created! } : s));
      // 복제 · 붙여넣기: 새 클립을 고른다 (놓인 줄은 결과 스냅샷에서 찾는다)
      if (r.created && (op.type === 'duplicate-clip' || op.type === 'paste-clip' || op.type === 'hide-clip')) {
        const trackId = r.snapshot.tracks.find((t) => t.clips.some((c) => c.id === r.created))?.id;
        if (trackId) setSelection({ kind: 'clip', id: r.created, trackId });
      }
    }
    return r;
  }, []);

  /** Template 모드의 편집 (media-quick · style · brand 같은 순수 함수 (x) => OpResult) — dispatch와 같은 이력 · 같은 자동 저장 */
  const apply = useCallback((op: (s: ProjectSnapshot) => OpResult, coalesceKey?: string): OpResult => {
    const r0 = op(hr.current.present);
    const r = r0.ok && norm.current ? { ...r0, snapshot: norm.current(r0.snapshot) } : r0;
    if (r.ok && r.snapshot !== hr.current.present) { const next = commit(hr.current, r.snapshot, coalesceKey ? { coalesceKey } : {}); hr.current = next; setH(next); }
    return r;
  }, []);

  // 내보내기 패널의 품질 고침이 저장했다 (lefa:media-project-saved): 고친 것이 없으면 그것을 새 기준으로 (다음 자동 저장이 충돌하지 않게)
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ projectId: string; revision: number; snapshot: ProjectSnapshot }>).detail;
      if (!d || d.projectId !== o.projectId || isDirty(hr.current) || saving.current) return;
      const next = resetHistory(hr.current, d.snapshot, d.revision); hr.current = next; setH(next);
    };
    addEventListener('lefa:media-project-saved', on); return () => removeEventListener('lefa:media-project-saved', on);
  }, [o.projectId]);

  const step = useCallback((f: typeof undo) => { const next = f(hr.current); hr.current = next; setH(next); }, []);
  const present = h.present;
  // 되돌리기로 사라진 것을 고르고 있으면 첫 장면으로
  useEffect(() => { if (!stillThere(present, selection)) setSelection({ kind: 'scene', id: sortedScenes(present.scenes)[0]?.id ?? '' }); }, [present, selection]);

  const resolve = useMemo(() => ({
    /** 충돌 → 최신 받기: 서버 것으로 바꾸고 이력을 비운다 (내 편집은 버린다) */
    useLatest: () => {
      const c = conflictRef.current ?? conflict; if (!c) return;
      conflictRef.current = null; setConflict(null); failed.current = false; attempt.current = 0;
      writeDraft(o.projectId, null);
      setH((x) => resetHistory(x, c.remote.snapshot, c.remote.revision));
    },
    /** 충돌 → 내 것을 복제로: 새 프로젝트에 담고 그리로 간다. 원래 프로젝트는 서버 것 그대로. 안 되면 false 또는 보일 말(프로젝트 수 한도 · 횟수) */
    keepCopy: async (): Promise<boolean | string> => {
      const r = await saveMediaProjectAsCopy(o.projectId, hr.current.present, o.copySuffix);
      if (!r.ok) return r.error ?? false;
      writeDraft(o.projectId, null); conflictRef.current = null; setConflict(null);
      setH((x) => markSaved(x, x.present, x.baseRevision)); // 떠날 때 묻지 않게
      o.onCopied(r.id);
      return true;
    },
    restoreDraft: () => { if (restore) { setH((x) => commit(x, restore.snapshot)); setRestore(null); } },
    dropDraft: () => { writeDraft(o.projectId, null); setRestore(null); },
    retryNow: () => { failed.current = false; void save(); },
    /** 지금 저장하고 결과를 기다린다 (내보내기로 가기 전 — 내보내기는 서버에 저장된 것을 읽는다). 깨끗해졌으면 true */
    flush: async () => {
      if (timer.current) clearTimeout(timer.current);
      for (let i = 0; i < 3 && isDirty(hr.current) && !conflictRef.current && !failed.current; i++) {
        while (saving.current) await new Promise((r) => setTimeout(r, 50));
        await save();
      }
      return !isDirty(hr.current);
    },
  }), [conflict, restore, o, save]);

  return {
    snapshot: present, revision: h.baseRevision, dirty: isDirty(h),
    canUndo: canUndo(h), canRedo: canRedo(h), undo: () => step(undo), redo: () => step(redo),
    /** 이 세션에서 한 편집 수 (템플릿 바꾸기 확인 — MLQ02 "You changed n things") */
    changes: h.past.length,
    /** 지금 기준 revision (렌더 사이에 저장이 끝났어도 최신) */
    revisionNow: () => hr.current.baseRevision,
    /** 지금 스냅샷 (렌더 사이에 바뀌었어도 최신 — 토스트의 되돌리기가 그사이 편집이 있었는지 볼 때) */
    present: () => hr.current.present,
    /** 다른 곳(이름 바꾸기)에서 revision이 올랐다 — 장면 그래프는 그대로라 기준만 옮긴다 (다음 저장이 충돌하지 않게) */
    rebase: (rev: number) => { const next = { ...hr.current, baseRevision: rev }; hr.current = next; setH(next); },
    dispatch, apply, selection, select: setSelection,
    // 렌더 순간의 상태 (효과가 돌기 전에도 편집 직후는 "저장 안 됨")
    state: state === 'saved' && isDirty(h) ? 'unsaved' as const : state === 'unsaved' && !isDirty(h) ? 'saved' as const : state,
    error, conflict, restore, ...resolve,
  };
}
export type EditorStore = ReturnType<typeof useEditor>;

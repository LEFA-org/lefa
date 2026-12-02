// 조립 진행 저장 (10-02): 로그인했으면 서버에 (사람 × 버전), 아니면 이 기기에 (버전마다). 버전이 다르면 진행도 다르다
import { useCallback, useEffect, useRef, useState } from 'react';
import { importBuildProgress, saveBuildProgress } from '@/actions/build';

const PREFIX = 'lefa:build:';
export type LocalProgress = { revisionId: string; step: number; total: number; project: string; number: number; at: number };

const read = (revisionId: string): LocalProgress | null => {
  try {
    const raw = localStorage.getItem(PREFIX + revisionId); if (!raw) return null;
    const v = JSON.parse(raw) as Partial<LocalProgress>;
    return Number.isInteger(v.step) && v.step! >= 1 ? { revisionId, step: v.step!, total: v.total ?? 0, project: v.project ?? '', number: v.number ?? 0, at: v.at ?? 0 } : null;
  } catch { return null; /* 저장소 없음 */ }
};
const write = (p: LocalProgress) => { try { localStorage.setItem(PREFIX + p.revisionId, JSON.stringify(p)); } catch { /* 저장소 없음 */ } };
const drop = (revisionId: string) => { try { localStorage.removeItem(PREFIX + revisionId); } catch { /* 저장소 없음 */ } };
/** 이 프로젝트의 다른 버전에서 이 기기에 저장한 진행 */
export function localOthers(project: string, revisionId: string): LocalProgress[] {
  const out: LocalProgress[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i); if (!k?.startsWith(PREFIX) || k === PREFIX + revisionId) continue;
      const v = read(k.slice(PREFIX.length)); if (v && v.project === project) out.push(v);
    }
  } catch { /* 저장소 없음 */ }
  return out.sort((a, b) => b.number - a.number);
}

type Args = { projectId: string; revisionId: string; number: number; total: number; signedIn: boolean; serverStep: number | null };

/**
 * saved: 저장된 단계 (없으면 null). save(n): 단계를 넘길 때 부른다 — 로그인했으면 잠깐 모았다가 서버에 한 번.
 * device: 로그인했는데 서버에는 없고 이 기기에만 있는 진행 (계정에 옮길지 묻는다)
 */
export function useBuildProgress({ projectId, revisionId, number, total, signedIn, serverStep }: Args) {
  const [saved, setSaved] = useState<number | null>(signedIn ? serverStep : null);
  const [device, setDevice] = useState<LocalProgress | null>(null);
  const [failed, setFailed] = useState(false);
  const pending = useRef<{ step: number; timer: ReturnType<typeof setTimeout> } | null>(null);

  // 버전이 바뀌면 그 버전의 진행으로. 로그인 안 했으면 이 기기에서 읽는다 (서버가 그릴 때는 알 수 없으니 그린 뒤에)
  useEffect(() => {
    const local = read(revisionId);
    if (signedIn) {
      setSaved(serverStep);
      if (serverStep != null) { drop(revisionId); setDevice(null); } // 계정의 진행이 먼저다
      else setDevice(local && local.step <= total ? local : null);
    } else { setSaved(local && local.step <= total ? local.step : null); setDevice(null); }
  }, [revisionId, signedIn, serverStep, total]);

  const flush = useCallback(() => {
    const p = pending.current; if (!p) return; clearTimeout(p.timer); pending.current = null;
    void saveBuildProgress(revisionId, p.step).then((r) => setFailed(!r?.ok), () => setFailed(true));
  }, [revisionId]);
  useEffect(() => { const f = () => document.visibilityState === 'hidden' && flush(); document.addEventListener('visibilitychange', f); return () => { document.removeEventListener('visibilitychange', f); flush(); }; }, [flush]);

  const save = useCallback((step: number) => {
    setSaved(step);
    if (!signedIn) { write({ revisionId, step, total, project: projectId, number, at: Date.now() }); return; }
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = { step, timer: setTimeout(flush, 400) };
  }, [signedIn, revisionId, projectId, number, total, flush]);

  /** 이 기기의 진행을 계정으로 (이미 계정에 있으면 서버가 덮어쓰지 않는다) */
  const adopt = useCallback(async () => {
    if (!device) return;
    const r = await importBuildProgress([{ revisionId: device.revisionId, step: device.step }]);
    if (r?.ok) { drop(device.revisionId); setSaved(device.step); setDevice(null); }
  }, [device]);
  const discard = useCallback(() => { if (device) drop(device.revisionId); setDevice(null); }, [device]);

  return { saved, device, failed, save, adopt, discard };
}

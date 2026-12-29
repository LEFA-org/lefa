// Media Lab 대기열 (MED-02): 하나를 만드는 동안 다음 것을 걸어 둔다 — 서버는 한 사람에 한 번에 하나만 받으므로(busy) 브라우저가 기다렸다가 차례로 시작한다.
// 그리기는 이 탭이 하므로 대기열도 이 탭이 열려 있는 동안만 돈다. 걸어 둔 것은 이 기기의 localStorage에 계정과 함께 남는다(최대 QUEUE_MAX):
// Studio 안에서 화면을 옮겨도 그대로고, 탭을 닫았다 열면 "지난번에 기다리던 것"으로 보일 뿐 말없이 시작하지 않는다(사람이 "Start the queue").
// 시작은 늘 보통 길(startMedia)로 — 한도 · 혜택은 시작할 때 다시 본다. 'limit'이면 같은 종류의 남은 것을 빼고 알린다. 로그아웃 · 다른 계정이면 비운다
import { useEffect, useSyncExternalStore } from 'react';
import { startMedia } from '@/actions/media';
import { startExport } from '@/actions/media-export';
import { loadUrl, unwrap, type Loaded } from '@/lib/api';
import { decode, type Envelope } from '@api/wire';
import type { load as loadExport } from '@api/loaders/studio-media-project-export';
import type { MediaAspect, MediaFormat, MediaKind } from '@api/lib/media-config';
import type { ExportStartInput } from '@api/lib/media-export-jobs';
import type { MediaSettings } from '@api/lib/media-jobs';
import type { ExportQuality } from '@api/lib/media-export/config';
import type { Labels } from './render';

export const QUEUE_MAX = 3;
const KEY = 'lefa:media-queue';
/** 다른 탭 · 기기가 만드는 중일 때(busy) 다시 물어보는 간격 */
const POLL_MS = 5_000;

/** v2: Media Lab v2 내보내기 — 차례가 되면 프로젝트에서 시작하고(startExport) 그때의 스냅샷을 그린다 (projectId는 쓰지 않는다) */
export type QueueItem = { id: string; projectId: string; mediaProjectId?: string | null; kind: MediaKind; aspect: MediaAspect; format: MediaFormat; settings: MediaSettings; title: string; labels: Labels; at: number;
  v2?: { quality: ExportQuality; fps: number; frame: number | null; /** Photo carousel (P3): 장면마다 한 장 · 월 이미지 한도 1개 */ carousel?: boolean;
    /** 브랜드 엔딩 크레딧 (영상만) — 걸어 둘 때의 선택. 없으면 엔딩 없이 (예전에 걸어 둔 것) */ outro?: { lefa: boolean; logo: boolean };
    /** 걸어 둔 때의 판 — 차례가 와도 이것을 그린다. 없으면(예전에 걸어 둔 것) 시작할 때의 프로젝트 */ requested?: ExportStartInput['requested'] } };
export type QueueNotice = { kind: 'limit'; mediaKind: MediaKind; removed: number } | { kind: 'dropped'; title: string; error: string };
export type QueueState = { items: QueueItem[]; running: boolean; notice: QueueNotice | null; started: { jobId: string; title: string } | null };

const EMPTY: QueueState = { items: [], running: false, notice: null, started: null };
let owner: string | null = null;
/** 이 탭(이 페이지가 살아 있는 동안)에서 사람이 대기열을 켰다. 새로 고침 · 새 탭은 꺼진 채로 시작한다 */
let running = false;
let notice: QueueNotice | null = null;
let started: QueueState['started'] = null;
let snap = EMPTY;
const subs = new Set<() => void>();

function read(userId: string | null): QueueItem[] {
  if (!userId) return [];
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { userId?: string; items?: QueueItem[] } | null;
    if (s?.userId === userId && Array.isArray(s.items)) return s.items.slice(0, QUEUE_MAX);
    if (s) localStorage.removeItem(KEY); // 다른 계정의 것 — 남기지 않는다
  } catch { /* 저장소를 못 쓰는 브라우저 — 빈 대기열 */ }
  return [];
}
/** 저장하지 못했으면 false */
function write(items: QueueItem[]): boolean {
  try { if (items.length && owner) localStorage.setItem(KEY, JSON.stringify({ userId: owner, items })); else localStorage.removeItem(KEY); return true; } catch { return false; /* 같은 이유 */ }
}
function emit() {
  snap = { items: read(owner), running, notice, started };
  for (const f of subs) f();
}
function subscribe(f: () => void) { subs.add(f); return () => { subs.delete(f); }; }
// 다른 탭이 대기열을 바꿨다
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) emit(); });

function setOwner(userId: string | null) {
  if (owner === userId) return;
  owner = userId; running = false; notice = null; started = null; clearTimeout(timer);
  emit();
}

/** 화면에서: 지금 계정의 대기열 */
export function useMediaQueue(userId: string | null): QueueState {
  useEffect(() => { setOwner(userId); }, [userId]);
  return useSyncExternalStore(subscribe, () => snap, () => EMPTY);
}

/** 걸어 둔다. 똑같은 것이 이미 기다리면 또 넣지 않는다. 이 탭에서 대기열을 켜고 차례가 되면 시작한다. 'storage' = 이 기기에 둘 자리가 없다 */
export function enqueue(userId: string, item: Omit<QueueItem, 'id' | 'at'>): 'added' | 'full' | 'storage' {
  setOwner(userId);
  const items = read(userId);
  const key = JSON.stringify(item);
  if (!items.some(({ id: _id, at: _at, ...x }) => JSON.stringify(x) === key)) {
    if (items.length >= QUEUE_MAX) return 'full';
    if (!write([...items, { ...item, id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, at: Date.now() }])) return 'storage';
  }
  running = true; notice = null; started = null;
  emit(); void pump();
  return 'added';
}
export function removeQueued(id: string) { write(read(owner).filter((i) => i.id !== id)); emit(); }
/** 지난번에 기다리던 것을 이 탭에서 시작한다 */
export function resumeQueue() { running = true; notice = null; started = null; emit(); void pump(); }
export function dismissQueueNotice() { notice = null; started = null; emit(); }
/** 로그아웃: 이 기기의 대기열을 비운다 */
export function clearMediaQueue() {
  try { localStorage.removeItem(KEY); } catch { /* 저장소 없음 */ }
  owner = null; running = false; notice = null; started = null; clearTimeout(timer);
  emit();
}

/** v2 내보내기를 차례에 시작한다: 자리 잡기(startExport — 그때의 프로젝트 스냅샷을 작업에 얼려 돌려준다) → 파일을 읽어 → 이 탭에서 그린다 (lib/media/export-run) */
async function startV2(it: QueueItem, mediaProjectId: string, v2: NonNullable<QueueItem['v2']>) {
  const r = await startExport({ mediaProjectId, kind: it.kind, format: it.format, aspect: it.aspect, quality: v2.quality, fps: v2.fps, frame: v2.frame, ...(v2.carousel ? { carousel: true } : {}), ...(v2.outro ? { outro: v2.outro } : {}), ...(v2.requested ? { requested: v2.requested } : {}) });
  if (!('ok' in r)) return r;
  const path = `/studio/media/projects/${mediaProjectId}/export`;
  const res = await fetch(loadUrl('studio-media-project-export', new URL(path, location.origin), { id: mediaProjectId }), { credentials: 'same-origin' });
  const src = unwrap(decode<Envelope<Loaded<typeof loadExport>>>(await res.text()));
  (await import('./export-run')).beginExport({ jobId: r.jobId, token: r.token, revisionId: r.revisionId, kind: it.kind, aspect: it.aspect, format: it.format, settings: r.settings }, r.snapshot, src.assets, it.title);
  return { ...r, v2: true as const };
}

let timer: ReturnType<typeof setTimeout> | undefined;
let pumping = false;
let hooked = false;
const later = (ms: number) => { clearTimeout(timer); timer = setTimeout(() => void pump(), ms); };

/** 차례가 된 것을 시작한다: 이 탭이 만드는 중이면 끝날 때(onRunEnd), 다른 탭 · 기기가 만드는 중이면(busy) 조금 뒤에 다시 */
async function pump(): Promise<void> {
  clearTimeout(timer);
  if (!running || !owner || pumping) return;
  pumping = true;
  const user = owner;
  try {
    const runner = await import('./runner');
    if (!hooked) { hooked = true; runner.onRunEnd(() => later(0)); }
    if (runner.activeHere()) return;
    const [next] = read(user);
    if (!next) { running = false; return; }
    const r = next.v2 && next.mediaProjectId ? await startV2(next, next.mediaProjectId, next.v2)
      : await startMedia({ projectId: next.projectId, kind: next.kind, aspect: next.aspect, format: next.format, settings: next.settings, mediaProjectId: next.mediaProjectId ?? null });
    if (owner !== user || !running) return; // 그 사이 로그아웃 · 계정이 바뀜
    if ('ok' in r) {
      write(read(user).filter((i) => i.id !== next.id));
      if (!('v2' in r)) runner.startRun({ id: r.jobId, token: r.token, kind: next.kind, aspect: next.aspect, format: next.format, revisionId: r.revisionId, settings: next.settings, labels: next.labels, title: next.title });
      started = { jobId: r.jobId, title: next.title };
    } else if (r.code === 'busy' && 'same' in r && r.same) {
      write(read(user).filter((i) => i.id !== next.id)); // 똑같은 것이 이미 만들어지는 중 — 한 번만
      later(0);
    } else if (r.code === 'busy') {
      later(POLL_MS);
    } else if (r.code === 'limit') {
      // 이번 달 한도: 같은 종류는 모두 시작하지 못한다 — 빼고 알린다. 다른 종류는 계속
      const rest = read(user);
      write(rest.filter((i) => i.kind !== next.kind));
      notice = { kind: 'limit', mediaKind: next.kind, removed: rest.filter((i) => i.kind === next.kind).length };
      later(0);
    } else {
      // 작품이 지워졌거나 3D 모델이 없어졌다 — 그것만 빼고 계속
      write(read(user).filter((i) => i.id !== next.id));
      notice = { kind: 'dropped', title: next.title, error: r.error };
      later(0);
    }
  } catch {
    later(POLL_MS); // 네트워크 — 조금 뒤에
  } finally {
    pumping = false;
    if (owner === user && running && !read(user).length) running = false;
    emit();
  }
}

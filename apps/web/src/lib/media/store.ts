// Media Lab 결과 파일은 서버에 올리지 않는다 — 만든 기기의 브라우저(IndexedDB)에 MEDIA_CONFIG.keepDays 동안 둔다 (MED-12 라이브러리는 미정).
// 목록의 내려받기 · 작은 그림은 여기서. 다른 기기 · 지운 브라우저에서는 "이 기기에 없음"
import { MEDIA_CONFIG } from '@api/lib/media-config';

export type Stored = { jobId: string; blob: Blob; name: string; thumb: string | null; at: number };
const DB = 'lefa-media'; const STORE = 'files';

function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((res) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'jobId' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => res(null); // 사생활 보호 모드 등 — 저장 없이 그 자리 내려받기만
  });
}
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const db = await open(); if (!db) return null;
  return new Promise((res) => {
    const r = f(db.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => res(r.result); r.onerror = () => res(null);
  });
}

export const saveResult = (s: Stored) => tx('readwrite', (st) => st.put(s)).catch(() => null);
export const getResult = (jobId: string) => tx<Stored | undefined>('readonly', (st) => st.get(jobId)).then((r) => r ?? null).catch(() => null);
export const removeResult = (jobId: string) => tx('readwrite', (st) => st.delete(jobId)).catch(() => null);

/** 이 기기에 있는 것의 작은 그림 (작업 id → data URL). 보관 기간이 지난 것은 지운다 */
export async function localResults(): Promise<Map<string, { thumb: string | null; at: number }>> {
  const all = (await tx<Stored[]>('readonly', (st) => st.getAll()).catch(() => null)) ?? [];
  const old = Date.now() - MEDIA_CONFIG.keepDays * 86_400_000;
  for (const s of all) if (s.at < old) void removeResult(s.jobId);
  return new Map(all.filter((s) => s.at >= old).map((s) => [s.jobId, { thumb: s.thumb, at: s.at }]));
}

/** 캔버스 → 작은 JPEG data URL (목록 카드용, 긴 변 320px) */
export function thumbOf(src: HTMLCanvasElement | HTMLImageElement | ImageBitmap, w: number, h: number): string | null {
  try {
    const s = 320 / Math.max(w, h); const c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
    c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  } catch { return null; }
}

/** 파일 내려받기 (a[download]) */
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** 파일 이름: 작품 이름-비율.확장자 */
export const fileName = (title: string, aspect: string, format: string) =>
  `${title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'lefa-media'}-${aspect.replace(':', 'x')}.${format}`;

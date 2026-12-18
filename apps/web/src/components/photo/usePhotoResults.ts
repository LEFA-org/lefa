// 촬영 결과 목록 (로더 photo-results): 촬영 화면의 '촬영한 사진 N' · 최근 컷, 사진·3D의 'Shots N'이 읽는다. PHOTO_MODE가 꺼져 있으면 404라 아무것도 읽지 않는다.
import { useCallback, useEffect, useState } from 'react';
import { decode, type Envelope } from '@api/wire';
import type { PhotoList, PhotoResultView } from '@api/lib/photo-results';
import { loadUrl } from '@/lib/api';

export type PhotoResultsState = { count: number; last: PhotoResultView | null; list: PhotoList | null; loaded: boolean; refresh: () => void };

export function usePhotoResults(workId: string, enabled = true): PhotoResultsState {
  const [list, setList] = useState<PhotoList | null>(null); const [loaded, setLoaded] = useState(false); const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!enabled) return; let dead = false;
    (async () => {
      try {
        const res = await fetch(loadUrl('photo-results', new URL(window.location.href), { id: workId }), { credentials: 'same-origin' });
        const env = decode<Envelope<PhotoList>>(await res.text());
        if (!dead && 'data' in env) setList(env.data);
      } catch { /* 목록을 못 읽어도 촬영은 된다 */ } finally { if (!dead) setLoaded(true); }
    })();
    return () => { dead = true; };
  }, [workId, enabled, tick]);
  const refresh = useCallback(() => setTick((n) => n + 1), []);
  return { count: list?.count ?? 0, last: list?.results.find((r) => r.url) ?? null, list, loaded, refresh };
}

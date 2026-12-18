// 촬영 결과 목록 (로더 photo-results) 한 번 읽기 — S4 · S5가 열 때마다 최신을 읽는다 (다른 탭에서 바뀐 것을 비교하려고). 실패하면 null
import { decode, type Envelope } from '@api/wire';
import type { PhotoList } from '@api/lib/photo-results';
import { loadUrl } from '@/lib/api';

export async function fetchPhotoList(workId: string): Promise<PhotoList | null> {
  try {
    const res = await fetch(loadUrl('photo-results', new URL(window.location.href), { id: workId }), { credentials: 'same-origin', cache: 'no-store' });
    const env = decode<Envelope<PhotoList>>(await res.text());
    return 'data' in env ? env.data : null;
  } catch { return null; }
}

// 내보내기가 사진을 풀 때의 순수 계산 (P0 사진 · 영상 입력 안정화): 풀 크기 · 한꺼번에 들고 있는 그림 수 한도.
// 1,200만 화소 사진 한 장을 풀면 약 48 MB(가로 × 세로 × 4)라 40장이면 2 GB — 출력 크기에 맞춰 줄여 풀고, 오래 안 쓴 것은 닫는다. 브라우저 쪽은 apps/web/src/lib/media/photo-bitmap · scene-render
// 순수 함수라 서버 테스트가 읽는다 (숫자는 ../media-physical-config의 TBD)
import { PHOTO_DECODE_LONG_SIDE_FACTOR, PHOTOS_DECODED_MAX } from '../media-physical-config';

type Size = { width: number; height: number };

/**
 * 사진을 풀 크기. 원본이 이미 그 크기 이하면 null (줄이지 않고 그대로 푼다 — 키우지 않는다).
 * 두 값 중 큰 쪽을 쓴다: ① 긴 변이 출력 긴 변의 factor배 ② 출력을 꽉 채워(cover) 가장 크게 확대(zoom)했을 때 그려지는 크기.
 * ②가 있어서 가로 사진을 세로 영상에 채워 넣거나 확대해도 풀 때보다 크게 늘려 그리는 일이 없다 (그린 화소 수가 원본에서 바로 그릴 때와 같다)
 */
export function photoDecodeSize(src: Size, out: Size, zoom = 1, factor = PHOTO_DECODE_LONG_SIDE_FACTOR): Size | null {
  if (!(src.width > 0 && src.height > 0 && out.width > 0 && out.height > 0)) return null;
  const byLongSide = (factor * Math.max(out.width, out.height)) / Math.max(src.width, src.height);
  const byCover = Math.max(out.width / src.width, out.height / src.height) * Math.max(1, zoom);
  const scale = Math.max(byLongSide, byCover);
  if (scale >= 1) return null;
  return { width: Math.max(1, Math.round(src.width * scale)), height: Math.max(1, Math.round(src.height * scale)) };
}

/** 사진 장면이 쓰는 가장 큰 확대 (mediaMotion의 zoomFrom · zoomTo 중 큰 값, 없으면 1). fromFit이면 zoomFrom은 쓰지 않는다 — zoomTo가 fill(cover)에 대한 배율이라 byCover와 같은 기준이다 */
export function maxMediaZoom(scenes: readonly { mediaMotion: { zoomFrom: number; zoomTo: number; fromFit?: boolean } | null }[]): number {
  let z = 1;
  for (const s of scenes) if (s.mediaMotion) z = Math.max(z, s.mediaMotion.fromFit ? 1 : s.mediaMotion.zoomFrom, s.mediaMotion.zoomTo);
  return z;
}

/**
 * 풀어 둔 그림을 최대 max개만 들고 있는 캐시 (가장 오래 안 쓴 것부터 닫는다). 같은 id를 동시에 부르면 한 번만 푼다.
 * 부르는 쪽은 get()이 돌려준 그림을 그 자리에서 바로 쓴다 (다음 get까지 기다리며 들고 있지 않는다) — 그래야 닫힌 그림을 그리지 않는다
 */
export class BitmapCache<T> {
  private done = new Map<string, T>();
  private pending = new Map<string, Promise<T>>();
  private gone = false;
  /** 지금까지 푼 횟수 · 한꺼번에 들고 있던 가장 많은 수 (측정 · 테스트) */
  decodes = 0; peak = 0;
  constructor(private load: (id: string) => Promise<T>, private close: (v: T) => void, readonly max: number = PHOTOS_DECODED_MAX) {}
  get size() { return this.done.size; }
  async get(id: string): Promise<T> {
    const hit = this.done.get(id);
    if (hit !== undefined) { this.done.delete(id); this.done.set(id, hit); return hit; }
    let p = this.pending.get(id);
    if (!p) {
      p = this.load(id).then((v) => {
        this.pending.delete(id); this.decodes++;
        if (this.gone) { this.close(v); return v; }
        this.done.set(id, v);
        while (this.done.size > Math.max(1, this.max)) {
          const [oldest, bitmap] = this.done.entries().next().value as [string, T];
          if (oldest === id) break;
          this.done.delete(oldest); this.close(bitmap);
        }
        this.peak = Math.max(this.peak, this.done.size);
        return v;
      }, (e) => { this.pending.delete(id); throw e; });
      this.pending.set(id, p);
    }
    return p;
  }
  /** 다 닫는다 (내보내기가 끝났을 때). 풀던 중인 것은 풀리는 대로 닫는다 */
  clear() {
    this.gone = true;
    for (const v of this.done.values()) this.close(v);
    this.done.clear();
  }
}

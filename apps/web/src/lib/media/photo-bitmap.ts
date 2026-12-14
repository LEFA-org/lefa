// 내보내기 · 썸네일 · 품질 점검이 사진을 푸는 길 (P0 사진 · 영상 입력 안정화): 출력 크기에 맞춰 줄여 풀어 메모리를 줄인다.
// 크기 계산은 @api/lib/media-export/photo-decode (순수 — 서버 테스트가 읽는다). 줄일 수 없으면(크기를 못 읽거나 브라우저가 줄여 풀기를 못 하면) 예전처럼 원본 크기로 푼다
import { photoDecodeSize } from '@api/lib/media-export/photo-decode';
import { PHOTO_DECODE_ASPECT_TOLERANCE } from '@api/lib/media-physical-config';

type Size = { width: number; height: number };

/** 사진 파일의 (회전을 적용한) 가로 · 세로: 이미지 요소의 머리만 읽는다 — 전체를 풀지 않는다. 못 읽으면 null */
async function probeSize(blob: Blob): Promise<Size | null> {
  const url = URL.createObjectURL(blob); const img = new Image();
  try {
    await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('unreadable')); img.src = url; });
    return img.naturalWidth > 0 && img.naturalHeight > 0 ? { width: img.naturalWidth, height: img.naturalHeight } : null;
  } catch { return null; } finally { img.removeAttribute('src'); URL.revokeObjectURL(url); }
}

/** 같은 가로세로 비율인가 (허용치는 설정) — 줄여 푼 그림이 회전을 잘못 읽지 않았는지. 가로만 주고 세로는 브라우저가 정하게 해야 이 검사가 의미가 있다 */
const sameAspect = (a: Size, b: Size) => Math.abs(a.width / a.height - b.width / b.height) <= PHOTO_DECODE_ASPECT_TOLERANCE * (b.width / b.height);

/**
 * 사진 하나를 출력(out) 크기에 맞춰 푼다. zoom = 이 사진이 쓰는 가장 큰 확대. 가로(resizeWidth)만 정하고 세로는 브라우저가 비율대로 (EXIF 회전이 있는 세로 사진도 그 회전을 적용한 비율로).
 * 풀린 그림의 가로 · 세로로 그리는 쪽이 비율을 계산하므로(coverRect · containRect) 크기가 줄어도 그려지는 모습은 같다
 */
export async function decodePhoto(blob: Blob, out: Size, zoom = 1): Promise<ImageBitmap> {
  const src = await probeSize(blob);
  const to = src ? photoDecodeSize(src, out, zoom) : null;
  if (!src || !to) return createImageBitmap(blob);
  try {
    const bmp = await createImageBitmap(blob, { resizeWidth: to.width, resizeQuality: 'high' });
    if (sameAspect({ width: bmp.width, height: bmp.height }, src)) return bmp;
    bmp.close(); // 브라우저가 회전을 달리 해석했다 — 원본 크기로 다시
  } catch { /* 줄여 풀기를 못 하는 브라우저 — 아래에서 원본 크기로 */ }
  return createImageBitmap(blob);
}

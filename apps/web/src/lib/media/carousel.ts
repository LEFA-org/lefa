// Photo carousel (실물 창작자 P3)의 받기: 슬라이드 이름 · zip 묶기 · 낱장 받기 · Web Share(파일). 모두 이 기기 안에서 — 서버에 올리지 않는다.
// zip은 저장만 하는 쓰기(@api/lib/zip-store — 새 라이브러리 없음): PNG · JPG는 이미 압축된 파일이다
import { mediaFileName } from '@api/lib/media-outputs-config';
import { unzipStore, zipStore } from '@api/lib/zip-store';

/** 슬라이드 파일 이름: 작품이름-4x5-slide-01.png (장수에 맞춰 0을 채운다) */
export function slideFileName(title: string, aspect: string, index: number, total: number, format: string): string {
  const base = mediaFileName(title, aspect, format).replace(/\.\w+$/, '');
  return `${base}-slide-${String(index + 1).padStart(Math.max(2, String(total).length), '0')}.${format}`;
}
/** zip 파일 이름: 작품이름-4x5.zip */
export const zipFileName = (title: string, aspect: string): string => mediaFileName(title, aspect, 'zip');

/** 슬라이드들을 zip 하나로 (순서 그대로). 만들지 못하면(메모리 부족 등) 던진다 — 부르는 쪽이 "This browser can’t make a .zip file"로 알린다 */
export async function buildZip(slides: readonly Blob[], names: readonly string[]): Promise<Blob> {
  const entries = [];
  for (let i = 0; i < slides.length; i++) entries.push({ name: names[i]!, data: new Uint8Array(await slides[i]!.arrayBuffer()) });
  const out = zipStore(entries);
  return new Blob([out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer], { type: 'application/zip' });
}
/** (확인용) zip 안의 파일 이름 · 크기 */
export async function listZip(zip: Blob): Promise<{ name: string; bytes: number }[]> {
  return unzipStore(new Uint8Array(await zip.arrayBuffer())).map((e) => ({ name: e.name, bytes: e.data.length }));
}

/** 이 브라우저가 파일 공유(Web Share)를 되는가 — 폰에서 사진 앱에 저장하는 길. 지원하지 않으면 Share 단추를 뺀다 */
export function canShareFiles(files: File[]): boolean {
  try { return typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && typeof navigator.share === 'function' && navigator.canShare({ files }); } catch { return false; }
}
/** 공유 시트를 연다 (사용자가 누른 안에서만). 사용자가 닫은 것(AbortError)은 실패가 아니다 */
export async function shareSlides(files: File[], title: string): Promise<'shared' | 'cancelled' | 'failed'> {
  try { await navigator.share({ files, title }); return 'shared'; } catch (e) { return e instanceof DOMException && e.name === 'AbortError' ? 'cancelled' : 'failed'; }
}

import { randomUUID } from 'node:crypto';
import { media } from '@lefa/db';
import { db } from './db';
import { imageSize } from './image';
import { put } from './storage';

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

export type SaveResult = { ok: true; id: string; key: string } | { ok: false; error: string };

/** 올린 이미지 하나를 저장하고 media 행을 만든다. 내용(바이트)으로 형식을 확인한다 — 확장자는 믿지 않는다 */
export async function saveImage(ownerId: string, file: File, kind: 'image' | 'render' | 'snapshot' = 'image'): Promise<SaveResult> {
  if (file.size > MAX_IMAGE_BYTES) return { ok: false, error: `${file.name} is larger than 20 MB.` };
  const bytes = Buffer.from(await file.arrayBuffer());
  const info = imageSize(bytes);
  if (!info || !info.width || !info.height) return { ok: false, error: `${file.name} isn’t a JPEG, PNG, WebP or GIF image.` };
  const key = `media/${ownerId}/${randomUUID()}.${info.ext}`;
  await put(key, bytes);
  const [m] = await db.insert(media).values({ ownerId, kind, storageKey: key, mime: info.mime, width: info.width, height: info.height, bytes: bytes.length }).returning({ id: media.id });
  return { ok: true, id: m!.id, key };
}

/** data:image/png;base64,... (3D 스냅샷) → File */
export function dataUrlFile(dataUrl: string, name: string): File | null {
  const m = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
  return m ? new File([Buffer.from(m[2]!, 'base64')], name, { type: m[1] }) : null;
}

export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const MAX_PDF_BYTES = 50 * 1024 * 1024;

/** 사진이나 동영상 (MP4 · WebM). 동영상은 바이트로 형식을 확인하고 길이(초)는 브라우저가 읽어 보낸 값을 쓴다 */
export async function saveMedia(ownerId: string, file: File, durationS: number | null = null): Promise<SaveResult> {
  if (!file.type.startsWith('video/')) return saveImage(ownerId, file);
  if (file.size > MAX_VIDEO_BYTES) return { ok: false, error: `${file.name} is larger than 100 MB.` };
  const bytes = Buffer.from(await file.arrayBuffer());
  const mp4 = bytes.subarray(4, 8).toString('latin1') === 'ftyp';
  const webm = bytes.readUInt32BE(0) === 0x1a45dfa3;
  if (!mp4 && !webm) return { ok: false, error: `${file.name} isn’t an MP4 or WebM video.` };
  const ext = mp4 ? 'mp4' : 'webm';
  const key = `media/${ownerId}/${randomUUID()}.${ext}`;
  await put(key, bytes);
  const [m] = await db.insert(media).values({ ownerId, kind: 'video', storageKey: key, mime: `video/${ext}`, bytes: bytes.length, durationS: durationS && durationS > 0 ? durationS : null }).returning({ id: media.id });
  return { ok: true, id: m!.id, key };
}

/** 설명서 PDF (media.kind = document) */
export async function savePdf(ownerId: string, file: File): Promise<SaveResult> {
  if (file.size > MAX_PDF_BYTES) return { ok: false, error: `${file.name} is larger than 50 MB.` };
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') return { ok: false, error: `${file.name} isn’t a PDF.` };
  const key = `media/${ownerId}/${randomUUID()}.pdf`;
  await put(key, bytes);
  const [m] = await db.insert(media).values({ ownerId, kind: 'document', storageKey: key, mime: 'application/pdf', bytes: bytes.length }).returning({ id: media.id });
  return { ok: true, id: m!.id, key };
}

import 'server-only';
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

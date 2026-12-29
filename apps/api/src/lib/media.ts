import { randomUUID } from 'node:crypto';
import { media } from '@lefa/db';
import { checkAudio } from './audio-file';
import { db } from './db';
import { imageSize } from './image';
import { AUDIO_MAX_BYTES, AUDIO_MAX_MB, fillParams } from './media-project-config';
import { readMedia } from './media-files';
import { VIDEO_UNREADABLE } from './media-physical-config';
import { stripImageMetadata } from './strip-meta';
import { stripVideoMetadata } from './strip-video';
import { put } from './storage';

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

/** info: 동영상이면 파일 머리에서 읽은 코덱 · 크기 · 길이 (Media Lab의 내보내기 확인이 쓴다) */
export type SaveResult = { ok: true; id: string; key: string; info?: { codec: string | null; width: number | null; height: number | null; durationS: number | null } } | { ok: false; error: string };

export type CheckedImage = { name: string; bytes: Buffer; width: number; height: number; mime: string; ext: string };

/** 저장하기 전에 확인만: 크기 한도와 내용(바이트)으로 형식 · 가로세로를 읽는다 — 확장자는 믿지 않는다 */
export async function checkImage(file: File): Promise<{ ok: true; image: CheckedImage } | { ok: false; error: string }> {
  if (file.size > MAX_IMAGE_BYTES) return { ok: false, error: `${file.name} is larger than 20 MB.` };
  const bytes = Buffer.from(await file.arrayBuffer());
  const info = imageSize(bytes);
  // 구조를 끝까지 못 읽는 파일은 위치 정보를 지웠다고 할 수 없어 받지 않는다 (lib/strip-meta)
  if (!info || !info.width || !info.height || !stripImageMetadata(bytes, info.mime)) return { ok: false, error: `${file.name} isn’t a JPEG, PNG, WebP or GIF image.` };
  return { ok: true, image: { name: file.name, bytes, ...info } };
}

/** 확인한 이미지 파일만 저장한다 (행은 부르는 쪽이 — 다듬은 사진 · 적용한 결과는 같은 tx에서 넣는다) */
export async function putImage(ownerId: string, img: CheckedImage): Promise<{ key: string; bytes: number }> {
  const key = `media/${ownerId}/${randomUUID()}.${img.ext}`;
  const bytes = stripImageMetadata(img.bytes, img.mime); // 위치 · 기기 정보는 남기지 않는다
  if (!bytes) throw new Error('putImage: unreadable image (checkImage should have refused it)');
  await put(key, bytes);
  return { key, bytes: bytes.length };
}

/** 확인한 이미지를 저장하고 media 행을 만든다 */
export async function storeImage(ownerId: string, img: CheckedImage, kind: 'image' | 'render' | 'snapshot' = 'image'): Promise<{ id: string; key: string }> {
  const { key, bytes } = await putImage(ownerId, img);
  const [m] = await db.insert(media).values({ ownerId, kind, storageKey: key, mime: img.mime, width: img.width, height: img.height, bytes }).returning({ id: media.id });
  return { id: m!.id, key };
}

/** 올린 이미지 하나를 확인하고 저장한다 */
export async function saveImage(ownerId: string, file: File, kind: 'image' | 'render' | 'snapshot' = 'image'): Promise<SaveResult> {
  const c = await checkImage(file);
  if (!c.ok) return c;
  return { ok: true, ...(await storeImage(ownerId, c.image, kind)) };
}

/** data:image/png;base64,... (3D 스냅샷) → File */
export function dataUrlFile(dataUrl: string, name: string): File | null {
  const m = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,(.+)$/);
  return m ? new File([Buffer.from(m[2]!, 'base64')], name, { type: m[1] }) : null;
}

export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const MAX_PDF_BYTES = 50 * 1024 * 1024;
export const MAX_AUDIO_BYTES = AUDIO_MAX_BYTES;

/**
 * 사진이나 동영상 (MP4 · MOV · WebM). 동영상은 바이트로 형식을 확인하고 (MOV도 MP4와 같은 ftyp 머리 — 그대로 .mp4로 둔다), 크기 · 길이는 파일 머리에서 읽는다 (못 읽으면 브라우저가 보낸 길이).
 * 위치 · 기기 · 찍은 때는 사진처럼 지운다(strip-video). 서버는 영상을 다시 만들지 않는다 — poster는 브라우저가 그려 보낸 첫 화면 이미지
 */
export async function saveMedia(ownerId: string, file: File, durationS: number | null = null, poster: File | null = null): Promise<SaveResult> {
  if (!file.type.startsWith('video/')) return saveImage(ownerId, file);
  if (file.size > MAX_VIDEO_BYTES) return { ok: false, error: `${file.name} is larger than 100 MB.` };
  const bytes = Buffer.from(await file.arrayBuffer());
  const mp4 = bytes.subarray(4, 8).toString('latin1') === 'ftyp';
  const webm = bytes.length >= 4 && bytes.readUInt32BE(0) === 0x1a45dfa3;
  if (!mp4 && !webm) return { ok: false, error: `${file.name} isn’t an MP4, MOV or WebM video.` };
  const ext = mp4 ? 'mp4' : 'webm';
  const info = readMedia(bytes);
  // MP4 · MOV는 영상 트랙까지 읽혀야 받는다 (ftyp만 있는 파일 · moov가 없는 파일 · 상자가 너무 많은 파일은 거절 — 서버가 대신 고치지 않는다)
  if (mp4 && !(info?.format === 'mp4' && info.video)) return { ok: false, error: fillParams(VIDEO_UNREADABLE, { name: file.name }) };
  const size = info?.format === 'mp4' ? info.video : info?.format === 'webm' ? info : null;
  const seconds = (info?.format === 'mp4' || info?.format === 'webm') && info.durationSec ? info.durationSec : durationS;
  // 포스터가 이미지가 아니면 포스터 없이 올린다 (영상은 그대로 받는다)
  const still = poster && poster.size ? await checkImage(poster) : null;
  const posterId = still?.ok ? (await storeImage(ownerId, still.image)).id : null;
  stripVideoMetadata(bytes, ext);
  const key = `media/${ownerId}/${randomUUID()}.${ext}`;
  await put(key, bytes);
  const [m] = await db.insert(media).values({ ownerId, kind: 'video', storageKey: key, mime: `video/${ext}`, bytes: bytes.length, width: size?.width || null, height: size?.height || null,
    durationS: seconds && seconds > 0 ? seconds : null, posterMediaId: posterId }).returning({ id: media.id });
  const codec = info?.format === 'mp4' ? info.video?.codec ?? null : info?.format === 'webm' ? info.codec : null;
  return { ok: true, id: m!.id, key, info: { codec, width: size?.width || null, height: size?.height || null, durationS: seconds && seconds > 0 ? seconds : null } };
}

/**
 * 음원 (media.kind = audio, Media Lab v2 프로젝트의 음악). 확장자 · MIME · 파일 머리를 모두 본다 (lib/audio-file). 서버는 소리를 다시 만들지 않는다.
 * 길이는 머리로 알 수 있으면 그것(M4A · WAV), 아니면 브라우저가 풀어 본 길이(durationS)
 */
export async function saveAudio(ownerId: string, file: File, durationS: number | null = null): Promise<SaveResult> {
  if (file.size > MAX_AUDIO_BYTES) return { ok: false, error: `${file.name} is larger than ${AUDIO_MAX_MB} MB.` };
  const bytes = Buffer.from(await file.arrayBuffer());
  const c = checkAudio(file.name, file.type, bytes);
  if (!c.ok) return c;
  const seconds = c.audio.seconds ?? (durationS !== null && Number.isFinite(durationS) && durationS > 0 && durationS < 24 * 3600 ? durationS : null);
  const key = `media/${ownerId}/${randomUUID()}.${c.audio.ext}`;
  await put(key, bytes);
  const [m] = await db.insert(media).values({ ownerId, kind: 'audio', storageKey: key, mime: c.audio.mime, bytes: bytes.length, durationS: seconds }).returning({ id: media.id });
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

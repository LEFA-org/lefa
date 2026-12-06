// 올린 음원 확인 (Media Lab v2 · Audio): 확장자 · 브라우저가 보낸 MIME · 파일 머리(바이트)가 같은 형식을 말해야 받는다. 순수 — DB · 저장소 없음.
// 받는 것: MP3 · AAC(ADTS) · M4A(MP4 음원) · WAV · OGG(Vorbis · Opus). 길이는 싸게 알 수 있을 때만 (M4A mvhd · WAV 머리) — 나머지는 브라우저가 풀어 본 값
import { AUDIO_MAX_BYTES, AUDIO_MAX_MB } from './media-project-config';
import { readMp4 } from './media-files';

export type AudioFormat = 'mp3' | 'aac' | 'm4a' | 'wav' | 'ogg';
/** 형식마다: 저장할 확장자 · 내보낼 MIME · 받는 확장자 · 받는 MIME (브라우저마다 다르게 보낸다) */
export const AUDIO_FORMATS: Record<AudioFormat, { ext: string; mime: string; exts: string[]; mimes: string[] }> = {
  mp3: { ext: 'mp3', mime: 'audio/mpeg', exts: ['mp3'], mimes: ['audio/mpeg', 'audio/mp3', 'audio/mpeg3', 'audio/x-mpeg-3', 'audio/x-mp3'] },
  aac: { ext: 'aac', mime: 'audio/aac', exts: ['aac'], mimes: ['audio/aac', 'audio/x-aac', 'audio/aacp', 'audio/x-hx-aac-adts'] },
  m4a: { ext: 'm4a', mime: 'audio/mp4', exts: ['m4a', 'aac'], mimes: ['audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/x-aac'] },
  wav: { ext: 'wav', mime: 'audio/wav', exts: ['wav'], mimes: ['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave'] },
  ogg: { ext: 'ogg', mime: 'audio/ogg', exts: ['ogg', 'oga', 'opus'], mimes: ['audio/ogg', 'audio/opus', 'audio/x-opus+ogg', 'audio/vorbis', 'application/ogg'] },
};
/** 브라우저가 모를 때 보내는 MIME — 이때는 확장자와 머리로만 본다 */
const UNKNOWN_MIME = new Set(['', 'application/octet-stream']);

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));

/** 파일 머리로 형식을 알아낸다. 모르면 null */
export function sniffAudio(b: Uint8Array): AudioFormat | null {
  if (b.length < 12) return null;
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WAVE') return 'wav';
  if (ascii(b, 0, 4) === 'OggS') return 'ogg';
  if (ascii(b, 4, 4) === 'ftyp') return 'm4a';
  if (ascii(b, 0, 3) === 'ID3') return 'mp3';
  // 프레임 동기 11비트: MPEG 레이어 III → MP3, 레이어 00(ADTS) → AAC
  if (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0) {
    const layer = (b[1]! >> 1) & 0x03;
    if (layer === 0x01) return 'mp3';
    if (layer === 0x00 && (b[1]! & 0xf0) === 0xf0) return 'aac';
  }
  return null;
}

/** WAV 머리의 길이 (초): fmt의 byteRate · data의 크기. 읽지 못하면 null */
export function wavSeconds(b: Uint8Array): number | null {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let byteRate = 0;
  for (let at = 12; at + 8 <= b.length;) {
    const id = ascii(b, at, 4); const size = d.getUint32(at + 4, true);
    if (id === 'fmt ' && at + 16 <= b.length) byteRate = d.getUint32(at + 16, true);
    if (id === 'data') return byteRate > 0 ? Math.min(size, b.length - at - 8) / byteRate : null;
    at += 8 + size + (size & 1);
  }
  return null;
}

export type CheckedAudio = { format: AudioFormat; ext: string; mime: string; seconds: number | null };

/** 크기 · 확장자 · MIME · 머리 확인. 안 되면 사람에게 보일 한 줄 (파일 이름을 넣는다) */
export function checkAudio(name: string, type: string, bytes: Uint8Array): { ok: true; audio: CheckedAudio } | { ok: false; error: string } {
  if (bytes.length > AUDIO_MAX_BYTES) return { ok: false, error: `${name} is larger than ${AUDIO_MAX_MB} MB.` };
  const format = sniffAudio(bytes);
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
  const mime = type.split(';')[0]!.trim().toLowerCase();
  const f = format ? AUDIO_FORMATS[format] : null;
  if (!f || !f.exts.includes(ext) || !(UNKNOWN_MIME.has(mime) || f.mimes.includes(mime))) return { ok: false, error: `${name} isn’t an MP3, M4A, WAV or OGG music file.` };
  let seconds: number | null = null;
  if (format === 'm4a') {
    const info = readMp4(bytes);
    if (!info?.audio) return { ok: false, error: `${name} has no sound in it.` };
    seconds = info.durationSec > 0 ? info.durationSec : null;
  } else if (format === 'wav') seconds = wavSeconds(bytes);
  return { ok: true, audio: { format: format!, ext: f.ext, mime: f.mime, seconds } };
}

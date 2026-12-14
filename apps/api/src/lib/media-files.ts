// Media Lab 결과 파일의 머리 읽기 (S2 · MED-07): 브라우저가 만든 PNG · JPG · MP4 · WebM이 정말 그 형식 · 크기인지.
// 테스트와 E2E(node가 .ts를 그대로 읽는다 — 타입만 지우면 되는 문법만 쓴다)가 실제 바이트로 확인한다. 의존성은 순수 설정 파일 하나 (그래서 .ts를 붙여 읽는다)
import { MP4_MAX_BOXES } from './media-physical-config.ts';
export type PngInfo = { format: 'png'; width: number; height: number; alpha: boolean; complete: boolean };
export type JpegInfo = { format: 'jpg'; width: number; height: number };
export type Mp4Info = {
  format: 'mp4'; brand: string; durationSec: number; fastStart: boolean;
  video: { codec: string; width: number; height: number; frames: number; profile: number | null; level: number | null } | null;
  /** 첫 소리 트랙 (mp4a · Opus …). frames = 표본(압축 묶음) 수 */
  audio: { codec: string; channels: number; sampleRate: number; frames: number } | null;
};
export type WebmInfo = { format: 'webm'; docType: string; codec: string | null; width: number | null; height: number | null; durationSec: number | null };
export type MediaInfo = PngInfo | JpegInfo | Mp4Info | WebmInfo;

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));

/** 앞 몇 바이트로 형식을 알아내 읽는다. 모르는 형식 · 깨진 파일은 null */
export function readMedia(b: Uint8Array): MediaInfo | null {
  try {
    if (PNG_SIG.every((v, i) => b[i] === v)) return readPng(b);
    if (b[0] === 0xff && b[1] === 0xd8) return readJpeg(b);
    if (ascii(b, 4, 4) === 'ftyp') return readMp4(b);
    if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return readWebm(b);
  } catch { /* 깨진 파일 */ }
  return null;
}

export function readPng(b: Uint8Array): PngInfo | null {
  if (!PNG_SIG.every((v, i) => b[i] === v) || ascii(b, 12, 4) !== 'IHDR') return null;
  const d = view(b);
  const colorType = b[25]!;
  // 4: 회색+알파, 6: RGBA. 끝은 IEND 덩어리(길이 0 + 'IEND' + CRC)
  return { format: 'png', width: d.getUint32(16), height: d.getUint32(20), alpha: colorType === 4 || colorType === 6, complete: ascii(b, b.length - 8, 4) === 'IEND' };
}

export function readJpeg(b: Uint8Array): JpegInfo | null {
  const d = view(b);
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1]!;
    // SOF0 ~ SOF15 (DHT C4 · JPG C8 · DAC CC 빼고): 높이 · 너비
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { format: 'jpg', height: d.getUint16(i + 5), width: d.getUint16(i + 7) };
    i += 2 + d.getUint16(i + 2);
  }
  return null;
}

type Box = { type: string; start: number; body: number; end: number };
/** from ~ to 안의 상자를 하나씩 (배열로 펼치지 않는다). 한 단계에서 MP4_MAX_BOXES개를 넘으면 던진다 — readMp4가 null로 바꾼다 */
function* boxes(b: Uint8Array, from: number, to: number): Generator<Box> {
  const d = view(b);
  let i = from; let n = 0;
  while (i + 8 <= to) {
    if (++n > MP4_MAX_BOXES) throw new Error('too many boxes');
    let size = d.getUint32(i); const type = ascii(b, i + 4, 4); let body = i + 8;
    if (size === 1) { size = Number(d.getBigUint64(i + 8)); body = i + 16; } else if (size === 0) size = to - i;
    if (size < 8 || i + size > to) return;
    yield { type, start: i, body, end: i + size };
    i += size;
  }
}
function find(list: Iterable<Box>, type?: string): Box | undefined {
  for (const x of list) if (type === undefined || x.type === type) return x;
  return undefined;
}
const child = (b: Uint8Array, box: Box | undefined, type: string) => (box ? find(boxes(b, box.body, box.end), type) : undefined);
const path = (b: Uint8Array, root: Box | undefined, ...types: string[]) => types.reduce<Box | undefined>((at, t) => child(b, at, t), root);

/** MP4 · MOV 머리. 상자가 너무 많거나 깨졌으면 null (던지지 않는다 — 음원 확인도 바로 부른다) */
export function readMp4(b: Uint8Array): Mp4Info | null {
  try { return readMp4Boxes(b); } catch { return null; }
}

function readMp4Boxes(b: Uint8Array): Mp4Info | null {
  const d = view(b);
  // 맨 위는 moov를 찾으면 멈춘다 (뒤의 상자는 읽지 않는다). mdat가 moov보다 먼저 나왔는지만 기억한다
  let ftyp: Box | undefined; let moov: Box | undefined; let mdatFirst = false;
  for (const x of boxes(b, 0, b.length)) {
    if (x.type === 'ftyp') ftyp ??= x; else if (x.type === 'mdat') mdatFirst = true; else if (x.type === 'moov') { moov = x; break; }
  }
  if (!ftyp || !moov) return null;
  const mvhd = child(b, moov, 'mvhd');
  let durationSec = 0;
  if (mvhd) {
    const v1 = b[mvhd.body] === 1;
    const scale = d.getUint32(mvhd.body + (v1 ? 20 : 12));
    const dur = v1 ? Number(d.getBigUint64(mvhd.body + 24)) : d.getUint32(mvhd.body + 16);
    durationSec = scale ? dur / scale : 0;
  }
  let video: Mp4Info['video'] = null;
  for (const trak of boxes(b, moov.body, moov.end)) {
    if (trak.type !== 'trak') continue;
    const hdlr = path(b, trak, 'mdia', 'hdlr');
    if (!hdlr || ascii(b, hdlr.body + 8, 4) !== 'vide') continue;
    const stbl = path(b, trak, 'mdia', 'minf', 'stbl');
    const stsd = child(b, stbl, 'stsd'); const stsz = child(b, stbl, 'stsz');
    if (!stsd) continue;
    // stsd: 버전 · 플래그(4) + 항목 수(4), 그 뒤 첫 항목 (시각 표본: 헤더 8 + 예약 · 참조 16 + 미리 정한 12 → 너비 · 높이)
    const entry = find(boxes(b, stsd.body + 8, stsd.end));
    if (!entry) continue;
    const avcC = entry.type === 'avc1' || entry.type === 'avc3' ? find(boxes(b, entry.body + 78, entry.end), 'avcC') : undefined;
    video = {
      codec: entry.type, width: d.getUint16(entry.body + 24), height: d.getUint16(entry.body + 26),
      frames: stsz ? d.getUint32(stsz.body + 8) : 0,
      profile: avcC ? b[avcC.body + 1]! : null, level: avcC ? b[avcC.body + 3]! : null,
    };
    break;
  }
  // 첫 소리 트랙 (음원 표본: 헤더 8 + 예약 8 → 채널 수 · 표본 크기 · 예약 4 · 표본 빈도 16.16)
  let audio: Mp4Info['audio'] = null;
  for (const trak of boxes(b, moov.body, moov.end)) {
    if (trak.type !== 'trak') continue;
    const hdlr = path(b, trak, 'mdia', 'hdlr');
    if (!hdlr || ascii(b, hdlr.body + 8, 4) !== 'soun') continue;
    const stbl = path(b, trak, 'mdia', 'minf', 'stbl');
    const stsd = child(b, stbl, 'stsd'); const stsz = child(b, stbl, 'stsz');
    const entry = stsd ? find(boxes(b, stsd.body + 8, stsd.end)) : undefined;
    if (!entry) continue;
    audio = { codec: entry.type, channels: d.getUint16(entry.body + 16), sampleRate: d.getUint32(entry.body + 24) >>> 16, frames: stsz ? d.getUint32(stsz.body + 8) : 0 };
    break;
  }
  return { format: 'mp4', brand: ascii(b, ftyp.body, 4), durationSec, fastStart: !mdatFirst, video, audio };
}

// ── WebM (EBML): 머리 · Info · Tracks만 읽는다. 크기를 모르는 요소(MediaRecorder가 쓴다)는 안으로 들어가고, Cluster에서 멈춘다
const EBML = 0x1a45dfa3, DOCTYPE = 0x4282, SEGMENT = 0x18538067, INFO = 0x1549a966, SCALE = 0x2ad7b1, DURATION = 0x4489,
  TRACKS = 0x1654ae6b, ENTRY = 0xae, CODEC = 0x86, VIDEO = 0xe0, WIDTH = 0xb0, HEIGHT = 0xba, CLUSTER = 0x1f43b675;
const MASTER = new Set([EBML, SEGMENT, INFO, TRACKS, ENTRY, VIDEO]);

function vint(b: Uint8Array, i: number, keepMarker: boolean): { value: number; len: number; unknown: boolean } {
  const first = b[i]!;
  let len = 1; while (len <= 8 && !(first & (0x80 >> (len - 1)))) len++;
  if (len > 8) throw new Error('bad vint');
  let value = keepMarker ? first : first & (0xff >> len); let ones = value === (0xff >> len);
  for (let k = 1; k < len; k++) { value = value * 256 + b[i + k]!; if (b[i + k] !== 0xff) ones = false; }
  return { value, len, unknown: !keepMarker && ones };
}

export function readWebm(b: Uint8Array): WebmInfo | null {
  const d = view(b);
  const out: WebmInfo = { format: 'webm', docType: '', codec: null, width: null, height: null, durationSec: null };
  let scale = 1_000_000; let duration: number | null = null;
  const walk = (from: number, to: number): boolean => {
    let i = from;
    while (i < to && i < b.length) {
      const id = vint(b, i, true); const size = vint(b, i + id.len, false);
      const body = i + id.len + size.len; const end = size.unknown ? to : body + size.value;
      if (id.value === CLUSTER) return false;
      if (MASTER.has(id.value)) { if (!walk(body, Math.min(end, b.length))) return false; }
      else if (id.value === DOCTYPE) out.docType = ascii(b, body, size.value);
      else if (id.value === CODEC && out.codec === null) out.codec = ascii(b, body, size.value);
      else if (id.value === WIDTH && out.width === null) out.width = uint(b, body, size.value);
      else if (id.value === HEIGHT && out.height === null) out.height = uint(b, body, size.value);
      else if (id.value === SCALE) scale = uint(b, body, size.value);
      else if (id.value === DURATION) duration = size.value === 4 ? d.getFloat32(body) : d.getFloat64(body);
      if (size.unknown) return true;
      i = end;
    }
    return true;
  };
  walk(0, b.length);
  if (!out.docType) return null;
  out.durationSec = duration === null ? null : (duration * scale) / 1e9;
  return out;
}
const uint = (b: Uint8Array, at: number, n: number) => { let v = 0; for (let k = 0; k < n; k++) v = v * 256 + b[at + k]!; return v; };

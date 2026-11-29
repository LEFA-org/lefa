// 사진 메타데이터 지우기 — 위치(GPS) · 기기 · 시간 같은 EXIF · XMP · 글 조각을 저장 전에 뺀다 (의존성 없이).
// JPEG은 회전(Orientation) 하나만 남긴다 — 빼면 세로 사진이 눕는다. GIF에는 지울 것이 없다
export function stripImageMetadata(b: Buffer, mime: string): Buffer {
  try {
    if (mime === 'image/jpeg') return stripJpeg(b);
    if (mime === 'image/png') return stripPng(b);
    if (mime === 'image/webp') return stripWebp(b);
  } catch { /* 조각을 못 읽는 파일은 깨뜨리지 않게 그대로 둔다 */ }
  return b;
}

// ── JPEG: SOS 앞의 조각(segment)만 본다. APP0(JFIF) · APP2(ICC 색) · APP14(Adobe) · 표(DQT/DHT/SOF/DRI)는 두고, APP1(EXIF/XMP) · 그 밖 APPn · COM은 뺀다
function stripJpeg(b: Buffer): Buffer {
  if (b[0] !== 0xff || b[1] !== 0xd8) return b;
  const out: Buffer[] = [b.subarray(0, 2)];
  let orientation = 1; let i = 2; let wroteExif = false;
  const keep = (m: number) => m === 0xe0 || m === 0xe2 || m === 0xee || (m >= 0xc0 && m <= 0xdf && m !== 0xd8 && m !== 0xd9 && m !== 0xda) || m === 0xdb || m === 0xdd;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return b; // 조각 경계가 아니면 손대지 않는다
    const m = b[i + 1]!;
    if (m === 0xff) { i++; continue; } // 채움 바이트
    if (m === 0xda) { // 압축 데이터 시작 — 여기부터 끝까지 그대로
      if (orientation !== 1 && !wroteExif) out.splice(out.length > 1 && out[1]![1] === 0xe0 ? 2 : 1, 0, exifWithOrientation(orientation));
      out.push(b.subarray(i));
      return Buffer.concat(out);
    }
    const len = b.readUInt16BE(i + 2);
    const seg = b.subarray(i, i + 2 + len);
    if (m === 0xe1) orientation = readOrientation(seg.subarray(4)) ?? orientation;
    else if (keep(m)) out.push(seg);
    i += 2 + len;
  }
  return b;
}

function readOrientation(d: Buffer): number | null {
  if (d.toString('latin1', 0, 6) !== 'Exif\0\0') return null;
  const t = d.subarray(6); const le = t.toString('latin1', 0, 2) === 'II';
  const u16 = (o: number) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o)); const u32 = (o: number) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
  const ifd = u32(4); const n = u16(ifd);
  for (let k = 0; k < n; k++) { const e = ifd + 2 + k * 12; if (u16(e) === 0x0112) { const v = u16(e + 8); return v >= 1 && v <= 8 ? v : null; } }
  return null;
}

/** EXIF 조각: IFD0에 Orientation 하나만 (빅엔디언 TIFF) */
function exifWithOrientation(o: number): Buffer {
  const d = Buffer.alloc(6 + 8 + 2 + 12 + 4);
  d.write('Exif\0\0', 0, 'latin1'); d.write('MM', 6, 'latin1'); d.writeUInt16BE(42, 8); d.writeUInt32BE(8, 10);
  d.writeUInt16BE(1, 14); d.writeUInt16BE(0x0112, 16); d.writeUInt16BE(3, 18); d.writeUInt32BE(1, 20); d.writeUInt16BE(o, 24); d.writeUInt32BE(0, 28);
  const h = Buffer.alloc(4); h[0] = 0xff; h[1] = 0xe1; h.writeUInt16BE(d.length + 2, 2);
  return Buffer.concat([h, d]);
}

// ── PNG: eXIf(EXIF) · tEXt/iTXt/zTXt(글 — XMP도 여기) · tIME 조각을 뺀다
function stripPng(b: Buffer): Buffer {
  if (b.readUInt32BE(0) !== 0x89504e47) return b;
  const drop = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME']);
  const out: Buffer[] = [b.subarray(0, 8)]; let i = 8;
  while (i + 12 <= b.length) {
    const len = b.readUInt32BE(i); const type = b.toString('latin1', i + 4, i + 8); const end = i + 12 + len;
    if (end > b.length) return b;
    if (!drop.has(type)) out.push(b.subarray(i, end));
    i = end;
    if (type === 'IEND') break;
  }
  return Buffer.concat(out);
}

// ── WebP: EXIF · XMP 조각을 빼고 VP8X 표시도 끈다
function stripWebp(b: Buffer): Buffer {
  if (b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP') return b;
  const out: Buffer[] = []; let i = 12;
  while (i + 8 <= b.length) {
    const tag = b.toString('latin1', i, i + 4); const len = b.readUInt32LE(i + 4); const end = i + 8 + len + (len % 2);
    if (end > b.length + 1) return b;
    const chunk = Buffer.from(b.subarray(i, Math.min(end, b.length)));
    if (tag === 'VP8X') chunk[8] = chunk[8]! & ~0x0c; // EXIF(0x08) · XMP(0x04) 표시 끄기
    if (tag !== 'EXIF' && tag !== 'XMP ') out.push(chunk);
    i = end;
  }
  const body = Buffer.concat(out); const head = Buffer.alloc(12);
  head.write('RIFF', 0, 'latin1'); head.writeUInt32LE(body.length + 4, 4); head.write('WEBP', 8, 'latin1');
  return Buffer.concat([head, body]);
}

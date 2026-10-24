import { createHash } from 'node:crypto';

/**
 * Upload validation (FND-04) and sanitisation (PRD §9: strip EXIF location, neutralise active PDF content).
 * Every check is on the real bytes; client-declared MIME/extension/size are only cross-checked.
 */

export type AssetType = 'image' | 'document' | 'model' | 'data';
export const PURPOSES = ['avatar', 'cover', 'gallery', 'build_log', 'editorial', 'rights_evidence', 'attachment', 'instructions', 'model', 'build_evidence', 'build_review', 'build_issue', 'kit_qc', 'kit_support', 'step_graph', 'litor_bom', 'revision_delta'] as const;
export type AssetPurpose = (typeof PURPOSES)[number];

interface FileKind {
  type: AssetType;
  exts: string[];
  matches: (b: Buffer) => boolean;
}

export const FILE_KINDS: Record<string, FileKind> = {
  'image/jpeg': { type: 'image', exts: ['jpg', 'jpeg'], matches: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': {
    type: 'image',
    exts: ['png'],
    matches: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  'image/webp': {
    type: 'image',
    exts: ['webp'],
    matches: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  },
  'application/pdf': { type: 'document', exts: ['pdf'], matches: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  // LDraw text models: first meaningful line is an LDraw line type (0-5); no binary content.
  'application/x-ldraw': { type: 'model', exts: ['ldr', 'mpd'], matches: (b) => isLDrawText(b) },
  // BrickLink Studio .io is a (password-protected) zip; stored but not parsed (S2 §5).
  'application/x-bricklink-studio': { type: 'model', exts: ['io'], matches: (b) => b.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) },
  // S7 data files from Litor (step graph, BOM, revision deltas): a JSON object or array, never rendered.
  'application/vnd.lefa+json': { type: 'data', exts: ['json'], matches: (b) => isJsonDocument(b) },
};

function isJsonDocument(b: Buffer): boolean {
  const text = b.toString('utf8').replace(/^\uFEFF/, '').trimStart();
  if (!text.startsWith('{') && !text.startsWith('[')) return false;
  try { JSON.parse(text); return true; } catch { return false; }
}

export const PURPOSE_TYPES: Record<AssetPurpose, AssetType[]> = {
  avatar: ['image'],
  cover: ['image'],
  gallery: ['image'],
  build_log: ['image'],
  editorial: ['image'],
  rights_evidence: ['image', 'document'],
  attachment: ['document'],
  instructions: ['document', 'image'],
  model: ['model'],
  build_evidence: ['image'],
  build_review: ['image'],
  build_issue: ['image'],
  kit_qc: ['image'],
  kit_support: ['image'],
  step_graph: ['data'],
  litor_bom: ['data'],
  revision_delta: ['data'],
};

export class FileRejected extends Error {
  constructor(readonly reason: string, message: string) {
    super(message);
  }
}

function isLDrawText(b: Buffer): boolean {
  const head = b.subarray(0, 8192);
  if (head.includes(0)) return false;
  const first = head.toString('utf8').replace(/^\uFEFF/, '').split(/\r?\n/).map((l) => l.trim()).find((l) => l.length > 0);
  return !!first && /^[0-5](\s|$)/.test(first);
}

export function extensionOf(filename: string): string {
  const m = /\.([A-Za-z0-9]+)$/.exec(filename);
  return m?.[1]?.toLowerCase() ?? '';
}

/** Pre-upload check of what the client declares. */
export function checkDeclared(
  input: { filename: string; mime: string; byteSize: number; purpose: AssetPurpose },
  maxBytes: Record<AssetType, number>,
): AssetType {
  const kind = FILE_KINDS[input.mime];
  if (!kind) throw new FileRejected('mime_not_allowed', `허용되지 않는 형식입니다: ${input.mime}`);
  if (!kind.exts.includes(extensionOf(input.filename))) {
    throw new FileRejected('extension_mismatch', '파일 확장자가 형식과 일치하지 않습니다.');
  }
  if (!PURPOSE_TYPES[input.purpose].includes(kind.type)) {
    throw new FileRejected('purpose_not_allowed', '이 용도에는 해당 파일 형식을 올릴 수 없습니다.');
  }
  if (input.byteSize > maxBytes[kind.type]) throw new FileRejected('too_large', '파일이 너무 큽니다.');
  return kind.type;
}

export function detectMime(bytes: Buffer): string | null {
  for (const [mime, kind] of Object.entries(FILE_KINDS)) if (kind.matches(bytes)) return mime;
  return null;
}

/** Validates uploaded bytes against the declaration, sanitises them and returns what to store. */
export function inspectUpload(
  bytes: Buffer,
  declared: { mime: string; byteSize: number; filename: string },
  maxBytes: Record<AssetType, number>,
): { bytes: Buffer; sha256: string } {
  const kind = FILE_KINDS[declared.mime];
  if (!kind) throw new FileRejected('mime_not_allowed', '허용되지 않는 형식입니다.');
  if (bytes.length === 0) throw new FileRejected('empty', '빈 파일입니다.');
  if (bytes.length > maxBytes[kind.type]) throw new FileRejected('too_large', '파일이 너무 큽니다.');
  if (bytes.length !== declared.byteSize) {
    throw new FileRejected('size_mismatch', '선언한 크기와 실제 파일 크기가 다릅니다.');
  }
  const actual = detectMime(bytes);
  if (actual !== declared.mime) {
    throw new FileRejected('signature_mismatch', '파일 내용이 선언한 형식과 다릅니다.');
  }

  let clean: Buffer;
  switch (actual) {
    case 'image/jpeg': clean = stripJpegMetadata(bytes); break;
    case 'image/png': clean = stripPngMetadata(bytes); break;
    case 'image/webp': clean = stripWebpMetadata(bytes); break;
    case 'application/pdf': assertPdfInert(bytes); clean = bytes; break;
    // Models are data files: never rendered by the origin, parsed only by the server-side LDraw reader.
    case 'application/x-ldraw':
    case 'application/x-bricklink-studio': clean = bytes; break;
    case 'application/vnd.lefa+json': clean = bytes; break;
    default: throw new FileRejected('mime_not_allowed', '허용되지 않는 형식입니다.');
  }
  return { bytes: clean, sha256: createHash('sha256').update(clean).digest('hex') };
}

// ------------------------------------------------------------------ JPEG
// Drops APP1 (EXIF/XMP, incl. GPS), APP13 (IPTC) and COM segments. Keeps JFIF/ICC/Adobe.
// Note: dropping EXIF also drops the orientation tag; S1 image pipeline should re-encode with rotation applied.
const JPEG_DROP = new Set([0xe1, 0xed, 0xfe]);

export function stripJpegMetadata(b: Buffer): Buffer {
  const out: Buffer[] = [b.subarray(0, 2)];
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) throw new FileRejected('corrupt', '손상된 JPEG 파일입니다.');
    const marker = b[i + 1]!;
    if (marker === 0xff) { i += 1; continue; } // fill byte
    if (marker === 0xda || marker === 0xd9) { out.push(b.subarray(i)); return Buffer.concat(out); } // SOS / EOI
    if ((marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { out.push(b.subarray(i, i + 2)); i += 2; continue; }
    if (i + 4 > b.length) throw new FileRejected('corrupt', '손상된 JPEG 파일입니다.');
    const len = b.readUInt16BE(i + 2);
    const end = i + 2 + len;
    if (len < 2 || end > b.length) throw new FileRejected('corrupt', '손상된 JPEG 파일입니다.');
    if (!JPEG_DROP.has(marker)) out.push(b.subarray(i, end));
    i = end;
  }
  throw new FileRejected('corrupt', '손상된 JPEG 파일입니다.');
}

// ------------------------------------------------------------------ PNG
const PNG_DROP = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);

export function stripPngMetadata(b: Buffer): Buffer {
  const out: Buffer[] = [b.subarray(0, 8)];
  let i = 8;
  while (i < b.length) {
    if (i + 12 > b.length) throw new FileRejected('corrupt', '손상된 PNG 파일입니다.');
    const len = b.readUInt32BE(i);
    const type = b.subarray(i + 4, i + 8).toString('latin1');
    const end = i + 12 + len;
    if (end > b.length) throw new FileRejected('corrupt', '손상된 PNG 파일입니다.');
    if (!PNG_DROP.has(type)) out.push(b.subarray(i, end));
    i = end;
    if (type === 'IEND') return Buffer.concat(out);
  }
  throw new FileRejected('corrupt', '손상된 PNG 파일입니다.');
}

// ------------------------------------------------------------------ WebP
export function stripWebpMetadata(b: Buffer): Buffer {
  const chunks: Buffer[] = [];
  let i = 12;
  while (i < b.length) {
    if (i + 8 > b.length) throw new FileRejected('corrupt', '손상된 WebP 파일입니다.');
    const fourcc = b.subarray(i, i + 4).toString('latin1');
    const size = b.readUInt32LE(i + 4);
    const end = i + 8 + size + (size % 2);
    if (i + 8 + size > b.length) throw new FileRejected('corrupt', '손상된 WebP 파일입니다.');
    if (fourcc !== 'EXIF' && fourcc !== 'XMP ') {
      const chunk = Buffer.from(b.subarray(i, Math.min(end, b.length)));
      if (fourcc === 'VP8X' && chunk.length > 8) chunk[8] = chunk[8]! & ~0x0c; // clear EXIF + XMP flags
      chunks.push(chunk);
    }
    i = end;
  }
  const body = Buffer.concat(chunks);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(body.length + 4, 4);
  header.write('WEBP', 8, 'latin1');
  return Buffer.concat([header, body]);
}

// ------------------------------------------------------------------ PDF
// Heuristic active-content filter. A real AV/sandbox scanner (e.g. ClamAV) is an S1 operational add-on;
// downloads are additionally served as attachments under a sandbox CSP so PDFs never render inline.
const PDF_ACTIVE = ['/javascript', '/js', '/launch', '/embeddedfile', '/richmedia', '/xfa', '/submitform', '/importdata'];

export function assertPdfInert(b: Buffer): void {
  // Normalise PDF name escapes (#4A → J) before matching.
  const text = b.toString('latin1').replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))).toLowerCase();
  for (const token of PDF_ACTIVE) {
    const re = new RegExp(token.replace('/', '\\/') + '(?![a-z])');
    if (re.test(text)) throw new FileRejected('pdf_active_content', 'PDF에 실행 가능한 콘텐츠가 포함되어 있어 거절되었습니다.');
  }
}

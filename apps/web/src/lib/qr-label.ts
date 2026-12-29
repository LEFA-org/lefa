// QR 라벨 · 작가 카드의 배치 · QR · PDF. 화면 미리보기 · PNG · PDF · 인쇄가 모두 이 배치 하나를 쓴다. DOM을 쓰지 않는다 (apps/api/test/creator-labels.test.ts가 그대로 부른다)
import qrcode from 'qrcode-generator';

/** 인쇄 크기 (mm). label · a6 · a5는 작품 · 전시 · 시리즈 라벨(가로), card는 작가 명함 */
export const LABEL_SIZES = { label: { w: 100, h: 70 }, a6: { w: 148, h: 105 }, a5: { w: 210, h: 148 }, card: { w: 90, h: 55 } } as const;
export type LabelFormat = keyof typeof LABEL_SIZES;
/** PNG · PDF · 인쇄의 해상도 */
export const LABEL_DPI = 300; // TBD
export const mmToPx = (mm: number, dpi: number = LABEL_DPI) => Math.round((mm / 25.4) * dpi);
export const mmToPt = (mm: number) => (mm * 72) / 25.4;

/** QR 칸 (true = 검정). 오류 복원 Q — 인쇄물이 긁혀도 읽히게 */
export function qrMatrix(text: string): boolean[][] {
  const q = qrcode(0, 'Q');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => q.isDark(r, c)));
}

export type Weight = 400 | 700;
/** 글 한 줄의 폭(mm) */
export type Measure = (text: string, sizeMm: number, weight: Weight) => number;
export type LabelOp =
  | { kind: 'text'; text: string; x: number; y: number; size: number; weight: Weight; color: string }
  | { kind: 'qr'; x: number; y: number; size: number; url: string }
  /** 공개 전 미리보기: QR 자리만 */
  | { kind: 'box'; x: number; y: number; size: number };
export type LabelInput = {
  format: LabelFormat; title: string; meta?: string; blurb?: string;
  /** 주소 위의 작은 글 (명함의 "작가 전시관") */
  caption?: string;
  /** 사람이 읽는 주소 (없으면 적지 않는다) */
  address?: string;
  /** QR에 담는 주소. null이면 빈 칸 */
  url: string | null;
};

const INK = '#141414', SUB = '#555555';

/** 폭에 맞춰 줄을 나눈다. 띄어쓰기에서 나누고, 한 낱말이 폭을 넘으면(긴 한글 · 일본어) 글자에서 나눈다. 넘치는 줄은 …로 */
export function wrap(text: string, max: number, lines: number, width: (s: string) => number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (width(joined) <= max) { line = joined; continue; }
    if (line) out.push(line);
    line = '';
    for (const ch of word) {
      if (line && width(line + ch) > max) { out.push(line); line = ''; }
      line += ch;
    }
  }
  if (line) out.push(line);
  if (out.length <= lines) return out;
  const kept = out.slice(0, lines);
  let last = [...kept[lines - 1]!];
  while (last.length && width(`${last.join('')}…`) > max) last = last.slice(0, -1);
  kept[lines - 1] = `${last.join('').trimEnd()}…`;
  return kept;
}

/** 라벨 하나의 그릴 것 목록. 좌표는 mm, 글의 y는 baseline */
export function layoutLabel(input: LabelInput, measure: Measure): { w: number; h: number; ops: LabelOp[] } {
  const { w, h } = LABEL_SIZES[input.format];
  const card = input.format === 'card';
  const s = card ? 1 : w / 100;
  const m = (card ? 5.2 : 5.8) * s;
  const qrSize = (card ? 24 : 26.7) * s;
  const qr = { x: w - m - qrSize, y: h - m - qrSize, size: qrSize };
  const left = qr.x - m - 4 * s; // 아래쪽 글은 QR 왼쪽에
  const ops: LabelOp[] = [];
  const text = (t: string, y: number, size: number, weight: Weight, color: string) => ops.push({ kind: 'text', text: t, x: m, y, size, weight, color });
  const paragraph = (t: string, max: number, lines: number, size: number, weight: Weight) => wrap(t, max, lines, (x) => measure(x, size, weight));

  const titleSize = (card ? 6 : 5.8) * s;
  let y = m + titleSize;
  const title = paragraph(input.title, w - 2 * m, card ? 1 : 2, titleSize, 700);
  title.forEach((l, i) => text(l, y + i * titleSize * 1.2, titleSize, 700, INK));
  y += (title.length - 1) * titleSize * 1.2;
  if (input.meta) paragraph(input.meta, w - 2 * m, 1, 2.7 * s, 400).forEach((l) => text(l, y + 5.4 * s, 2.7 * s, 400, SUB));

  const bottom = h - m - (card ? 3 : 1) * s;
  // 주소는 자르지 않는다: 넘치면 글자를 줄인다
  let addressSize = (card ? 4.1 : 3.6) * s;
  if (input.address) {
    const wide = measure(input.address, addressSize, 700);
    if (wide > left) addressSize *= left / wide;
    text(input.address, bottom, addressSize, 700, INK);
  }
  if (card) {
    if (input.blurb) paragraph(input.blurb, w - 2 * m, 2, 3, 400).forEach((l, i) => text(l, y + 5.8 + i * 4, 3, 400, SUB));
    if (input.caption) text(input.caption, input.address ? bottom - 6 : bottom, 3, 400, SUB);
  } else if (input.blurb) {
    const size = 2.7 * s, lead = 3.6 * s;
    const blurb = paragraph(input.blurb, left, 3, size, 400);
    const last = input.address ? bottom - 6 * s : bottom;
    blurb.forEach((l, i) => text(l, last - (blurb.length - 1 - i) * lead, size, 400, INK));
  }
  ops.push(input.url ? { kind: 'qr', ...qr, url: input.url } : { kind: 'box', ...qr });
  return { w, h, ops };
}

/**
 * 그림 한 장짜리 PDF (실제 mm 크기의 한 쪽). rgb = 픽셀마다 3바이트. 무손실(Flate)이라 QR 가장자리가 번지지 않는다
 */
export async function labelPdf(rgb: Uint8Array<ArrayBuffer>, pxW: number, pxH: number, wMm: number, hMm: number): Promise<Uint8Array<ArrayBuffer>> {
  const image = new Uint8Array(await new Response(new Blob([rgb]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
  const draw = `q ${mmToPt(wMm).toFixed(3)} 0 0 ${mmToPt(hMm).toFixed(3)} 0 0 cm /Im0 Do Q`;
  return pdfFile(wMm, hMm, draw, [`<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${image.length} >>\nstream\n`, image, '\nendstream']);
}

/**
 * 한 쪽짜리 PDF의 뼈대 (전시 포스터 lib/poster도 쓴다). draw = 쪽의 그리기 명령(ASCII), image = /Im0 객체.
 * PrintScaling None: 인쇄할 때 "맞춤"으로 줄이지 않게
 */
export async function pdfFile(wMm: number, hMm: number, draw: string, image: (string | Uint8Array<ArrayBuffer>)[]): Promise<Uint8Array<ArrayBuffer>> {
  const enc = new TextEncoder();
  const W = mmToPt(wMm).toFixed(3), H = mmToPt(hMm).toFixed(3);
  const objects: (string | Uint8Array<ArrayBuffer>)[][] = [
    ['<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>'],
    ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>'],
    [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents 4 0 R /Resources << /XObject << /Im0 5 0 R >> >> >>`],
    [`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`],
    image,
  ];
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let at = 0;
  const push = (x: string | Uint8Array<ArrayBuffer>) => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); at += b.length; };
  push('%PDF-1.4\n');
  const offsets = objects.map((parts, i) => {
    const start = at;
    push(`${i + 1} 0 obj\n`); parts.forEach(push); push('\nendobj\n');
    return start;
  });
  const xref = at;
  push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

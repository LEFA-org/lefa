// 전시 포스터 (A2 · A3)의 배치와 PDF. 화면 미리보기 · 양식 고르기 그림 · PNG · PDF가 모두 layoutPoster 하나를 그린다.
// DOM을 쓰지 않는다 (apps/api/test/ui-poster.test.ts가 그대로 부른다)
import { mmToPt, pdfFile, qrMatrix, wrap, type Measure, type Weight } from './qr-label';

export const POSTER_SIZES = { a3: { w: 297, h: 420 }, a2: { w: 420, h: 594 } } as const;
export type PosterSize = keyof typeof POSTER_SIZES;
/** PNG · PDF의 해상도. A2를 300DPI로 만들면 4961×7016(3480만 화소)이라 휴대폰 브라우저의 canvas 한도(iOS 1677만)를 넘는다. 200DPI의 A2는 1547만 */
export const POSTER_DPI = 200; // TBD
export const POSTER_JPEG_QUALITY = 0.92; // TBD (PDF 안의 그림)
/** 작품 모음 · 글자 중심 양식에 적는 작품 수 — 넘으면 "외 n점" */
export const POSTER_GRID_WORKS = 9; // TBD
export const POSTER_LIST_WORKS = 8; // TBD

export const POSTER_TEMPLATES = ['photo', 'grid', 'text'] as const;
export type PosterTemplate = (typeof POSTER_TEMPLATES)[number];

export type PosterWork = { title: string; image: string | null };
export type PosterInput = {
  template: PosterTemplate; size: PosterSize; title: string;
  /** 제목 위의 작은 글 ("태엽공방 개인전") */
  kicker: string;
  /** 작품 모음의 안내 ("번호 순서로 둘러보세요") */
  orderNote: string;
  /** 큰 사진의 짧은 소개 */
  intro: string;
  /** 기간 [시작, 끝?]. 비어 있으면 적지 않는다 */
  period: string[];
  venue: string;
  /** 사람이 읽는 주소 */
  address?: string;
  /** QR에 담는 주소. null이면 빈 칸 (아직 공개 전) */
  url: string | null;
  /** 관람 순서대로, 공개 작품만 */
  works: PosterWork[];
  more: (n: number) => string;
};

export type PosterOp =
  | { kind: 'text'; text: string; x: number; y: number; size: number; weight: Weight; color: string }
  | { kind: 'rect'; x: number; y: number; w: number; h: number; color: string }
  /** 칸을 채워 잘라 넣는 사진 (src가 null이면 회색 칸) */
  | { kind: 'image'; src: string | null; x: number; y: number; w: number; h: number }
  | { kind: 'qr'; x: number; y: number; size: number; url: string }
  | { kind: 'box'; x: number; y: number; size: number };

const INK = '#141414', SUB = '#555555', RED = '#c8372d', WHITE = '#ffffff';
/** 배치는 A3(297×420mm)로 적고 A2는 그대로 키운다 */
const { w: W, h: H } = POSTER_SIZES.a3;
const M = 20; // 옆 · 아래 여백. 글과 QR은 가장자리 10mm 안에 두지 않는다

export function layoutPoster(input: PosterInput, measure: Measure): { w: number; h: number; ops: PosterOp[] } {
  const ops: PosterOp[] = [];
  const text = (t: string, x: number, y: number, size: number, weight: Weight = 400, color = INK) => { if (t) ops.push({ kind: 'text', text: t, x, y, size, weight, color }); };
  const rect = (x: number, y: number, w: number, h: number, color: string) => ops.push({ kind: 'rect', x, y, w, h, color });
  const lines = (t: string, max: number, n: number, size: number, weight: Weight) => (t ? wrap(t, max, n, (s) => measure(s, size, weight)) : []);
  /** 낱말을 쪼개지 않고 n줄에 들어가는 가장 큰 글자. 가장 작은 크기에서도 넘치면 …로 자른다 */
  const fit = (t: string, max: number, n: number, from: number, to: number) => {
    let size = from;
    const fits = (s: number) => t.split(/\s+/).every((word) => measure(word, s, 700) <= max) && lines(t, max, 99, s, 700).length <= n;
    while (size > to && !fits(size)) size = Math.max(to, size * 0.94);
    return { size, lines: lines(t, max, n, size, 700) };
  };
  /** 한 줄에 맞게 글자를 줄인다 (주소는 자르지 않는다) */
  const shrink = (t: string, max: number, size: number, weight: Weight) => Math.min(size, (size * max) / Math.max(measure(t, size, weight), 1e-6));

  /**
   * 아래 왼쪽의 기간 · 장소 · 주소와 오른쪽의 QR. 아래에서 위로 쌓는다.
   * 기간이 한 줄에 안 들어가면 "시작" / "– 끝". 돌려주는 값 = 글 맨 윗줄의 위쪽 — 길면 올라가니 위의 것이 비켜야 한다
   */
  const foot = (s: { qr: number; date: number; venue: number; address: number; bottom: number }) => {
    const qr = { x: W - M - s.qr, y: H - M - s.qr, size: s.qr };
    const max = qr.x - M - 8;
    let y = s.bottom, top = qr.y;
    const line = (t: string, size: number, weight: Weight, color?: string) => { text(t, M, y, size, weight, color); top = Math.min(top, y - size * 0.75); };
    if (input.address) {
      line(input.address, shrink(input.address, max, s.address, 700), 700, SUB);
      y -= s.address + 8;
    }
    const venue = lines(input.venue, max, 2, s.venue, 400);
    for (let i = venue.length - 1; i >= 0; i--) { line(venue[i]!, s.venue, 400); y -= s.venue * 1.4; }
    const [from, to] = input.period;
    if (from) {
      if (venue.length) y -= s.date * 0.3;
      const one = to ? `${from} – ${to}` : from;
      const date = measure(one, s.date, 700) <= max || !to ? [one] : [from, `– ${to}`];
      for (let i = date.length - 1; i >= 0; i--) { line(date[i]!, shrink(date[i]!, max, s.date, 700), 700); y -= s.date * 1.22; }
    }
    ops.push(input.url ? { kind: 'qr', ...qr, url: input.url } : { kind: 'box', ...qr });
    return top;
  };

  const wide = W - 2 * M;
  if (input.template === 'photo') {
    const title = fit(input.title, wide, 2, 32, 18);
    const lead = title.size * 1.15;
    const intro = lines(input.intro, wide, 3, 7.5, 400);
    // 제목 · 소개가 길어지는 만큼 사진을 줄인다
    const extra = (title.lines.length - 1) * lead + Math.max(0, intro.length - 1) * 11;
    const photo = 214 - extra;
    ops.push({ kind: 'image', src: input.works.find((w) => w.image)?.image ?? null, x: 0, y: 0, w: W, h: photo });
    text(lines(input.kicker, wide, 1, 9.5, 700)[0] ?? '', M, photo + 27, 9.5, 700, RED);
    title.lines.forEach((l, i) => text(l, M, photo + 66 + i * lead, title.size, 700));
    const introTop = photo + 66 + (title.lines.length - 1) * lead + 23;
    intro.forEach((l, i) => text(l, M, introTop + i * 11, 7.5, 400, SUB));
    foot({ qr: 59, date: 12.5, venue: 8, address: 8.5, bottom: 396 });
  } else if (input.template === 'grid') {
    const title = fit(input.title, wide, 2, 24, 14);
    const lead = title.size * 1.18;
    title.lines.forEach((l, i) => text(l, M, 47 + i * lead, title.size, 700));
    const sub = 47 + (title.lines.length - 1) * lead + 19;
    text(lines([input.kicker, input.orderNote].filter(Boolean).join(' · '), wide, 1, 8.3, 400)[0] ?? '', M, sub, 8.3, 400, SUB);

    const works = input.works.slice(0, POSTER_GRID_WORKS);
    const left = input.works.length - works.length;
    const rule = Math.min(339, foot({ qr: 51, date: 12, venue: 8, address: 8.5, bottom: 397 }) - 4);
    const cols = works.length <= 2 ? 1 : works.length <= 4 ? 2 : 3;
    const rows = Math.max(1, Math.ceil(works.length / cols));
    const gap = 6, band = 24, top = sub + 17, bottom = rule - (left ? 19 : 9); // bottom = 마지막 작품 이름의 기준선
    const cell = (wide - (cols - 1) * gap) / cols;
    const height = Math.min(cell * 0.75, (bottom - top - 14 - (rows - 1) * band) / rows);
    const badge = cols === 3 ? 14 : 18, num = cols === 3 ? 7.6 : 9.7, caption = cols === 3 ? 7 : 8.3;
    works.forEach((work, i) => {
      const x = M + (i % cols) * (cell + gap), y = top + Math.floor(i / cols) * (height + band);
      ops.push({ kind: 'image', src: work.image, x, y, w: cell, h: height });
      rect(x, y, badge, badge, INK);
      const n = String(i + 1);
      text(n, x + (badge - measure(n, num, 700)) / 2, y + badge / 2 + num * 0.36, num, 700, WHITE);
      text(lines(work.title, cell, 1, caption, 700)[0] ?? '', x, y + height + 14, caption, 700);
    });
    if (left) text(input.more(left), M, rule - 7, 7, 400, SUB);
    rect(M, rule, wide, 0.8, INK);
  } else {
    rect(0, 0, W, 8, RED);
    text(lines(input.kicker, wide, 1, 10, 700)[0] ?? '', M, 38, 10, 700);
    const title = fit(input.title, wide, 3, 68, 30);
    const lead = title.size * 1.18;
    // 세 줄이면 위로 조금 당긴다
    title.lines.forEach((l, i) => text(l, M, (title.lines.length > 2 ? 40 : 49) + title.size + i * lead, title.size, 700));

    const works = input.works.slice(0, POSTER_LIST_WORKS);
    const left = input.works.length - works.length;
    const footTop = foot({ qr: 74, date: 16.5, venue: 8, address: 8.5, bottom: 398 });
    if (works.length) {
      const top = 225, row = Math.min(23, (Math.min(317, footTop - (left ? 14 : 5)) - top) / works.length), size = Math.min(9, row * 0.55);
      works.forEach((work, i) => {
        const y = top + i * row;
        rect(M, y, wide, 0.7, INK);
        text(String(i + 1), M, y + row / 2 + size * 0.36, size, 700, RED);
        text(lines(work.title, wide - 20, 1, size, 700)[0] ?? '', M + 20, y + row / 2 + size * 0.36, size, 700);
      });
      const end = top + works.length * row;
      rect(M, end, wide, 0.7, INK);
      if (left) text(input.more(left), M, end + 9, 7, 400, SUB);
    }
  }

  const size = POSTER_SIZES[input.size];
  const k = size.w / W;
  return {
    ...size,
    ops: ops.map((o) => (o.kind === 'rect' || o.kind === 'image' ? { ...o, x: o.x * k, y: o.y * k, w: o.w * k, h: o.h * k }
      : o.kind === 'text' ? { ...o, x: o.x * k, y: o.y * k, size: o.size * k } : { ...o, x: o.x * k, y: o.y * k, size: o.size * k })),
  };
}

/** QR을 벡터로 (PDF 좌표는 왼쪽 아래가 0): 흰 바탕을 깔고 검은 칸을 가로로 이어 그린다 */
function pdfQr(op: Extract<PosterOp, { kind: 'qr' }>, pageH: number): string {
  const matrix = qrMatrix(op.url), cell = op.size / matrix.length;
  const f = (n: number) => mmToPt(n).toFixed(3);
  const box = (x: number, y: number, w: number, h: number) => `${f(x)} ${f(pageH - y - h)} ${f(w)} ${f(h)} re`;
  const dark: string[] = [];
  matrix.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (!row[c]) continue;
      let end = c;
      while (row[end + 1]) end++;
      dark.push(box(op.x + c * cell, op.y + r * cell, (end - c + 1) * cell, cell));
      c = end;
    }
  });
  return `1 g ${box(op.x, op.y, op.size, op.size)} f\n0 g\n${dark.join('\n')}\nf`;
}

/**
 * 실제 mm 크기의 한 쪽짜리 PDF. 바탕은 canvas의 JPEG 그대로(DCTDecode — 픽셀을 다시 풀지 않아 휴대폰에서도 가볍다), QR은 그 위에 벡터로 (확대해도 또렷하다)
 */
export function posterPdf(jpeg: Uint8Array<ArrayBuffer>, pxW: number, pxH: number, wMm: number, hMm: number, qr: PosterOp[] = []): Promise<Uint8Array<ArrayBuffer>> {
  const draw = [`q ${mmToPt(wMm).toFixed(3)} 0 0 ${mmToPt(hMm).toFixed(3)} 0 0 cm /Im0 Do Q`, ...qr.flatMap((o) => (o.kind === 'qr' ? [pdfQr(o, hMm)] : []))].join('\n');
  return pdfFile(wMm, hMm, draw, [
    `<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, '\nendstream',
  ]);
}

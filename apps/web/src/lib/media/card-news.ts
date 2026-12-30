// 카드뉴스 한 장 그리기 (Media Lab v3.1 R03): 위에 사진, 아래 글자 칸. 편집기의 미리보기와 ZIP 내보내기가 같은 함수를 쓴다.
// 페이지 순서 · 자르기 · 사진 칸의 비율은 media-scene/viewpoint-ops의 순수 함수
import { CARD_BAND, cardImageRatio, cropRect, ratioOf, type CardPage, type MediaAspect } from '@api/lib/media-scene';

/** 카드 크기 (px)와 글자. TBD */
export const CARD = { width: 1080, pad: 48, title: 52, body: 34, titleLines: 1, bodyLines: 3 } as const;
export const cardSize = (ratio: MediaAspect): { width: number; height: number } => ({ width: CARD.width, height: Math.round(CARD.width / ratioOf(ratio)) });

/** 폭에 맞춰 줄 바꿈 (낱말 먼저, 한 낱말이 더 길면 글자 단위 — 한글 · 일본어) */
export function wrapLines(text: string, width: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/(\s+)/)) {
      if (measure(line + word) <= width) { line += word; continue; }
      if (line.trim()) out.push(line.trim());
      line = '';
      for (const ch of word.trimStart()) { if (line && measure(line + ch) > width) { out.push(line); line = ''; } line += ch; }
    }
    if (line.trim()) out.push(line.trim());
  }
  return out;
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => { const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => ok(img); img.onerror = () => fail(new Error('image')); img.src = url; });
}

/** 한 장을 그린다. overflow = 글자가 다 들어가지 않았다 (말줄임) */
export function drawCard(canvas: HTMLCanvasElement, page: CardPage, img: HTMLImageElement, ratio: MediaAspect): { overflow: boolean } {
  const { width, height } = cardSize(ratio); canvas.width = width; canvas.height = height;
  const g = canvas.getContext('2d')!;
  const area = width / cardImageRatio(ratio);
  g.fillStyle = '#1c1c1f'; g.fillRect(0, 0, width, height);
  const dims = { width: img.naturalWidth, height: img.naturalHeight };
  if (page.point && !page.point.source.whole) {
    const r = cropRect(dims, cardImageRatio(ratio), page.point.source);
    g.drawImage(img, r.x * dims.width, r.y * dims.height, r.w * dims.width, r.h * dims.height, 0, 0, width, area);
  } else {
    g.fillStyle = '#d4d4d4'; g.fillRect(0, 0, width, area);
    const k = Math.min(width / dims.width, area / dims.height);
    g.drawImage(img, (width - dims.width * k) / 2, (area - dims.height * k) / 2, dims.width * k, dims.height * k);
  }
  const font = (size: number, weight: number) => { g.font = `${weight} ${size}px "Wanted Sans Variable", "Wanted Sans", system-ui, sans-serif`; };
  const block = (text: string, size: number, weight: number, max: number) => {
    font(size, weight);
    const lines = text.trim() ? wrapLines(text.trim(), width - CARD.pad * 2, (x) => g.measureText(x).width) : [];
    const shown = lines.slice(0, max);
    if (lines.length > max) shown[max - 1] = `${shown[max - 1]!.slice(0, -1)}…`;
    return { shown, size, weight, overflow: lines.length > max };
  };
  const title = block(page.title, CARD.title, 700, CARD.titleLines);
  const body = block(page.description, CARD.body, 400, CARD.bodyLines);
  g.textBaseline = 'top';
  let y = area + (CARD_BAND - title.shown.length * title.size * 1.35 - body.shown.length * body.size * 1.35) / 2;
  for (const b of [title, body]) {
    font(b.size, b.weight); g.fillStyle = b === title ? '#ffffff' : '#c9c9cc';
    for (const line of b.shown) { g.fillText(line, CARD.pad, y); y += b.size * 1.35; }
  }
  return { overflow: title.overflow || body.overflow };
}

export const canvasPng = (canvas: HTMLCanvasElement): Promise<Blob> => new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error('png'))), 'image/png'));

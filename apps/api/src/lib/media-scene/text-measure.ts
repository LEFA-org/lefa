// 글자 넓이 어림 (편집기 D5 결정 7 — 긴 제목은 같은 크기로 두 줄까지): 템플릿은 서버에서도 만들어 캔버스가 없다. 그래서 미리보기 · 내보내기가 쓰는
// 글꼴(Wanted Sans Variable)의 글자 넓이 표로 재고, 줄 나누기는 그리는 쪽과 같은 wrapText를 쓴다. 표 = Chromium 캔버스로 1000 px에서 잰 값 (굵기 500 · 700).
// 커닝은 넣지 않아 실제보다 조금 넓다 (영어 제목에서 0.5% 안팎) — 경계에서는 두 줄 쪽으로 기운다. 순수 · 잎 모듈
import { wrapText } from '../media-export/render-plan';

/** ' '(32) … '~'(126)의 넓이 (1000 = 글자 크기). 굵기 700 */
const ASCII_700 = [
  242, 337, 423, 628, 570, 1031, 732, 241, 371, 371, 430, 664, 286, 439, 286, 330, 664, 474, 615, 635, 664, 635, 635, 596, 635, 635, 286, 286, 664, 664, 664, 558,
  888, 737, 619, 740, 705, 574, 560, 785, 729, 271, 585, 660, 552, 884, 747, 815, 614, 815, 618, 602, 654, 707, 733, 1069, 715, 723, 656, 371, 330, 371, 664, 500,
  500, 620, 620, 570, 620, 589, 423, 620, 597, 257, 272, 550, 257, 890, 597, 599, 620, 620, 422, 482, 409, 597, 590, 832, 556, 590, 534, 371, 253, 371, 664,
];
/** 굵기 500 (400도 이 표 — 조금 넓게 본다) */
const ASCII_500 = [
  248, 308, 382, 606, 556, 990, 710, 225, 332, 332, 404, 638, 262, 433, 262, 305, 638, 444, 596, 615, 638, 615, 615, 576, 615, 615, 262, 262, 638, 638, 638, 531,
  888, 708, 600, 725, 691, 565, 550, 793, 700, 240, 567, 619, 542, 841, 727, 823, 594, 823, 594, 587, 639, 688, 707, 1045, 677, 672, 641, 332, 305, 332, 638, 500,
  500, 605, 605, 560, 605, 584, 395, 605, 560, 228, 243, 507, 228, 846, 560, 601, 605, 605, 392, 477, 382, 560, 552, 805, 515, 552, 513, 332, 229, 332, 638,
];
/** 표에 없는 글자: 한글 · 가나 · 한자 · 전각은 정사각 넓이, 문장 부호 몇 개는 잰 값, 나머지 라틴 글자는 밑글자(é → e) */
const WIDE = 865;
const PUNCT: Record<string, [number, number]> = { '…': [755, 827], '’': [232, 271], '‘': [232, 271], '“': [421, 486], '”': [421, 486], '—': [813, 813], '–': [500, 500], '×': [638, 664], '、': [681, 681], '。': [773, 773], '・': [295, 303] };
const FALLBACK = 600;
const isWide = (cp: number) =>
  (cp >= 0x1100 && cp <= 0x11ff) || (cp >= 0x2e80 && cp <= 0x9fff) || (cp >= 0xa960 && cp <= 0xa97f) || (cp >= 0xac00 && cp <= 0xd7ff)
  || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe4f) || (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0xffe0 && cp <= 0xffe6) || (cp >= 0x20000 && cp <= 0x3ffff);

function charWidth(ch: string, bold: boolean): number {
  const cp = ch.codePointAt(0)!;
  const table = bold ? ASCII_700 : ASCII_500;
  if (cp >= 32 && cp <= 126) return table[cp - 32]!;
  if (isWide(cp)) return WIDE;
  const p = PUNCT[ch]; if (p) return p[bold ? 1 : 0];
  const base = ch.normalize('NFD').codePointAt(0)!;
  return base >= 32 && base <= 126 ? table[base - 32]! : FALLBACK;
}

/** 글 한 줄의 넓이 (px): 글자 크기 px, 굵기 (600 이상은 굵은 표) */
export function estimateTextWidth(text: string, px: number, weight: number): number {
  const bold = weight >= 600; let w = 0;
  for (const ch of text) w += charWidth(ch, bold);
  return (w * px) / 1000;
}

/** 넓이 maxWidthPx 안에 그리면 몇 줄인지 (자르지 않은 줄 수 — 그리는 쪽 wrapText와 같은 나누기) */
export function wrappedLineCount(text: string, maxWidthPx: number, px: number, weight: number): number {
  if (!text.trim()) return 1;
  return wrapText(text, maxWidthPx, (s) => estimateTextWidth(s, px, weight), Number.MAX_SAFE_INTEGER).length;
}

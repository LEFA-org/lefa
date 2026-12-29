// QR 라벨 · 작가 카드의 순수 부분: 만든 QR은 실제로 읽혀 짧은 주소 그대로이고, 배치는 종이 안에 있고, PDF 한 쪽은 실제 mm 크기다
import { inflateSync } from 'node:zlib';
import jsQR from 'jsqr';
import { describe, expect, it } from 'vitest';
import { LABEL_SIZES, labelPdf, layoutLabel, mmToPx, mmToPt, qrMatrix, wrap, type LabelFormat, type Measure } from '../../web/src/lib/qr-label';

const URL_ = 'https://lefa.pics/r/abc234';
/** 글자 폭: 크기의 0.6배씩 */
const measure: Measure = (t, size) => [...t].length * size * 0.6;

/** QR 칸을 흰 바탕(여백 4칸)의 RGBA로 */
function raster(matrix: boolean[][], cell = 4) {
  const n = (matrix.length + 8) * cell, data = new Uint8ClampedArray(n * n * 4).fill(255);
  matrix.forEach((row, r) => row.forEach((dark, c) => {
    if (!dark) return;
    for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) data.fill(0, (((r + 4) * cell + y) * n + (c + 4) * cell + x) * 4, (((r + 4) * cell + y) * n + (c + 4) * cell + x) * 4 + 3);
  }));
  return { data, n };
}

describe('QR labels', () => {
  it('the QR code decodes to exactly the short address', () => {
    for (const url of [URL_, 'http://localhost:3942/r/zz99aaa', 'https://lefa.pics/r/q7wkmd']) {
      const { data, n } = raster(qrMatrix(url));
      expect(jsQR(data, n, n)?.data).toBe(url);
    }
  });

  it('every size keeps text and the QR code on the paper, with a quiet zone around the code', () => {
    const long = '톱니와 사슬이 드러나는 기계 코끼리예요. '.repeat(8);
    for (const format of Object.keys(LABEL_SIZES) as LabelFormat[]) {
      const { w, h, ops } = layoutLabel({ format, title: long, meta: long, blurb: long, caption: 'Creator gallery', address: 'lefa.pics/r/abc234', url: URL_ }, measure);
      expect({ w, h }).toEqual(LABEL_SIZES[format]);
      const qr = ops.find((o) => o.kind === 'qr')!;
      expect(qr).toMatchObject({ url: URL_ });
      if (qr.kind !== 'qr') continue;
      const module = qr.size / qrMatrix(URL_).length;
      expect(Math.min(w - qr.x - qr.size, h - qr.y - qr.size)).toBeGreaterThanOrEqual(module * 4);
      for (const o of ops) {
        if (o.kind !== 'text') continue;
        expect(o.y).toBeGreaterThan(0); expect(o.y).toBeLessThan(h);
        expect(o.x + measure(o.text, o.size, o.weight)).toBeLessThanOrEqual(w + 1e-6);
        // QR 옆의 줄은 QR을 덮지 않는다
        if (o.y > qr.y) expect(o.x + measure(o.text, o.size, o.weight)).toBeLessThan(qr.x);
      }
    }
  });

  it('the card is 90×55mm, the work label 100×70mm; a private preview has an empty box and no code', () => {
    expect(LABEL_SIZES.card).toEqual({ w: 90, h: 55 });
    expect(LABEL_SIZES.label).toEqual({ w: 100, h: 70 });
    const ops = layoutLabel({ format: 'label', title: 'T', url: null }, measure).ops;
    expect(ops.map((o) => o.kind)).toEqual(['text', 'box']);
  });

  it('wraps at spaces, splits a word that is too long, and cuts with an ellipsis', () => {
    const width = (s: string) => [...s].length;
    expect(wrap('aa bb cc', 5, 3, width)).toEqual(['aa bb', 'cc']);
    expect(wrap('abcdefgh', 3, 3, width)).toEqual(['abc', 'def', 'gh']);
    expect(wrap('aa bb cc dd', 2, 2, width)).toEqual(['aa', 'b…']);
  });

  it('the PDF is one page at the real size, with a lossless image that still scans', async () => {
    const { data, n } = raster(qrMatrix(URL_));
    const rgb = new Uint8Array(n * n * 3);
    for (let i = 0; i < n * n; i++) rgb.set(data.subarray(i * 4, i * 4 + 3), i * 3);
    const pdf = Buffer.from(await labelPdf(rgb, n, n, 100, 70));
    const text = pdf.toString('latin1');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain(`/MediaBox [0 0 ${mmToPt(100).toFixed(3)} ${mmToPt(70).toFixed(3)}]`);
    expect(text).toContain('/MediaBox [0 0 283.465 198.425]');
    expect(text).toContain('/Count 1');
    // xref의 자리가 실제 객체를 가리킨다
    const xref = Number(/startxref\n(\d+)/.exec(text)![1]);
    const offsets = [...text.slice(xref).matchAll(/^(\d{10}) 00000 n/gm)].map((m) => Number(m[1]));
    expect(offsets).toHaveLength(5);
    offsets.forEach((o, i) => expect(text.slice(o, o + 8)).toContain(`${i + 1} 0 obj`));
    const length = Number(/\/FlateDecode \/Length (\d+)/.exec(text)![1]);
    const at = text.indexOf('stream\n', text.indexOf('/FlateDecode')) + 7;
    expect(inflateSync(pdf.subarray(at, at + length)).equals(Buffer.from(rgb))).toBe(true);
    expect(mmToPx(100)).toBe(1181);
  });
});

// 전시 포스터의 순수 부분: 세 양식 · 두 크기의 배치가 종이 안에 있고(글 · QR은 가장자리 10mm 밖), PDF 한 쪽은 실제 mm 크기이고 벡터 QR이 읽힌다
import jsQR from 'jsqr';
import { describe, expect, it } from 'vitest';
import { layoutPoster, POSTER_DPI, POSTER_GRID_WORKS, POSTER_LIST_WORKS, POSTER_SIZES, POSTER_TEMPLATES, posterPdf, type PosterInput, type PosterSize, type PosterTemplate } from '../../web/src/lib/poster';
import { mmToPx, mmToPt, type Measure } from '../../web/src/lib/qr-label';

const URL_ = 'https://lefa.pics/r/abc234';
/** 글자 폭: 크기의 0.9배씩 (한글처럼 넓게) */
const measure: Measure = (t, size) => [...t].length * size * 0.9;
const long = '톱니와 사슬이 드러나는 기계 코끼리예요. '.repeat(10);
const input = (template: PosterTemplate, size: PosterSize, text: string, n: number): PosterInput => ({
  template, size, title: text.slice(0, 80), kicker: text.slice(0, 40), orderNote: '번호 순서로 둘러보세요', intro: text, period: ['2026. 10. 3', '10. 18'], venue: text.slice(0, 120),
  address: 'lefa.pics/r/abc234', url: URL_, more: (k) => `외 ${k}점`,
  works: Array.from({ length: n }, (_, i) => ({ title: `${i + 1} ${text.slice(0, 80)}`, image: `/files/${i}.jpg` })),
});

describe('exhibition posters', () => {
  it('every layout and size keeps text and the QR code 10mm inside the paper', () => {
    for (const template of POSTER_TEMPLATES) for (const size of Object.keys(POSTER_SIZES) as PosterSize[]) {
      for (const [text, n] of [['태엽 동물원', 4], [long, 50], ['a'.repeat(200), 1], ['태엽', 0], [long, 6]] as const) {
        const { w, h, ops } = layoutPoster(input(template, size, text, n), measure);
        expect({ w, h }).toEqual(POSTER_SIZES[size]);
        const qr = ops.find((o) => o.kind === 'qr')!;
        expect(qr).toMatchObject({ url: URL_ });
        if (qr.kind !== 'qr') continue;
        const edge = 10 * (w / 297) - 1e-6;
        expect(Math.min(qr.x, qr.y, w - qr.x - qr.size, h - qr.y - qr.size)).toBeGreaterThanOrEqual(edge);
        const texts = ops.flatMap((o) => (o.kind === 'text' ? [o] : []));
        for (const o of texts) {
          const right = o.x + measure(o.text, o.size, o.weight);
          const where = `${template} ${size} ${n} "${o.text}"`;
          expect(o.x, where).toBeGreaterThanOrEqual(edge);
          expect(right, where).toBeLessThanOrEqual(w - edge);
          expect(o.y - o.size * 0.8, where).toBeGreaterThanOrEqual(edge);
          expect(o.y, where).toBeLessThanOrEqual(h - edge);
          // QR 높이의 글은 QR 왼쪽에서 끝난다
          if (o.y > qr.y) expect(right, where).toBeLessThan(qr.x);
        }
        // 글끼리 겹치지 않는다 (위아래로 이웃한 같은 왼쪽 글)
        const left = texts.filter((o) => Math.abs(o.x - 20 * (w / 297)) < 1e-6).sort((a, b) => a.y - b.y);
        left.slice(1).forEach((o, i) => expect(o.y - o.size * 0.75, `${template} ${size} ${n} overlap "${o.text}"`).toBeGreaterThan(left[i]!.y));
      }
    }
  });

  it('follows the viewing order and cuts long lists with a count', () => {
    const works = (template: PosterTemplate) => layoutPoster(input(template, 'a3', '태엽', 20), measure).ops;
    const grid = works('grid');
    expect(grid.flatMap((o) => (o.kind === 'image' ? [o.src] : []))).toEqual(Array.from({ length: POSTER_GRID_WORKS }, (_, i) => `/files/${i}.jpg`));
    expect(grid.some((o) => o.kind === 'text' && o.text === `외 ${20 - POSTER_GRID_WORKS}점`)).toBe(true);
    const list = works('text');
    expect(list.some((o) => o.kind === 'image')).toBe(false);
    expect(list.some((o) => o.kind === 'text' && o.text === `외 ${20 - POSTER_LIST_WORKS}점`)).toBe(true);
    expect(works('photo').flatMap((o) => (o.kind === 'image' ? [o.src] : []))).toEqual(['/files/0.jpg']);
  });

  it('leaves an empty box instead of a code before the exhibition is public', () => {
    const ops = layoutPoster({ ...input('text', 'a3', '태엽', 2), url: null, address: undefined }, measure).ops;
    expect(ops.some((o) => o.kind === 'qr')).toBe(false);
    expect(ops.some((o) => o.kind === 'box')).toBe(true);
  });

  it('stays within the canvas limit of phone browsers at A2', () => {
    const { w, h } = POSTER_SIZES.a2;
    expect(mmToPx(w, POSTER_DPI) * mmToPx(h, POSTER_DPI)).toBeLessThan(4096 * 4096);
  });

  it('the PDF is one page at the real size with a JPEG background and a vector QR code that scans', async () => {
    for (const size of ['a3', 'a2'] as const) {
      const { w, h, ops } = layoutPoster(input('photo', size, '태엽', 1), measure);
      const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
      const text = Buffer.from(await posterPdf(jpeg, 100, 141, w, h, ops)).toString('latin1');
      expect(text).toContain(`/MediaBox [0 0 ${mmToPt(w).toFixed(3)} ${mmToPt(h).toFixed(3)}]`);
      expect(text).toContain('/Filter /DCTDecode /Length 4');
      expect(text).toContain('/PrintScaling /None');
      expect(Number(/\/Length (\d+) >>\nstream\nq /.exec(text)![1])).toBe(text.slice(text.indexOf('stream\nq ') + 7, text.indexOf('\nendstream')).length);
      // 검은 칸들을 그림으로 다시 그려 읽는다
      const qr = ops.find((o) => o.kind === 'qr')!;
      if (qr.kind !== 'qr') throw new Error('no qr');
      const scale = 500 / mmToPt(qr.size), pad = 40, side = 500 + pad * 2;
      const data = new Uint8ClampedArray(side * side * 4).fill(255);
      for (const m of text.slice(text.indexOf('\n0 g\n') + 5, text.indexOf('\nf\nendstream')).split('\n')) {
        const [x, y, bw, bh] = m.split(' ').map(Number) as [number, number, number, number];
        const left = (x - mmToPt(qr.x)) * scale + pad, top = (mmToPt(h) - y - bh - mmToPt(qr.y)) * scale + pad;
        for (let py = Math.round(top); py < Math.round(top + bh * scale); py++) for (let px = Math.round(left); px < Math.round(left + bw * scale); px++) data.fill(0, (py * side + px) * 4, (py * side + px) * 4 + 3);
      }
      expect(jsQR(data, side, side)?.data).toBe(URL_);
    }
  });
});

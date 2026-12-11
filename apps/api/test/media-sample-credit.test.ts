// 샘플 작품의 원작자 표기 (media-config sample.credits): 찾기 · 지금 렌더(창작자 이름 아래 둘째 줄) · v2 내보내기(안전영역 아래 줄)
import { describe, expect, it } from 'vitest';
import { MEDIA_ASPECTS, MEDIA_CONFIG, sampleCredit } from '../src/lib/media-config';
import { creditLine } from '../src/lib/media-export';
import { outputSize, textLayout, viewShift } from '../src/lib/media-layout';
import { creditBand, liftOffCredit } from '../src/lib/media-scene/credit';
import { safeZoneRect } from '../src/lib/media-scene/text';

describe('sample credits', () => {
  it('names the original model author for the official samples, by work title', () => {
    expect(sampleCredit('Gingerbread House')).toBe('Model: Orion Pobursky · CC BY 2.0');
    expect(sampleCredit('Voltron')).toBe('Model: Orion Pobursky · CC BY 2.0');
    expect(sampleCredit('Sample Car')).toBe('Model: James Jessiman · LDraw sample model');
  });
  it('has nothing for other titles, empty titles or object built-ins', () => {
    for (const t of ['Steampunk Elephant', 'gingerbread house', '', null, undefined, 'constructor', 'toString', '__proto__']) expect(sampleCredit(t), String(t)).toBeNull();
  });
  it('every credit is one short line', () => {
    for (const c of Object.values(MEDIA_CONFIG.sample.credits)) { expect(c).toMatch(/^Model: /); expect(c.length).toBeLessThanOrEqual(60); expect(c).not.toMatch(/\n/); }
  });
});

describe('credit line in the turntable and image render', () => {
  const s = { width: 1080, height: 1350 };
  it('sits under the creator name, smaller, and the last line still touches the safe area', () => {
    const [title, by, credit] = textLayout(s, { title: true, byline: true, credit: true, position: 'bottom_left' });
    expect(title!.role).toBe('title'); expect(by!.role).toBe('byline');
    expect(credit).toMatchObject({ role: 'credit', x: 64, size: 26, weight: 500, align: 'left', maxWidth: 952 });
    expect(credit!.y).toBeGreaterThan(by!.y);
    expect(credit!.y + credit!.size * 0.2).toBeCloseTo(1350 - 64);
    expect(by!.y).toBeLessThan(credit!.y - credit!.size); // 겹치지 않는다
  });
  it('stays on its own when the title is off, and follows the top and centre positions', () => {
    expect(textLayout(s, { title: false, byline: true, credit: true, position: 'bottom_left' }).map((l) => l.role)).toEqual(['byline', 'credit']);
    const top = textLayout(s, { title: true, byline: true, credit: true, position: 'top_left' });
    expect(top.map((l) => l.role)).toEqual(['title', 'byline', 'credit']);
    expect(top[2]!.y).toBeGreaterThan(top[1]!.y);
    expect(textLayout(s, { title: false, byline: false, credit: true, position: 'bottom_center' })).toEqual([expect.objectContaining({ role: 'credit', align: 'center', x: 540 })]);
  });
  it('without a credit nothing changes', () => {
    expect(textLayout(s, { title: true, byline: true, credit: false, position: 'bottom_left' })).toEqual(textLayout(s, { title: true, byline: true, position: 'bottom_left' }));
  });
  it('the 3D view moves a little further to make room for it', () => {
    const v = { width: 1080, height: 1920 };
    expect(viewShift(v, { title: true, byline: true, credit: true, position: 'bottom_left' })).toBeGreaterThan(viewShift(v, { title: true, byline: true, position: 'bottom_left' }));
  });
});

describe('credit line in the v2 project export', () => {
  it('sits inside the safe area at its bottom edge, left aligned with it, for every format and size', () => {
    for (const a of MEDIA_ASPECTS) for (const size of [outputSize('image', a), outputSize('video', a, true)]) {
      const l = creditLine(size, a); const z = safeZoneRect(a); const u = Math.min(size.width, size.height) / 1080;
      expect(l.px).toBeCloseTo(MEDIA_CONFIG.sample.creditBand.sizePx * u);
      expect(l.x).toBeCloseTo(z.x * size.width);
      expect(l.maxWidth).toBeCloseTo(z.w * size.width);
      const bottom = (z.y + z.h) * size.height;
      expect(l.y - l.px * 0.8).toBeGreaterThan(bottom - l.px * 1.3 - 1e-6); // 글자 윗선이 안전영역 안 (줄 상자 안)
      expect(l.y + l.px * 0.2).toBeLessThanOrEqual(bottom + 1e-6); // 내림 부분까지 안전영역 안 — 릴스가 가리는 아래 35%로 나가지 않는다
    }
  });
  it('9:16 1080 × 1920: the 24 px line ends at the safe bottom (y 1248), not under it', () => {
    const l = creditLine({ width: 1080, height: 1920 }, '9:16');
    expect(l).toMatchObject({ x: 65, px: 24, maxWidth: 950 });
    expect(l.y).toBeCloseTo(1248 - 24 * 0.3, 1);
    expect(l.y).toBeLessThan(1248);
  });
});

describe('credit band: the text above makes room for it inside the safe area', () => {
  const z = safeZoneRect('9:16');
  const sub = { x: z.x, y: z.y + z.h - 36 * 1.3 / 1920, w: z.w, h: 36 * 1.3 / 1920 }; // 둘째 줄 (아래 끝 = 안전영역 아래 끝)
  const title = { x: z.x, y: sub.y - 72 * 1.3 / 1920, w: z.w, h: 72 * 1.3 / 1920 };
  const detail = { x: z.x, y: z.y, w: z.w, h: 40 * 1.3 / 1920 };
  it('is one line high plus the gap, at the bottom of the safe area, safeZoneRect wide', () => {
    const b = creditBand('9:16');
    expect(b.x).toBeCloseTo(z.x); expect(b.w).toBeCloseTo(z.w); expect(b.y + b.h).toBeCloseTo(z.y + z.h);
    expect(b.h * 1920).toBeCloseTo(24 * 1.3 + MEDIA_CONFIG.sample.creditBand.gapPx);
  });
  it('lifts the stack that touches the band by the same amount, keeping the gaps', () => {
    const [t, s, d] = liftOffCredit([title, sub, detail], '9:16');
    const band = creditBand('9:16');
    expect(s!.y + s!.h).toBeCloseTo(band.y); // 둘째 줄은 띠 바로 위
    expect(t!.y + t!.h).toBeCloseTo(s!.y); // 제목은 그 위에 붙어 있다 (간격 그대로)
    expect(s!.h).toBeCloseTo(sub.h); expect(t!.h).toBeCloseTo(title.h);
    expect(d).toBe(detail); // 위쪽 세부 줄은 그대로
  });
  it('leaves text that clears the band alone, and keeps null boxes in place', () => {
    const high = { ...sub, y: sub.y - 0.1 };
    const out = liftOffCredit([high, null], '9:16');
    expect(out[0]).toBe(high); expect(out[1]).toBeNull();
  });
  it('every aspect keeps a lifted line inside the safe area', () => {
    for (const a of MEDIA_ASPECTS) {
      const zone = safeZoneRect(a); const box = { x: zone.x, y: zone.y + zone.h - 0.05, w: zone.w, h: 0.05 };
      const [lifted] = liftOffCredit([box], a);
      expect(lifted!.y + lifted!.h).toBeLessThanOrEqual(creditBand(a).y + 1e-9);
      expect(lifted!.y).toBeGreaterThanOrEqual(zone.y - 1e-9);
    }
  });
});

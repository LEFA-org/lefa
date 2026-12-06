// 샘플 작품의 원작자 표기 (media-config sample.credits): 찾기 · 지금 렌더(창작자 이름 아래 둘째 줄) · v2 내보내기(안전영역 아래 줄)
import { describe, expect, it } from 'vitest';
import { MEDIA_ASPECTS, MEDIA_CONFIG, sampleCredit } from '../src/lib/media-config';
import { creditLine } from '../src/lib/media-export';
import { outputSize, textLayout, viewShift } from '../src/lib/media-layout';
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
  it('sits just under the safe area, left aligned with it, inside the frame for every format and size', () => {
    for (const a of MEDIA_ASPECTS) for (const size of [outputSize('image', a), outputSize('video', a, true)]) {
      const l = creditLine(size, a); const z = safeZoneRect(a); const u = Math.min(size.width, size.height) / 1080;
      expect(l.px).toBeCloseTo(24 * u);
      expect(l.x).toBeCloseTo(z.x * size.width);
      expect(l.maxWidth).toBeCloseTo(z.w * size.width);
      expect(l.y - l.px * 0.8).toBeGreaterThan((z.y + z.h) * size.height); // 글자 윗선이 안전영역(창작자 이름 자리) 아래
      expect(l.y + l.px * 0.2).toBeLessThan(size.height); // 내림 부분까지 화면 안
    }
  });
  it('at 4:5 1080 it is a 24 px line in the 64 px bottom margin', () => {
    expect(creditLine({ width: 1080, height: 1350 }, '4:5')).toEqual({ x: 64, y: 1350 - 64 + 8 + 24 * 0.8, px: 24, maxWidth: 952 });
  });
});

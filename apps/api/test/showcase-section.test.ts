// 사진·3D 탭 구역 (D31) 웹의 순수 규칙: 주소의 section 해석 · 기본 구역 · 구역을 바꾼 쿼리 (apps/web/src/lib/showcase-section.ts)
import { describe, expect, it } from 'vitest';
import { sectionOf, withSection } from '../../web/src/lib/showcase-section';

describe('sectionOf', () => {
  it('주소에 적힌 구역이 먼저다 (사진이 없어도 사진, 모델이 없어도 모델)', () => {
    expect(sectionOf('photos', { hasModel: true, photos: 0 })).toBe('photos');
    expect(sectionOf('model', { hasModel: false, photos: 3 })).toBe('model');
  });
  it('주소에 없으면: 사진이 하나라도 있으면 사진', () => {
    expect(sectionOf(null, { hasModel: true, photos: 1 })).toBe('photos');
    expect(sectionOf(null, { hasModel: false, photos: 4 })).toBe('photos');
  });
  it('주소에 없고 사진 없이 모델만 있으면 3D 모델', () => {
    expect(sectionOf(null, { hasModel: true, photos: 0 })).toBe('model');
  });
  it('둘 다 없으면 사진 (빈 상태가 따로 있다)', () => {
    expect(sectionOf(null, { hasModel: false, photos: 0 })).toBe('photos');
  });
  it('모르는 값은 없는 것과 같다', () => {
    expect(sectionOf('parts', { hasModel: true, photos: 0 })).toBe('model');
    expect(sectionOf('', { hasModel: true, photos: 2 })).toBe('photos');
  });
});

describe('withSection', () => {
  it('tab=showcase와 section을 적고 나머지 값은 그대로 둔다', () => {
    const q = withSection(new URLSearchParams('tab=showcase&item=abc'), 'model');
    expect(q.get('tab')).toBe('showcase'); expect(q.get('section')).toBe('model'); expect(q.get('item')).toBe('abc');
  });
  it('이미 있는 section은 바꾼다', () => {
    expect(withSection(new URLSearchParams('tab=showcase&section=model'), 'photos').getAll('section')).toEqual(['photos']);
  });
  it('원래 쿼리를 건드리지 않는다', () => {
    const sp = new URLSearchParams('tab=showcase'); withSection(sp, 'model'); expect(sp.has('section')).toBe(false);
  });
});

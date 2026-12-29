// 시리즈 · 전시의 순수한 규칙: 전시 상태 · 날짜 · 바깥 링크
import { describe, expect, it } from 'vitest';
import { dayIn, exhibitionStatus, isDay, webUrl } from '../src/lib/creator-series-rules';

describe('exhibition status', () => {
  it('is upcoming before the first day, on through the last day, ended after it, and silent without dates', () => {
    expect(exhibitionStatus('2027-03-06', '2027-03-21', '2027-03-05')).toBe('upcoming');
    expect(exhibitionStatus('2027-03-06', '2027-03-21', '2027-03-06')).toBe('ongoing');
    expect(exhibitionStatus('2027-03-06', '2027-03-21', '2027-03-21')).toBe('ongoing');
    expect(exhibitionStatus('2027-03-06', '2027-03-21', '2027-03-22')).toBe('ended');
    expect(exhibitionStatus('2027-03-06', null, '2030-01-01')).toBe('ongoing');
    expect(exhibitionStatus(null, '2027-03-21', '2027-03-22')).toBe('ended');
    expect(exhibitionStatus(null, null, '2027-03-22')).toBeNull();
  });
  it('takes the day of the named time zone', () => {
    expect(dayIn('Asia/Seoul', new Date('2027-03-05T15:30:00Z'))).toBe('2027-03-06');
    expect(dayIn('UTC', new Date('2027-03-05T15:30:00Z'))).toBe('2027-03-05');
  });
  it('accepts only real calendar days', () => {
    expect(isDay('2028-02-29')).toBe(true);
    for (const bad of ['2027-02-29', '2027-13-01', '2027-3-1', 'tomorrow', '']) expect(isDay(bad), bad).toBe(false);
  });
});

describe('outside links', () => {
  it('are http or https only', () => {
    expect(webUrl('https://example.com/zoo')).toBe('https://example.com/zoo');
    expect(webUrl(' http://example.com ')).toBe('http://example.com/');
    for (const bad of ['javascript:alert(1)', 'data:text/html,hi', 'ftp://example.com', 'example.com', 'https://user:pw@example.com', 'https://localhost', '']) expect(webUrl(bad), bad).toBeNull();
  });
});

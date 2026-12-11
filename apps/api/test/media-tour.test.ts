// Media Lab 만들기 둘러보기의 단계표 (D9 EDT12): 단계 수 · 이어 세기 · 없는 단계 빼기 (순수 로직)
import { describe, expect, it } from 'vitest';
import { DESKTOP_TOUR, PHONE_TOUR, WIZARD_TOUR, WIZARD_TOUR_STEPS, liveSteps, tourCount } from '../../web/src/components/media/editor-shell/media-tour-steps';

describe('Media Lab create tour steps', () => {
  it('New project has 2 steps (Source below the four cards, Setup to the right of the form), so the editor part counts from 3', () => {
    expect(WIZARD_TOUR.map((d) => d.id)).toEqual(['source', 'setup']);
    expect(WIZARD_TOUR.map((d) => d.side)).toEqual([undefined, 'right']);
    expect(WIZARD_TOUR_STEPS).toBe(2);
    expect(tourCount(9)).toEqual({ offset: 2, total: 11 }); // 편집기 9단계는 3 of 11부터
    expect(tourCount(5)).toEqual({ offset: 2, total: 7 }); // 휴대폰 5단계는 3 of 7부터
  });
  it('the editor part has 9 steps on a computer and 5 on a phone (the five groups share one tab bar there)', () => {
    expect(DESKTOP_TOUR.map((d) => d.id)).toEqual(['gallery', 'preview', 'words', 'look', 'sound', 'format', 'details', 'fine', 'export']);
    expect(PHONE_TOUR.map((d) => d.id)).toEqual(['gallery', 'preview', 'tabs', 'fine', 'export']);
  });
  it('right-panel steps put the card on the left and Export puts it below, on the right edge', () => {
    for (const id of ['words', 'look', 'sound', 'format', 'details', 'fine']) expect(DESKTOP_TOUR.find((d) => d.id === id)!.side, id).toBe('left');
    expect(DESKTOP_TOUR.find((d) => d.id === 'export')!.side).toBe('below-end');
    expect(PHONE_TOUR.every((d) => d.side === undefined || d.id === 'export')).toBe(true); // 휴대폰 카드는 시트 — 자리는 CSS가 정한다
  });
  it('every step points at something and no target repeats within a tour', () => {
    for (const tour of [DESKTOP_TOUR, PHONE_TOUR]) {
      expect(tour.every((d) => d.target.length > 0)).toBe(true);
      expect(new Set(tour.map((d) => d.target)).size).toBe(tour.length);
    }
  });
  it('a step whose target is not on screen is dropped, so “n of N” closes the gap', () => {
    const missing = new Set(['[data-testid="mi-details-toggle"]']);
    const live = liveSteps(DESKTOP_TOUR, (sel) => !missing.has(sel));
    expect(live).toHaveLength(8);
    expect(live.some((d) => d.id === 'details')).toBe(false);
    expect(tourCount(live.length)).toEqual({ offset: 2, total: 10 });
  });
  it('without the New project steps the same editor steps count from 1 (a replay of only the editor part)', () => {
    expect(tourCount(9, 0)).toEqual({ offset: 0, total: 9 });
  });
});

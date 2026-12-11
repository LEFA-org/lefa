// Media Lab 만들기 둘러보기의 단계표 (D9 EDT12): 단계 수 · 이어 세기 · 없는 단계 빼기 (순수 로직)
import { describe, expect, it } from 'vitest';
import { DESKTOP_TOUR, PHONE_TOUR, SETUP_FALLBACK_TARGET, WIZARD_TOUR, WIZARD_TOUR_STEPS, editorCount, liveSteps, tourCount, wizardTotal } from '../../web/src/components/media/editor-shell/media-tour-steps';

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
  it('the editor tour counts from 3 of 11 when it opens by itself after New project, and from 1 of 9 when ? replays it (phone: 3 of 7, 1 of 5)', () => {
    expect(editorCount(true, DESKTOP_TOUR.length)).toEqual({ offset: 2, total: 11 });
    expect(editorCount(false, DESKTOP_TOUR.length)).toEqual({ offset: 0, total: 9 });
    expect(editorCount(true, PHONE_TOUR.length)).toEqual({ offset: 2, total: 7 });
    expect(editorCount(false, PHONE_TOUR.length)).toEqual({ offset: 0, total: 5 });
    expect(editorCount(false, 8)).toEqual({ offset: 0, total: 8 }); // 빠진 단계가 있어도 빈틈 없이
  });
  it('the New project tour is 11 steps long on a computer and 7 on a phone, and has a place to point at before a source is chosen', () => {
    expect(wizardTotal(false)).toBe(11); expect(wizardTotal(true)).toBe(7);
    expect(SETUP_FALLBACK_TARGET).toBe('.lf-mwiz__steps li:nth-child(2)'); // 단계 표시의 Setup — 소스를 고르기 전에도 있다
    expect(WIZARD_TOUR[1]!.target).not.toBe(SETUP_FALLBACK_TARGET);
  });
});

import { describe, expect, it } from 'vitest';
import { buildFilm, confirmPart, filmDatesOrdered, filmParts, filmToggles, resetFilmDates, setFilmAspect, setFilmDate, setFilmNames, setFilmText, setFilmToggle, unconfirmedParts } from '../src/lib/media-scene/film';
import { evaluate, validateSnapshot } from '../src/lib/media-scene';
import { exportMarks } from '../src/lib/media-scene/export-marks';
import { FILM_SLUGS } from '../src/lib/media-film-config';

const photos = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'];
const input = { locale: 'ko' as const, title: '코끼리', creator: '공방', year: 2026, photos, intent: '궁금했어요.', words: { byline: '공방의 작품', why: '왜 만들었나' },
  records: [{ label: '다리', asset: photos[0]!, date: '2026-08-02', caption: '톱니가 걸렸어요' }, { label: '코', asset: photos[1]!, date: '2026-08-16', caption: '사슬' }] };
const sec = (s: { durationFrames: number; fps: number }) => s.durationFrames / s.fps;
const textAt = (s: ReturnType<typeof buildFilm>, f: number) => evaluate(s, f)!.overlays.filter((o) => o.kind === 'text' && o.opacity > 0).map((o) => (o as { text?: string }).text);

describe('video presets (films)', () => {
  it('every preset builds a valid snapshot with its length and aspect', () => {
    const want = { 'exhibition-film': ['16:9', 30], 'story-cinematic': ['9:16', 24], 'build-documentary': ['9:16', 14] } as const;
    for (const slug of FILM_SLUGS) {
      const s = buildFilm(slug, input); const v = validateSnapshot(s);
      expect(v.ok ? [] : v.issues, slug).toEqual([]);
      expect([s.aspect, sec(s)]).toEqual(want[slug]);
      expect(s.tracks.some((t) => t.type === 'audio')).toBe(false);
      expect(exportMarks(s).lefa).toBe(true);
      expect(exportMarks(setFilmToggle(s, 'mark', false)).lefa).toBe(false);
    }
  });
  it('exhibition film loops: the last frame looks like the first', () => {
    const s = buildFilm('exhibition-film', input);
    const a = evaluate(s, 0)!, b = evaluate(s, s.durationFrames - 1)!;
    expect(b.media).toEqual(a.media);
    expect(textAt(s, s.durationFrames - 1)).toEqual(textAt(s, 0));
    expect(filmToggles(setFilmToggle(s, 'loop', false)).loop).toBe(false);
    expect(filmToggles(setFilmToggle(setFilmToggle(s, 'loop', false), 'loop', true)).loop).toBe(true);
    expect(filmParts(s).map((p) => [p.startS, p.endS])).toEqual([[0, 8], [8, 16], [16, 24], [24, 30]]);
  });
  it('names, toggles and aspect change what evaluate() draws', () => {
    const s = setFilmNames(buildFilm('exhibition-film', input), '새 이름', '다른 공방');
    expect(textAt(s, 100)).toContain('새 이름');
    expect(textAt(s, 100)).toContain('다른 공방 · 2026');
    expect(textAt(setFilmToggle(s, 'creator', false), 100)).not.toContain('다른 공방 · 2026');
    const tall = setFilmAspect(s, '9:16');
    expect(tall.aspect).toBe('9:16'); expect(validateSnapshot(tall).ok).toBe(true);
  });
  it('long captions wrap instead of being cut off, and the watermark corner stays clear', () => {
    const long = '톱니가 자꾸 걸려서 세 번을 다시 쌓았고 마지막에는 사슬로 바꿔서 겨우 움직였어요';
    const s = setFilmText(buildFilm('story-cinematic', { ...input, scenes: [{ asset: photos[1]!, heading: '코', line: '짧게' }] }), 'film-scene-caption', long);
    const box = (id: string) => s.tracks.flatMap((t) => t.clips).find((c) => c.id === id)!.box!;
    const short = buildFilm('story-cinematic', { ...input, scenes: [{ asset: photos[1]!, heading: '코', line: '짧게' }] }).tracks.flatMap((t) => t.clips).find((c) => c.id === 'film-scene-caption')!.box!;
    expect(box('film-scene-caption').h).toBeGreaterThan(short.h);
    expect(box('film-scene-caption').x + box('film-scene-caption').w).toBeLessThanOrEqual(box('film-mark-1').x);
    expect(box('film-scene-title').y + box('film-scene-title').h).toBeCloseTo(box('film-scene-caption').y);
    expect(validateSnapshot(s).ok).toBe(true);
  });
  it('story captions must all be confirmed, and editing one unconfirms it', () => {
    let s = buildFilm('story-cinematic', input);
    expect(unconfirmedParts(s)).toEqual(['intro', 'scene', 'intent', 'outro']);
    for (const p of filmParts(s)) s = confirmPart(s, p.key, true);
    expect(unconfirmedParts(s)).toEqual([]);
    s = setFilmText(s, 'film-intent-quote', '바꾼 말');
    expect(unconfirmedParts(s)).toEqual(['intent']);
    expect(validateSnapshot(s).ok).toBe(true);
  });
  it('changing a date in the video keeps the order and the source date', () => {
    const s = buildFilm('build-documentary', input);
    const moved = setFilmDate(s, 'entry-1', '2026-09-30');
    expect(filmDatesOrdered(s)).toBe(true); expect(filmDatesOrdered(moved)).toBe(false);
    expect(filmParts(moved).map((p) => p.name)).toEqual(['다리', '코']);
    expect(moved.film!.dates!['entry-1']).toEqual({ source: '2026-08-02', value: '2026-09-30' });
    expect(textAt(moved, 100)).toContain('2026. 9. 30.');
    expect(resetFilmDates(moved).film!.dates).toEqual(s.film!.dates);
  });
});

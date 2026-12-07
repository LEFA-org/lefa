// 배경 프리셋 "Sunny" (Playful Build의 배경 — 벽돌 빨강이 너무 붉었다): 스냅샷 검사 · 웹 라벨(이름 · 견본 · 칠하기 · 밝기) · 글자색 규칙 · 예전 스냅샷 · 명암 (순수, DB 없음)
import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { BACKGROUNDS, BG_NAME } from '../../web/src/lib/media/labels';
import { MEDIA_BACKGROUNDS } from '../src/lib/media-config';
import { STYLE_CONFIG } from '../src/lib/media-direction-config';
import { QUICK_BACKGROUNDS, setBackground } from '../src/lib/media-quick';
import { BACKGROUND_STOPS, contrastRatio } from '../src/lib/media-scene/quality';
import { TEMPLATE_TEXT_COLOR, buildProjectFromTemplate, migrateSnapshot, readableOn, textColorOn, validateSnapshot, type ProjectSnapshot } from '../src/lib/media-scene';
import { STYLES, applyStyle, styleChanges } from '../src/lib/media-scene/style';

const must = (r: { ok: true; snapshot: ProjectSnapshot } | { ok: false; reason: string }) => { if (!r.ok) throw new Error(r.reason); return r.snapshot; };
const build = () => buildProjectFromTemplate('cinematic-reveal', { aspect: '16:9', hasModel: true, title: 'Gingerbread House', creator: 'Orion Pobursky', partCount: 1234 }).snapshot;
const withBg = (s: ProjectSnapshot, bg: string) => ({ ...s, scenes: s.scenes.map((sc) => ({ ...sc, environment: { ...sc.environment, background: bg } })) });
const textColors = (s: ProjectSnapshot) => s.tracks.flatMap((t) => t.clips.flatMap((c) => (c.textStyle ? [c.textStyle.color] : [])));

/** 칠하기를 기록하는 가짜 캔버스 — 그레이디언트 방향 · 색 멈춤 · 칠한 넓이 */
function recorder() {
  const log: { gradient?: { kind: string; args: number[]; stops: [number, string][] }; fill?: unknown; rect?: number[] } = {};
  const gradient = (kind: string) => (...args: number[]) => { const g = { kind, args, stops: [] as [number, string][] }; log.gradient = g; return { addColorStop: (o: number, c: string) => g.stops.push([o, c]) }; };
  const ctx = {
    createLinearGradient: gradient('linear'), createRadialGradient: gradient('radial'),
    set fillStyle(v: unknown) { log.fill = v; }, get fillStyle() { return log.fill; },
    fillRect: (...r: number[]) => { log.rect = r; },
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log };
}

describe('the Sunny background', () => {
  it('is a background preset the snapshot accepts; a made-up one is still refused', () => {
    expect(MEDIA_BACKGROUNDS).toContain('sunny');
    expect(validateSnapshot(withBg(build(), 'sunny')).ok).toBe(true);
    const bad = validateSnapshot(withBg(build(), 'sunny_red'));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.issues.some((x) => x.path.endsWith('environment.background'))).toBe(true);
  });

  it('the web has a name, a swatch, a paint and a light flag for every background, and every name has Korean and Japanese', () => {
    expect(Object.keys(BACKGROUNDS).sort()).toEqual([...MEDIA_BACKGROUNDS].sort());
    expect(Object.keys(BG_NAME).sort()).toEqual([...MEDIA_BACKGROUNDS].sort());
    for (const bg of MEDIA_BACKGROUNDS) {
      expect(BACKGROUNDS[bg].swatch, bg).toBeTruthy();
      expect(typeof BACKGROUNDS[bg].paint, bg).toBe('function');
      expect(typeof BACKGROUNDS[bg].dark, bg).toBe('boolean');
      for (const lang of ['ko', 'ja'] as const) expect(CATALOGS[lang][BG_NAME[bg]], `${lang} ${BG_NAME[bg]}`).toBeTruthy();
    }
    expect(BG_NAME.sunny).toBe('Sunny');
    expect([CATALOGS.ko.Sunny, CATALOGS.ja.Sunny]).toEqual(['햇살', 'サニー']);
    expect(BACKGROUNDS.sunny.dark).toBe(false);
  });

  it('paints a still frame top to bottom from warm yellow to soft cream over the whole frame, the same colours the quality check uses', () => {
    const { ctx, log } = recorder();
    BACKGROUNDS.sunny.paint(ctx, { width: 1920, height: 1080 });
    expect(log.gradient).toEqual({ kind: 'linear', args: [0, 0, 0, 1080], stops: [[0, '#ffd45c'], [1, '#fff1cc']] });
    expect(log.rect).toEqual([0, 0, 1920, 1080]);
    expect(BACKGROUND_STOPS.sunny).toEqual(['#ffd45c', '#fff1cc']);
    expect(BACKGROUNDS.sunny.swatch).toBe('linear-gradient(#ffd45c, #fff1cc)');
  });

  it('gives dark text: textColorOn, readableOn and Quick Create’s background switch turn template white text black', () => {
    expect(textColorOn('sunny')).toBe(TEMPLATE_TEXT_COLOR.light);
    const white = { id: 'c', type: 'text', startFrame: 0, durationFrames: 30, textStyle: { size: 72, weight: 700, color: TEMPLATE_TEXT_COLOR.dark, align: 'left' } } as Parameters<typeof readableOn>[0];
    expect(readableOn(white, 'sunny').textStyle?.color).toBe(TEMPLATE_TEXT_COLOR.light);
    const custom = { ...white, textStyle: { ...white.textStyle!, color: '#ff00aa' } };
    expect(readableOn(custom, 'sunny')).toBe(custom);
    const s0 = build();
    expect(textColors(s0).every((c) => c === TEMPLATE_TEXT_COLOR.dark)).toBe(true); // Cinematic Reveal: 어두운 스튜디오 → 흰 글자
    const sunny = must(setBackground(s0, 'sunny'));
    expect(sunny.scenes.every((sc) => sc.environment.background === 'sunny')).toBe(true);
    expect(textColors(sunny).every((c) => c === TEMPLATE_TEXT_COLOR.light)).toBe(true);
    expect(QUICK_BACKGROUNDS).toContain('sunny');
  });

  it('dark text reads on both ends of the gradient (WCAG), white text would not', () => {
    for (const stop of BACKGROUND_STOPS.sunny) {
      expect(contrastRatio(TEMPLATE_TEXT_COLOR.light, stop)!).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(TEMPLATE_TEXT_COLOR.dark, stop)!).toBeLessThan(3);
    }
  });

  it('the Gingerbread House’s main brick colours stand apart from both ends: brown and red clearly, white only a little (LDraw colours)', () => {
    const ratio = (brick: string) => BACKGROUND_STOPS.sunny.map((stop) => Math.round(contrastRatio(brick, stop)! * 100) / 100);
    expect(ratio('#582a12')).toEqual([8.45, 10.66]); // Reddish Brown (벽)
    expect(ratio('#c91a09')).toEqual([4.08, 5.15]); // Red (사탕 · 장식)
    expect(ratio('#aa7d55')).toEqual([2.57, 3.24]); // Medium Nougat
    expect(ratio('#ffffff')).toEqual([1.42, 1.12]); // White (눈) — 밝은 배경은 다 이렇다: Warm paper 1.22, Studio light 1.04~1.34
  });

  it('Playful Build uses Sunny and its description no longer says red', () => {
    expect(STYLE_CONFIG.styles['playful-build'].background).toBe('sunny');
    const playful = STYLES.find((x) => x.slug === 'playful-build')!;
    expect(playful.description).toBe('A bright sunny background, a bigger title and quicker moves. For small builds and characters.');
    expect(STYLES.every((x) => !/\bred\b/i.test(x.description))).toBe(true);
    expect(styleChanges('playful-build')).toContainEqual({ kind: 'background', background: 'sunny' });
    const s = must(applyStyle(build(), 'playful-build'));
    expect(s.scenes.every((sc) => sc.environment.background === 'sunny')).toBe(true);
    expect(textColors(s).every((c) => c === TEMPLATE_TEXT_COLOR.light)).toBe(true);
  });

  it('old snapshots read the same: a saved Brick red project (even one styled Playful Build before) stays Brick red', () => {
    const old = { ...withBg(build(), 'brick_red'), direction: { frontYawDeg: null, style: 'playful-build' } } as ProjectSnapshot;
    expect(migrateSnapshot(old)).toBe(old);
    const r = validateSnapshot(old);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.snapshot.scenes.every((sc) => sc.environment.background === 'brick_red')).toBe(true);
  });
});

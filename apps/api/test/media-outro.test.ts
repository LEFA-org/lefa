// 브랜드 엔딩 크레딧(outro) 순수 로직: withOutro (길이 덧붙임 · 멱등 · 옛 엔딩 카드 대신 · 음원 연장 · 밝은 변형 · 샘플 · 한도) · 카드 자리 · evaluate의 카드 프레임
import { describe, expect, it } from 'vitest';
import { EXPORT_LIMITS } from '../src/lib/media-export/config';
import { OUTRO_CONFIG, OUTRO_IDS } from '../src/lib/media-outro-config';
import { LENGTH_CONFIG } from '../src/lib/media-length-config';
import { captionOf } from '../src/lib/media-outro-caption';
import {
  DEFAULT_BOUNDS, MEDIA_ASPECTS, MEDIA_TEMPLATES, buildProjectFromTemplate, evaluate, safeZoneEdges, secondsToFrames, sortedScenes, validateSnapshot,
  type MediaTemplateSlug, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { designedByText, hasOutro, isLightOutro, outroFit, outroFrames, outroLayout, outroMaxBodySeconds, outroStillFrame, withOutro, type OutroOpts } from '../src/lib/media-scene/outro';

const ALL = MEDIA_TEMPLATES.filter((t) => !t.photoFirst).map((t) => t.slug);
const build = (slug: MediaTemplateSlug = 'cinematic-reveal', o: Partial<Parameters<typeof buildProjectFromTemplate>[1]> = {}) =>
  buildProjectFromTemplate(slug, { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', creator: 'Orion', partCount: 1461, ...o }).snapshot;
const ctx = { models: { m: { bounds: DEFAULT_BOUNDS, instances: [] } } };
const OPTS: OutroOpts = { lefa: true, logoAssetId: null, title: 'My project', handle: 'brickmaker', creator: 'Mira', designedBy: true, credit: false };
const ok = (r: ReturnType<typeof withOutro>): ProjectSnapshot => { if ('error' in r) throw new Error(r.error); return r; };
const outroScene = (s: ProjectSnapshot) => s.scenes.find((x) => x.id === OUTRO_IDS.scene)!;
const clipOf = (s: ProjectSnapshot, id: string) => s.tracks.flatMap((t) => t.clips).find((c) => c.id === id);
/** 카드가 다 떠오른 프레임에 보이는 것 */
const cardFrame = (s: ProjectSnapshot) => evaluate(s, outroStillFrame(s)!, ctx)!;
const texts = (s: ProjectSnapshot) => cardFrame(s).overlays.filter((o) => o.kind === 'text').map((o) => o.text);
/** 길이를 바꾼 스냅샷 (마지막 장면을 늘리거나 줄인다) */
const withLength = (s: ProjectSnapshot, frames: number): ProjectSnapshot => {
  const scenes = sortedScenes(s.scenes); const last = scenes.at(-1)!; const d = frames - s.durationFrames;
  return { ...s, durationFrames: frames, scenes: s.scenes.map((x) => (x === last ? { ...x, durationFrames: x.durationFrames + d } : x)) };
};

describe('withOutro: 3초를 덧붙인다', () => {
  it.each(ALL)('%s — 장면 하나 · 길이 +3초 · 검증 통과 · 원본은 그대로', (slug) => {
    const s = build(slug); const before = JSON.stringify(s);
    const r = ok(withOutro(s, OPTS));
    expect(JSON.stringify(s)).toBe(before);
    expect(r.scenes.length).toBe(s.scenes.length + 1);
    expect(r.durationFrames).toBe(s.durationFrames + secondsToFrames(OUTRO_CONFIG.seconds, s.fps));
    const sc = outroScene(r);
    expect(sc.startFrame).toBe(s.durationFrames); expect(sc.durationFrames).toBe(outroFrames(s.fps));
    expect(sc.transition).toEqual({ type: 'fade', durationFrames: secondsToFrames(OUTRO_CONFIG.fadeSeconds, s.fps) });
    const v = validateSnapshot(JSON.parse(JSON.stringify(r)));
    expect(v.ok, v.ok ? '' : JSON.stringify(v.issues)).toBe(true);
  });

  it('옵션이 꺼져 있으면 같은 스냅샷 (객체까지) — 기존 엔딩 카드가 그대로 나온다', () => {
    const s = build();
    expect(withOutro(s, { ...OPTS, lefa: false })).toBe(s);
  });

  it('이미 붙어 있으면 다시 붙이지 않는다 (같은 객체 · 두 번 파생해도 같다)', () => {
    const once = ok(withOutro(build(), OPTS));
    expect(hasOutro(once)).toBe(true);
    expect(withOutro(once, OPTS)).toBe(once);
    // 얼린 카드는 한도 검사도 다시 하지 않는다 (본편이 57초여도 이미 붙은 스냅샷은 그대로)
    expect(outroFit(once)).toEqual({ ok: true });
  });

  it('길이는 영상 한도에서 카드 길이를 뺀 57초까지 — 넘으면 too-long (초 단위로 몇 초를 줄일지 알려 준다)', () => {
    const base = build('cinematic-reveal', { fps: 30 });
    const max = secondsToFrames(outroMaxBodySeconds(30), 30);
    expect(outroMaxBodySeconds(30)).toBe(EXPORT_LIMITS.maxSeconds - OUTRO_CONFIG.seconds);
    const edge = withLength(base, max);
    expect(outroFit(edge)).toEqual({ ok: true });
    const r = ok(withOutro(edge, OPTS));
    expect(r.durationFrames).toBe(secondsToFrames(EXPORT_LIMITS.maxSeconds, 30));
    expect(validateSnapshot(JSON.parse(JSON.stringify(r))).ok).toBe(true);
    const over = withLength(base, max + 105); // 3.5초 넘는다
    expect(outroFit(over)).toEqual({ ok: false, reason: 'too-long', overSeconds: 3.5 });
    expect(withOutro(over, OPTS)).toEqual({ error: 'too-long' });
    expect(withOutro(over, { ...OPTS, lefa: false })).toBe(over); // 끄면 한도와 상관없다
  });

  it('장면이 30개면 못 붙인다 (too-many-scenes)', () => {
    const s = build('cinematic-reveal', { durationS: 40 });
    const first = sortedScenes(s.scenes)[0]!;
    const d = s.fps; // 장면마다 1초
    const many: ProjectSnapshot = { ...s, scenes: Array.from({ length: 30 }, (_, i) => ({ ...first, id: `s${i}`, order: i, startFrame: i * d, durationFrames: d, animationTracks: [] })), durationFrames: 30 * d, tracks: [] };
    expect(outroFit(many)).toEqual({ ok: false, reason: 'too-many-scenes' });
    expect(withOutro(many, OPTS)).toEqual({ error: 'too-many-scenes' });
  });
});

describe('withOutro: 카드의 글', () => {
  it('작품명(작품이 없으면 프로젝트 이름) · Designed by @핸들 · Made with LEFA 가 차례로 나온다', () => {
    const linked = ok(withOutro(build(), OPTS));
    expect(texts(linked)).toEqual(['Gingerbread House', 'Designed by @brickmaker', 'Made with LEFA']);
    // 작품에 연결되지 않은 프로젝트: 작품명 칸이 비어 있으면 프로젝트 이름
    const bare = build(); const unlinked = ok(withOutro({ ...bare, work: { ...bare.work, title: null } }, OPTS));
    expect(texts(unlinked)).toEqual(['My project', 'Designed by @brickmaker', 'Made with LEFA']);
  });

  it('핸들이 없으면 표시 이름, 둘 다 없으면 줄이 없다', () => {
    expect(designedByText({ handle: null, creator: 'Mira', designedBy: true })).toBe('Designed by Mira');
    expect(designedByText({ handle: '@brickmaker', creator: 'Mira', designedBy: true })).toBe('Designed by @brickmaker');
    expect(designedByText({ handle: ' ', creator: null, designedBy: true })).toBeNull();
    const s = ok(withOutro(build(), { ...OPTS, handle: null, creator: null }));
    expect(texts(s)).toEqual(['Gingerbread House', 'Made with LEFA']);
  });

  it('샘플 프로젝트는 "Designed by"를 뺀다 (원작자 크레딧 줄이 대신한다)', () => {
    const s = ok(withOutro(build(), { ...OPTS, designedBy: false, credit: true }));
    expect(texts(s)).toEqual(['Gingerbread House', 'Made with LEFA']);
    expect(clipOf(s, 'outro-by')).toBeUndefined();
    // 크레딧 줄이 그려지는 프로젝트는 Made with LEFA 줄이 그 띠 위로 올라간다
    const plain = ok(withOutro(build(), OPTS));
    expect(clipOf(s, 'outro-mark')!.box!.y).toBeLessThan(clipOf(plain, 'outro-mark')!.box!.y);
  });

  it('글은 영어 그대로, 로고는 Lefa 로고 한 색 (shape lefa-mark) — 어두운 카드는 흰색', () => {
    const s = ok(withOutro(build(), OPTS)); const f = cardFrame(s);
    const mark = f.overlays.find((o) => o.shape === 'lefa-mark')!;
    expect(mark.kind).toBe('shape'); expect(mark.textStyle!.color).toBe(OUTRO_CONFIG.dark.ink);
    expect(f.environment.background).toBe(OUTRO_CONFIG.dark.background);
    expect(f.overlays.filter((o) => o.kind === 'text').every((o) => o.textStyle!.color === OUTRO_CONFIG.dark.ink)).toBe(true);
  });

  it('내 로고를 켜면 작품명 위에 로고 그림이 오고, 파일이 스냅샷 자산에 들어간다', () => {
    const s = ok(withOutro(build(), { ...OPTS, logoAssetId: 'logo-asset' }));
    expect(s.assets.some((a) => a.id === 'logo-asset' && a.kind === 'image')).toBe(true);
    const logo = cardFrame(s).overlays.find((o) => o.kind === 'image')!;
    expect(logo.assetId).toBe('logo-asset');
    expect(logo.box!.y + logo.box!.h).toBeLessThanOrEqual(clipOf(s, 'outro-title')!.box!.y);
    expect(validateSnapshot(JSON.parse(JSON.stringify(s))).ok).toBe(true);
    // 로고가 이미 자산에 있으면 다시 더하지 않는다
    const own = build(); const withAsset = { ...own, assets: [...own.assets, { id: 'logo-asset', kind: 'image' as const }] };
    expect(ok(withOutro(withAsset, { ...OPTS, logoAssetId: 'logo-asset' })).assets.filter((a) => a.id === 'logo-asset').length).toBe(1);
  });
});

const LINK = 'lefa.pics/r/abc1234';
const withLink = (s: ProjectSnapshot, link: string | null = LINK): ProjectSnapshot => ({ ...s, work: { ...s.work, link } });
type Rect = { name: string; x: number; y: number; w: number; h: number };
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w - 1e-6 && b.x < a.x + a.w - 1e-6 && a.y < b.y + b.h - 1e-6 && b.y < a.y + a.h - 1e-6;

describe('withOutro: 3초 카드 · 작품 링크 줄', () => {
  it('카드는 3초 · 글자는 0.4 · 0.9 · 링크 1.2 · Made with LEFA 1.4초에 뜬다 · 본편 한도는 영상 한도 − 3초', () => {
    expect(OUTRO_CONFIG.seconds).toBe(3);
    expect(outroMaxBodySeconds(30)).toBe(LENGTH_CONFIG.maxTotalSeconds - OUTRO_CONFIG.seconds); // 영상 한도 − 엔딩 카드 3초 (한도는 media-length-config 한 곳)
    const r = ok(withOutro(withLink(build()), OPTS)); const fps = r.fps; const start = outroScene(r).startFrame;
    expect(outroScene(r).durationFrames).toBe(3 * fps);
    const at = (id: string) => (clipOf(r, id)!.startFrame - start) / fps;
    expect([at('outro-title'), at('outro-by'), at('outro-link'), at('outro-mark'), at('outro-wordmark')]).toEqual([0.4, 0.9, 1.2, 1.4, 1.4]);
    for (const id of ['outro-title', 'outro-by', 'outro-link', 'outro-mark', 'outro-wordmark']) {
      const c = clipOf(r, id)!; expect(c.startFrame + c.durationFrames).toBe(r.durationFrames); // 글자는 카드 끝까지 (끝에서 한꺼번에 사라진다)
      expect(c.fadeInFrames).toBe(secondsToFrames(0.35, fps)); expect(c.fadeOutFrames).toBe(secondsToFrames(0.3, fps));
    }
    // 카드 그림 프레임에는 모든 글자가 완전히 떠 있다 (가장 늦은 Made with LEFA도 페이드인이 끝났다)
    const still = outroStillFrame(r)!;
    expect(still).toBeGreaterThanOrEqual(clipOf(r, 'outro-mark')!.startFrame + secondsToFrames(0.35, fps));
    expect(still).toBeLessThan(r.durationFrames - secondsToFrames(0.3, fps));
  });

  it('작품 주소가 있으면 링크 줄(work-link)이 Made with LEFA 위에 있고 글은 "View on Lefa" + 주소', () => {
    const r = ok(withOutro(withLink(build()), OPTS));
    expect(texts(r)).toEqual(['Gingerbread House', 'Designed by @brickmaker', `View on Lefa\n${LINK}`, 'Made with LEFA']);
    const c = clipOf(r, 'outro-link')!;
    expect(c.text).toEqual({ binding: 'work-link', content: '' });
    expect(c.textStyle).toMatchObject({ size: OUTRO_CONFIG.size.link, weight: OUTRO_CONFIG.link.weight, color: OUTRO_CONFIG.dark.ink, align: 'center' });
    expect(c.opacity).toBe(OUTRO_CONFIG.byAlpha);
    expect(c.box!.y + c.box!.h).toBeLessThanOrEqual(clipOf(r, 'outro-mark')!.box!.y);
    expect(validateSnapshot(JSON.parse(JSON.stringify(r))).ok).toBe(true);
    // 밝은 카드에서는 카드 글자색(검정)
    const s = withLink(build()); const last = sortedScenes(s.scenes).at(-1)!;
    const light = ok(withOutro({ ...s, scenes: s.scenes.map((x) => (x === last ? { ...x, environment: { ...x.environment, background: 'studio_light' } } : x)) }, OPTS));
    expect(clipOf(light, 'outro-link')!.textStyle!.color).toBe(OUTRO_CONFIG.light.ink);
  });

  it('작품 주소가 없으면(공개한 작품 없음) 링크 줄이 없고 자리도 비워 두지 않는다', () => {
    for (const link of [null, '', '  ']) {
      const r = ok(withOutro(withLink(build(), link), OPTS));
      expect(clipOf(r, 'outro-link')).toBeUndefined();
      expect(r.tracks.some((t) => t.id === OUTRO_IDS.link)).toBe(false);
      expect(texts(r)).toEqual(['Gingerbread House', 'Designed by @brickmaker', 'Made with LEFA']);
    }
    const none = ok(withOutro(withLink(build(), null), OPTS)); const some = ok(withOutro(withLink(build()), OPTS));
    expect(clipOf(none, 'outro-title')!.box!.y).toBeGreaterThan(clipOf(some, 'outro-title')!.box!.y - 1e-9); // 링크 줄이 없으면 묶음이 그만큼 아래로 내려오지는 않지만 더 위로 올라가지도 않는다
    expect(outroLayout('9:16', { title: 'A', by: true, logo: false, credit: false }).link).toBeNull();
  });

  it('옛 엔딩 카드의 주소 줄은 빠지고 카드의 링크 줄 하나만 남는다 (멱등 — 이미 붙은 스냅샷엔 다시 붙지 않는다)', () => {
    const s = withLink(build()); const r = ok(withOutro(s, OPTS));
    const links = r.tracks.flatMap((t) => t.clips).filter((c) => c.text?.binding === 'work-link');
    expect(links.map((c) => c.id)).toEqual(['outro-link']);
    expect(withOutro(r, OPTS)).toBe(r);
    expect(withOutro(r, { ...OPTS, title: 'Other' })).toBe(r);
    expect(r.tracks.filter((t) => t.id === OUTRO_IDS.link).length).toBe(1);
  });

  const TITLES = { one: 'Gingerbread', two: 'The Great Gingerbread House of the Winter Village Square' };
  const ADDRESSES = ['lefa.pics/r/abc1234', 'lefa.pics/projects/0a1b2c3d-4e5f-6789-abcd-ef0123456789'];
  for (const aspect of MEDIA_ASPECTS) {
    for (const [tName, title] of Object.entries(TITLES)) {
      for (const address of ADDRESSES) {
        for (const credit of [false, true]) {
          it(`${aspect} · 제목 ${tName === 'one' ? '1줄' : '2줄 + 로고 + by'} · ${address.length < 25 ? '짧은' : '긴'} 주소${credit ? ' · 크레딧 띠' : ''} — 상자가 겹치지 않고 안전영역 안`, () => {
            const rich = tName === 'two';
            const l = outroLayout(aspect, { title, by: rich, logo: rich, credit, link: address });
            const boxes: Rect[] = [['logo', l.logo], ['title', l.title], ['by', l.by], ['link', l.link], ['mark', l.mark], ['wordmark', l.wordmark]]
              .filter((e): e is [string, Rect] => !!e[1]).map(([name, b]) => ({ ...(b as Rect), name }));
            expect(boxes.map((b) => b.name)).toEqual(rich ? ['logo', 'title', 'by', 'link', 'mark', 'wordmark'] : ['title', 'link', 'mark', 'wordmark']);
            for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
              if (boxes[i]!.name === 'mark' && boxes[j]!.name === 'wordmark') continue; // 한 줄의 로고와 글자
              expect(overlap(boxes[i]!, boxes[j]!), `${boxes[i]!.name} overlaps ${boxes[j]!.name}`).toBe(false);
            }
            // 위에서 아래로: 묶음 → 링크 줄 → Made with LEFA
            expect(l.link!.y).toBeGreaterThanOrEqual((l.by ?? l.title)!.y + (l.by ?? l.title)!.h - 1e-9);
            expect(l.link!.y + l.link!.h).toBeLessThanOrEqual(l.mark.y + 1e-9);
            for (const b of boxes) expect(safeZoneEdges(aspect, b), `${b.name} leaves the safe zone`).toEqual([]);
          });
        }
      }
    }
  }
});

describe('withOutro: 밝은 영상은 반전', () => {
  it('마지막 3D 장면의 배경이 밝으면 카드는 밝게, 글자와 로고는 검정', () => {
    const s = build(); const scenes = sortedScenes(s.scenes); const last = scenes.at(-1)!;
    const light: ProjectSnapshot = { ...s, scenes: s.scenes.map((x) => (x === last ? { ...x, environment: { ...x.environment, background: 'studio_light' } } : x)) };
    expect(isLightOutro(light)).toBe(true);
    const r = ok(withOutro(light, OPTS)); const f = cardFrame(r);
    expect(f.environment.background).toBe(OUTRO_CONFIG.light.background);
    for (const o of f.overlays) expect(o.textStyle!.color).toBe(OUTRO_CONFIG.light.ink);
    // 어두운 배경(studio_dark · brick_red)은 그대로 어두운 카드
    for (const bg of OUTRO_CONFIG.darkBackgrounds) {
      const dark: ProjectSnapshot = { ...s, scenes: s.scenes.map((x) => (x === last ? { ...x, environment: { ...x.environment, background: bg as never } } : x)) };
      expect(isLightOutro(dark)).toBe(false);
    }
  });
});

describe('withOutro: 옛 엔딩 카드 · 음원 · 다른 것', () => {
  it('켜면 마지막 장면의 옛 엔딩 카드(작품명 · by · 주소 줄)는 빠지고, 첫 장면의 제목은 그대로다', () => {
    const s = ok(withOutro({ ...build(), work: { ...build().work, link: 'lefa.pics/r/abc1234' } }, OPTS));
    const last = sortedScenes(s.scenes).filter((x) => x.id !== OUTRO_IDS.scene).at(-1)!;
    const left = s.tracks.filter((t) => t.type === 'text' && !t.id.startsWith('track-outro')).flatMap((t) => t.clips);
    expect(left.some((c) => c.startFrame >= last.startFrame && ['title', 'creator', 'work-link'].includes(c.text!.binding))).toBe(false);
    expect(left.some((c) => c.text!.binding === 'title' && c.startFrame < last.startFrame)).toBe(true); // 첫 장면 제목
    // 본편 마지막 장면의 글자 · 카드 밖의 장면 길이는 건드리지 않는다
    expect(s.scenes.slice(0, -1)).toEqual(build().scenes);
  });

  it('장면이 하나뿐이면 옛 글자를 지우지 않는다 (그 글자가 첫 화면이다)', () => {
    const s = build(); const one: ProjectSnapshot = { ...s, scenes: [sortedScenes(s.scenes)[0]!].map((x) => ({ ...x, durationFrames: s.durationFrames })), };
    const r = ok(withOutro(one, OPTS));
    const before = one.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips).length;
    const after = r.tracks.filter((t) => t.type === 'text' && !t.id.startsWith('track-outro')).flatMap((t) => t.clips).length;
    expect(after).toBe(before);
  });

  it('끝까지 이어진 음악은 카드 끝까지 늘어난다 (끝에서 끝나지 않은 클립은 그대로)', () => {
    const s = build('cinematic-reveal', { musicAssetId: 'music' });
    const m = s.tracks.filter((t) => t.type === 'audio').flatMap((t) => t.clips)[0]!;
    expect(m.startFrame + m.durationFrames).toBe(s.durationFrames);
    const r = ok(withOutro(s, OPTS)); const m2 = r.tracks.filter((t) => t.type === 'audio').flatMap((t) => t.clips).find((c) => c.id === m.id)!;
    expect(m2.durationFrames).toBe(m.durationFrames + outroFrames(s.fps));
    expect(m2.outFrame - m2.inFrame).toBe(m2.durationFrames);
    expect(m2.startFrame + m2.durationFrames).toBe(r.durationFrames);
    expect(validateSnapshot(JSON.parse(JSON.stringify(r))).ok).toBe(true);
  });

  it('카드 장면은 빈 사진 장면이라 그릴 파일이 없다 (assetRefs 없음 · 모델 없음)', () => {
    const f = cardFrame(ok(withOutro(build(), OPTS)));
    expect(f.kind).toBe('media'); expect(f.media?.assetId).toBeNull(); expect(f.model).toBeNull();
  });
});

describe('카드 자리: 네 비율 모두 안전영역 안 · 글자끼리 겹치지 않는다', () => {
  const long = 'Kensington Palace Gardens Pavilion with the Winter Market and Skating Rink';
  it.each(MEDIA_ASPECTS)('%s', (aspect) => {
    for (const title of ['Winter Cottage', long]) for (const credit of [false, true]) for (const logo of [false, true]) {
      const l = outroLayout(aspect, { title, by: true, logo, credit });
      const boxes = [l.title, l.by, l.logo, l.mark, l.wordmark].filter((b): b is NonNullable<typeof b> => !!b);
      for (const b of boxes) expect(safeZoneEdges(aspect, b), `${aspect} ${JSON.stringify(b)}`).toEqual([]);
      const ys = [l.logo, l.title, l.by].filter((b): b is NonNullable<typeof b> => !!b);
      for (let i = 1; i < ys.length; i++) expect(ys[i]!.y).toBeGreaterThanOrEqual(ys[i - 1]!.y + ys[i - 1]!.h - 1e-9);
      expect(l.by!.y + l.by!.h).toBeLessThanOrEqual(l.mark.y + 1e-9); // 묶음이 Made with LEFA 줄 위에 있다
    }
  });

  it('긴 작품명은 두 줄까지 (…) — 상자 높이가 두 줄', () => {
    const one = outroLayout('9:16', { title: 'Winter Cottage', by: true, logo: false, credit: false });
    const two = outroLayout('9:16', { title: long, by: true, logo: false, credit: false });
    expect(two.title!.h).toBeGreaterThan(one.title!.h * 1.9); expect(two.title!.h).toBeLessThan(one.title!.h * 2.1);
  });

  it('프로젝트 비율은 box, 나머지 비율은 boxes에 — 다른 비율로 내보내도 같은 카드 (프로젝트 비율은 boxes에 없다)', () => {
    const s = ok(withOutro(build('cinematic-reveal', { aspect: '16:9' }), OPTS)); const c = clipOf(s, 'outro-title')!;
    expect(c.box).toEqual(outroLayout('16:9', { title: 'Gingerbread House', by: true, logo: false, credit: false }).title);
    expect(Object.keys(c.boxes!).sort()).toEqual(MEDIA_ASPECTS.filter((a) => a !== '16:9').sort());
  });
});

describe('카드 시간표', () => {
  it('작품명 → Designed by → 로고 순서로 떠오르고, 끝에서 사라진다 (카드 안에서만)', () => {
    const s = ok(withOutro(build(), OPTS)); const sc = outroScene(s); const fps = s.fps;
    const t = clipOf(s, 'outro-title')!, b = clipOf(s, 'outro-by')!, m = clipOf(s, 'outro-mark')!;
    expect(t.startFrame).toBe(sc.startFrame + secondsToFrames(OUTRO_CONFIG.at.title, fps));
    expect(b.startFrame).toBeGreaterThan(t.startFrame); expect(m.startFrame).toBeGreaterThan(b.startFrame);
    for (const c of [t, b, m]) { expect(c.startFrame + c.durationFrames).toBe(s.durationFrames); expect(c.fadeOutFrames).toBe(secondsToFrames(OUTRO_CONFIG.fadeOutSeconds, fps)); }
    // 카드 첫 프레임에는 글자가 없다 (본편에서 어두워지는 중)
    expect(evaluate(s, sc.startFrame, ctx)!.overlays.filter((o) => o.kind === 'text').length).toBe(0);
    // 마지막 프레임은 거의 사라진다
    const lastF = evaluate(s, s.durationFrames - 1, ctx)!.overlays.find((o) => o.text === 'Made with LEFA')!;
    expect(lastF.opacity).toBeLessThan(0.2);
  });

  it('fps 24 · 25 · 30 · 60 모두 검증을 통과한다', () => {
    for (const fps of [24, 25, 30, 60]) {
      const r = ok(withOutro(build('cinematic-reveal', { fps }), OPTS));
      const v = validateSnapshot(JSON.parse(JSON.stringify(r))); expect(v.ok, `${fps}: ${v.ok ? '' : JSON.stringify(v.issues)}`).toBe(true);
    }
  });
});

describe('복사용 캡션', () => {
  const en = (s: string, v: Record<string, string | number> = {}) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k]));
  it('공개한 작품이면 네 줄 — 새 작품 · 만든 곳 · 3D 주소 · 해시태그', () => {
    const lines = captionOf(en, { title: 'Winter Cottage', link: 'lefa.pics/r/winter-cottage' }).split('\n');
    expect(lines).toEqual([
      'My latest build — Winter Cottage.', `${OUTRO_CONFIG.caption.videoEmoji} Rendered with ${OUTRO_CONFIG.caption.account}`,
      `${OUTRO_CONFIG.caption.exploreEmoji} Explore in 3D — lefa.pics/r/winter-cottage`, OUTRO_CONFIG.caption.hashtags.join(' '),
    ]);
  });
  it('공개한 작품이 아니면 (비공개 · 샘플 · 사진만 · 빈 주소) 주소 줄을 뺀다', () => {
    for (const link of [null, '', '  ']) {
      const lines = captionOf(en, { title: 'Beach day', link }).split('\n');
      expect(lines.length).toBe(3); expect(lines.some((l) => l.includes('Explore in 3D'))).toBe(false); expect(lines[0]).toBe('My latest build — Beach day.');
    }
  });
  it('화면 언어로: 번역 함수를 거친다 (ko는 조사 자리표시 없이 "만든 곳: {account}")', () => {
    const ko = (s: string, v: Record<string, string | number> = {}) => ({ 'Rendered with {account}': '만든 곳: {account}' } as Record<string, string>)[s]?.replace('{account}', String(v.account)) ?? en(s, v);
    expect(captionOf(ko, { title: 'A', link: null }).split('\n')[1]).toBe(`${OUTRO_CONFIG.caption.videoEmoji} 만든 곳: ${OUTRO_CONFIG.caption.account}`);
  });
});

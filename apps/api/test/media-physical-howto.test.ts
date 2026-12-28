// 실물 창작자 "How to shoot" 안내 (D19): 내용 카탈로그의 완전성 · 숫자는 설정에서 · 사진 장수 표 ↔ P1 속도 · 안전영역 ↔ 앱의 안전영역 표 · 한 줄 팁 닫기 상태 · ko/ja 번역. 순수 — DB · 브라우저 없음
import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { mediaPhysicalHowto as ko } from '../../web/src/i18n/ko/media-physical-howto';
import { mediaPhysicalHowto as ja } from '../../web/src/i18n/ja/media-physical-howto';
import { SHOOT_COMMON, SHOOT_DIAGRAM_TEXT, SHOOT_GUIDE, SHOOT_NAMES, SHOOT_SLUGS, isShootSlug, parseLastGuide, shootGuideKeys, splitShot, type Line } from '../../web/src/lib/media/shoot-guide';
import { HOWTO_CONFIG, SHOOT_TIP_HIDDEN, keptHeightInSlotPct, keptWidthPct, photosForVideo, safeZoneFractions, safeZonePct, shootTipVisible, slotCoveredPct } from '../src/lib/media-physical-howto-config';
import { MEDIA_CONFIG } from '../src/lib/media-config';
import { PHYSICAL_CONFIG } from '../src/lib/media-physical-p1-config';
import { P2_CONFIG } from '../src/lib/media-physical-p2-config';
import { P3_CONFIG } from '../src/lib/media-physical-p3-config';
import { PHOTO_TEMPLATE_SLUGS } from '../src/lib/media-scene/photo-templates';

const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
/** 안내의 모든 줄 (키 + 값) */
const allLines = (): Line[] => Object.values(SHOOT_GUIDE).flatMap((g) => [g.caption, ...g.tips, g.extra.title, ...(g.extra.kind === 'table' ? [g.extra.note, ...g.extra.rows.flatMap((r) => [r.left, r.right])] : g.extra.rows)]);
/** 이 파일이 새로 정의하는 키 — 기존 키(템플릿 이름 · Before · After · Got it · Templates)는 뺀다 */
const REUSED = new Set(['Got it', 'Before', 'After', ...Object.values(SHOOT_NAMES), 'Templates']);
const OWN_CTX = ['Close|howto', `${SHOOT_DIAGRAM_TEXT.parts}|howto`, `${SHOOT_DIAGRAM_TEXT.step}|howto`];

describe('How to shoot — 카탈로그', () => {
  it('사진 템플릿 여섯 개마다 안내가 있다 (슬러그가 편집기의 사진 템플릿과 같다)', () => {
    expect([...SHOOT_SLUGS]).toEqual([...PHOTO_TEMPLATE_SLUGS]);
    expect(Object.keys(SHOOT_GUIDE).sort()).toEqual([...PHOTO_TEMPLATE_SLUGS].sort());
    for (const s of SHOOT_SLUGS) { expect(SHOOT_GUIDE[s].slug).toBe(s); expect(isShootSlug(s)).toBe(true); expect(SHOOT_NAMES[s]).toBeTruthy(); }
    expect(isShootSlug('cinematic-showcase')).toBe(false);
  });

  it('템플릿마다 체크리스트 6~8줄 · 캡션 · 표(Timelapse) 또는 샷 목록(나머지)이 있다', () => {
    for (const g of Object.values(SHOOT_GUIDE)) {
      expect(g.tips.length, g.slug).toBeGreaterThanOrEqual(6); expect(g.tips.length, g.slug).toBeLessThanOrEqual(8);
      expect(g.caption.key.length, g.slug).toBeGreaterThan(10);
      if (g.slug === 'build-timelapse') { expect(g.extra.kind).toBe('table'); expect(g.extra.rows).toHaveLength(4); }
      else { expect(g.extra.kind, g.slug).toBe('shots'); expect(g.extra.rows.length, g.slug).toBeGreaterThanOrEqual(3); expect(g.extra.rows.length, g.slug).toBeLessThanOrEqual(4); }
    }
  });

  it('같은 영어 문장이 두 줄에 쓰이지 않는다 — 공유하는 제목("Shot list")과 값만 다른 표 줄(10초 · 15초)만 예외', () => {
    const keys = allLines().map((l) => l.key);
    expect([...new Set(keys.filter((k, i) => keys.indexOf(k) !== i))].sort()).toEqual(['About {n} photos', 'Shot list', '{s} s video']);
  });

  it('숫자는 설정에서 온다: 문장의 {자리표시}가 값과 맞고, 범위 숫자("10–20")가 키에 박혀 있지 않다', () => {
    for (const l of allLines()) {
      expect(Object.keys(l.vars ?? {}).sort(), l.key).toEqual(vars(l.key));
      expect(l.key, l.key).not.toMatch(/\d+–\d+/);
    }
    const timelapse = SHOOT_GUIDE['build-timelapse'].tips;
    expect(timelapse.find((l) => l.key.startsWith('Take a photo each time'))!.vars).toEqual({ from: HOWTO_CONFIG.timelapse.everyMin[0], to: HOWTO_CONFIG.timelapse.everyMin[1] });
    expect(timelapse.find((l) => l.key.startsWith('Aim for'))!.vars).toEqual({ from: HOWTO_CONFIG.timelapse.totalPhotos[0], to: HOWTO_CONFIG.timelapse.totalPhotos[1] });
  });

  it('shootGuideKeys는 안내가 쓰는 키를 모두 모은다', () => {
    const keys = shootGuideKeys();
    for (const l of [...allLines(), ...Object.values(SHOOT_COMMON)]) expect(keys).toContain(l.key);
    for (const k of Object.values(SHOOT_DIAGRAM_TEXT)) expect(keys).toContain(k);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('How to shoot — 앱의 한도와 같은 숫자', () => {
  it('Detail Reveal의 점 수 · Final Brick의 마지막 사진 수의 위쪽 끝은 앱의 한도(P2)에서 온다', () => {
    expect(HOWTO_CONFIG.detail.points[1]).toBe(P2_CONFIG.focus.maxPoints);
    expect(HOWTO_CONFIG.finalBrick.lastPhotos[1]).toBe(P2_CONFIG.finalBrick.lastPhotos);
  });
  it('캐러셀 안내의 비율은 앱의 캐러셀 비율(P3)이고, 표지 그림의 글자도 같은 값이다', () => {
    expect([...HOWTO_CONFIG.carousel.aspects]).toEqual([...P3_CONFIG.carousel.aspects]);
    expect(HOWTO_CONFIG.carousel.cover).toBe(P3_CONFIG.carousel.defaultAspect);
    const tip = SHOOT_GUIDE['photo-carousel'].tips.find((l) => l.key.startsWith('Use {a} or {b}'))!;
    expect(tip.vars).toEqual({ a: P3_CONFIG.carousel.aspects[0], b: P3_CONFIG.carousel.aspects[1] });
  });
  it('배속은 "예를 들어"로만 쓴다: 앱의 Quick 배속은 더 넓으니(최대 8×) 안내 범위가 한도처럼 읽히지 않게', () => {
    expect(Math.max(...P2_CONFIG.speed.quick)).toBeGreaterThan(HOWTO_CONFIG.finalBrick.speedX[1]);
    expect(SHOOT_GUIDE['final-brick'].tips.some((l) => /speed it up, for example \{slow\}–\{fast\}×/.test(l.key))).toBe(true);
  });
  it('Technique Tutorial 안내의 사진 수 한도는 앱의 단계 한도(P3)이고, 체크리스트 한 줄이 그 값을 말한다', () => {
    expect(HOWTO_CONFIG.tutorial.maxPhotos).toBe(P3_CONFIG.steps.max);
    const cap = SHOOT_GUIDE['technique-tutorial'].tips.filter((l) => l.key.startsWith('Technique Tutorial uses up to {max} steps'));
    expect(cap).toHaveLength(1); expect(cap[0]!.vars).toEqual({ max: P3_CONFIG.steps.max });
    // 샷 목록의 결과는 한 장 (편집기의 결과 장면은 사진 한 장 · 마지막 사진) — "정면과 옆" 두 장이 한도를 넘기지 않게
    const rows = SHOOT_GUIDE['technique-tutorial'].extra; if (rows.kind !== 'shots') throw new Error('shots');
    expect(rows.rows.some((r) => /^Result — .*last photo/.test(r.key))).toBe(true);
  });
  it('Technique Tutorial 그림의 번호 1 · 2 · 3은 체크리스트 1 · 2 · 3번 줄 (부품 사진 · 단계 사진 · 모델 위아래 여백)', () => {
    const [a, b, c] = SHOOT_GUIDE['technique-tutorial'].tips.map((l) => l.key);
    expect([/^Start with a parts photo/.test(a!), /^Take one photo per step/.test(b!), /^Leave space above and below the model/.test(c!)]).toEqual([true, true, true]);
  });
});

describe('How to shoot — 번역 (ko · ja)', () => {
  const own = (k: string) => !REUSED.has(k) && !Object.values(SHOOT_DIAGRAM_TEXT).slice(1).includes(k as never);
  for (const [lang, cat] of [['ko', ko], ['ja', ja]] as const) {
    it(`${lang}: 안내의 모든 영어 문장이 번역돼 있다 (전역 카탈로그로 읽는다)`, () => {
      const missing = shootGuideKeys().filter((k) => !CATALOGS[lang][k] && !CATALOGS[lang][`${k}|howto`]);
      expect(missing).toEqual([]);
    });
    it(`${lang}: 새 카탈로그에는 쓰는 키만 있고 (죽은 키 없음) 빠진 키도 없다`, () => {
      const need = [...shootGuideKeys().filter(own), ...OWN_CTX].sort();
      expect(Object.keys(cat).sort()).toEqual(need);
    });
    it(`${lang}: 번역도 같은 자리표시를 쓰고, 샷 목록은 " — "로 나뉜다`, () => {
      for (const [k, v] of Object.entries(cat)) { if (!k.includes('|')) expect(vars(v), k).toEqual(vars(k)); }
      for (const g of Object.values(SHOOT_GUIDE)) if (g.extra.kind === 'shots') for (const r of g.extra.rows) {
        const x = splitShot(cat[r.key]!); expect(x.title.length, r.key).toBeGreaterThan(0); expect(x.desc.length, r.key).toBeGreaterThan(0);
      }
    });
  }
  it('ko: 해요체, 변수 뒤 조사 자리표시 "(으)로" 없음, 숫자 범위는 ~', () => {
    for (const [k, v] of Object.entries(ko)) { expect(v, k).not.toContain('(으)로'); if (k.includes('{from}–{to}')) expect(v, k).toContain('{from}~{to}'); }
    expect(ko['Take a photo each time you finish a part, or every {from}–{to} minutes.']).toBe('부분을 끝낼 때마다, 또는 {from}~{to}분마다 한 장씩 찍어요.');
  });
  it('ja: 숫자와 단위 사이에 공백이 없고, 범위는 〜, 템플릿 이름은 영어 그대로', () => {
    for (const [k, v] of Object.entries(ja)) { expect(v, k).not.toMatch(/[}\d]\s+(枚|秒|分|時間|倍|か所|%)/); expect(v, k).not.toMatch(/\d–\d|\}–\{/); }
    for (const s of SHOOT_SLUGS) expect(CATALOGS.ja[SHOOT_NAMES[s]]).toBe(SHOOT_NAMES[s]);
    expect(ja['A {from}–{to} hour build']).toBe('{from}〜{to}時間かかる組み立て');
  });
});

describe('How to shoot — 사진 장수 표 ↔ P1의 속도', () => {
  it('영상 10초 · 15초 → 약 20장 · 40장 (Medium 속도 0.25초 · Open 2초 · 마지막 3초 멈춤을 뺀 값)', () => {
    expect(PHYSICAL_CONFIG.speeds.medium).toBe(0.25);
    expect(photosForVideo(10)).toBe(20); expect(photosForVideo(15)).toBe(40);
    const rows = SHOOT_GUIDE['build-timelapse'].extra; if (rows.kind !== 'table') throw new Error('table');
    expect(rows.rows.slice(2).map((r) => [r.left.vars, r.right.vars])).toEqual([[{ s: 10 }, { n: 20 }], [{ s: 15 }, { n: 40 }]]);
  });
  it('느린 속도일수록 같은 영상에 사진이 적게 든다 · 짧은 영상은 0장 아래로 내려가지 않는다', () => {
    expect(photosForVideo(15, 'slow')).toBeLessThan(photosForVideo(15, 'medium')); expect(photosForVideo(15, 'medium')).toBeLessThan(photosForVideo(15, 'fast'));
    expect(photosForVideo(1)).toBe(0);
  });
  it('안내의 "20~40장"이 표의 20 · 40장과 같은 설정 범위다', () => {
    const [lo, hi] = HOWTO_CONFIG.timelapse.totalPhotos;
    expect(photosForVideo(HOWTO_CONFIG.timelapse.table.videoSeconds[0]!)).toBe(lo); expect(photosForVideo(HOWTO_CONFIG.timelapse.table.videoSeconds[1]!)).toBe(hi);
  });
});

describe('How to shoot — 안전영역', () => {
  it('9:16 그림의 띠는 앱의 안전영역 표(MEDIA_CONFIG.safeZone)에서 온다 — 위 14% · 아래 35% · 양옆 6%', () => {
    const f = safeZoneFractions('9:16'); const [w, h] = MEDIA_CONFIG.image.size['9:16']; const z = MEDIA_CONFIG.safeZone['9:16'];
    expect(f.top).toBe(z.top / h); expect(f.bottom).toBe(z.bottom / h); expect(f.side).toBe(Math.max(z.left, z.right) / w);
    expect([f.top, f.bottom, f.side].map((x) => Math.round(x * 100))).toEqual([14, 35, 6]);
  });
});

describe('How to shoot — 구도 문구는 앱이 실제로 하는 일과 같다 (숫자는 앱 함수로 잰다)', () => {
  const tipOf = (slug: keyof typeof SHOOT_GUIDE, start: string) => SHOOT_GUIDE[slug].tips.find((l) => l.key.startsWith(start))!;
  it('9:16에 사진을 채우면 세로 사진은 폭의 75%, 가로는 4:3이 42% · 16:9가 32%만 남는다', () => {
    const { portrait, landscape } = HOWTO_CONFIG.shapes;
    expect([keptWidthPct(portrait), keptWidthPct(landscape[0]!), keptWidthPct(landscape[1]!)]).toEqual([75, 42, 32]);
    expect(tipOf('build-timelapse', 'Hold the phone upright').vars).toEqual({ p: 75, a: 42, b: 32 });
    expect(tipOf('before-after', 'Hold the phone upright').vars).toEqual({ p: 75, a: 42, b: 32 });
    expect(tipOf('detail-reveal', 'Hold the phone upright').vars).toEqual({ a: 42, b: 32 });
  });
  it('"아래는 비워 둬요"의 숫자는 안전영역 표의 아래 띠다 (35%) — 가운데 3분의 1이라는 말은 없다', () => {
    const bottom = safeZonePct().bottom; expect(bottom).toBe(35);
    expect(tipOf('build-timelapse', 'Frame the finished model').vars).toEqual({ bottom });
    expect(tipOf('before-after', 'Keep the model in the upper middle').vars).toEqual({ bottom });
    expect(Object.values(SHOOT_GUIDE).flatMap((g) => g.tips).some((l) => /middle third/.test(l.key))).toBe(false);
  });
  it('Before & After는 두 사진을 앱이 맞춰 주지 않는다고 말한다', () => {
    expect(SHOOT_GUIDE['before-after'].tips.some((l) => /doesn’t line them up/.test(l.key))).toBe(true);
  });
  it('Technique Tutorial · Photo carousel: 사진 칸은 세로 사진의 높이를 4:5에서 61% · 1:1에서 44%만 보여 주고, 9:16에서는 칸 아래 절반쯤이 앱 단추 밑이다', () => {
    const { portrait } = HOWTO_CONFIG.shapes;
    expect([keptHeightInSlotPct(portrait, '4:5'), keptHeightInSlotPct(portrait, '1:1'), keptHeightInSlotPct(portrait, '9:16')]).toEqual([61, 44, 88]);
    expect(slotCoveredPct('9:16')).toBe(53);
    expect(tipOf('technique-tutorial', 'Leave space above and below').vars).toEqual({ aspect: '4:5', pct: 61 });
    expect(tipOf('technique-tutorial', 'In {aspect}').vars).toEqual({ aspect: '9:16', covered: 53 });
    expect(tipOf('photo-carousel', 'The photo area shows only').vars).toEqual({ ra: '4:5', rb: '1:1', a: 61, b: 44 });
    expect(Object.values(SHOOT_GUIDE).flatMap((g) => g.tips).some((l) => /^Fill the frame/.test(l.key))).toBe(false);
  });
  it('Photo carousel: 제목은 사진 위의 띠에 들어간다고 말한다 (사진 속 위 여백이 제목 자리라는 말은 없다)', () => {
    const g = SHOOT_GUIDE['photo-carousel']; const rows = g.extra; if (rows.kind !== 'shots') throw new Error('shots');
    expect(g.caption.key).toMatch(/title goes above the photo/); expect(rows.rows[0]!.key).toMatch(/title goes above the photo/);
    expect([...g.tips, ...rows.rows].some((l) => /space above for the title/.test(l.key))).toBe(false);
  });
});

describe('How to shoot — 한 줄 팁 닫기 상태', () => {
  it('닫았다고 적힌 것만 숨기고, 읽지 못했거나 다른 값이면 보인다 (localStorage가 막혀도 동작)', () => {
    expect(shootTipVisible(null)).toBe(true); expect(shootTipVisible(undefined)).toBe(true); expect(shootTipVisible('')).toBe(true); expect(shootTipVisible('0')).toBe(true);
    expect(shootTipVisible(SHOOT_TIP_HIDDEN)).toBe(false);
  });
  it('기억 키 둘은 이 앱의 것이고 서로 다르다 · 마지막 템플릿은 모르는 값이면 무시한다', () => {
    const { tipHidden, lastGuide } = HOWTO_CONFIG.storage;
    expect(tipHidden).toBe('lefa.media.shootTip.hidden'); expect(lastGuide).toBe('lefa.media.shootGuide.last'); expect(tipHidden).not.toBe(lastGuide);
    expect(parseLastGuide('before-after')).toBe('before-after'); expect(parseLastGuide('nope')).toBeNull(); expect(parseLastGuide(null)).toBeNull();
  });
});

describe('How to shoot — splitShot', () => {
  it('"제목 — 설명"을 나누고, 구분자가 없으면 제목만', () => {
    expect(splitShot('Before — The start: a base.')).toEqual({ title: 'Before', desc: 'The start: a base.' });
    expect(splitShot('Only a title')).toEqual({ title: 'Only a title', desc: '' });
  });
});

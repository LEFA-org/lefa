// 안전영역을 바꾼 뒤(9:16 위 220 · 아래 400 → 위 270 · 아래 672)에도 예전에 만든 프로젝트가 멀쩡한지 (순수, DB 없음).
// 픽스처 legacy-9x16-snapshots.json.gz = 옛 안전영역(MEDIA_CONFIG.safeZoneLegacy)으로 템플릿 8종을 9:16 · 20초 · 모델 + 단계로 만든 스냅샷과 같은 것에 브랜드(끝맺는 말 · 손잡이)를 입힌 것.
// 만든 법: 이 저장소의 buildProjectFromTemplate / applyBrand를 main(c28cc3b) 시점 코드 그대로, 안전영역 값만 옛 값으로 두고 (그 시점의 main이 저장하던 모양) JSON → gzip
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { MEDIA_TEMPLATES, resolveText, safeZoneEdges, sortedScenes, validateSnapshot, type Box, type ProjectSnapshot } from '../src/lib/media-scene';
import { mergeLegacyBrandOutro, migrateLegacyZone } from '../src/lib/media-scene/legacy-zone';
import { withWorkLink, yieldedLinks } from '../src/lib/media-scene/ending';
import { fixAllQuality, runQualityCheck } from '../src/lib/media-scene/quality';
import { applyBrand } from '../src/lib/media-scene/brand';
import { DEFAULT_BRAND, brandColor, validateBrandData } from '../src/lib/media-scene/brand-data';
import { ASSEMBLY_ENGINES } from '../src/lib/media-scene/templates';
import { buildProjectFromTemplate, type MediaTemplateSlug, type PastTemplateSlug } from '../src/lib/media-scene';

// 읽을 때 서버가 넣는 공개 작품 주소까지 넣어 둔다 — 주소 줄(work-link)도 보이는 글자가 되어 점검 · 겹침이 그 줄까지 본다
const RAW = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/legacy-9x16-snapshots.json.gz', import.meta.url))).toString()) as Record<string, ProjectSnapshot>;
const FIXTURE = Object.fromEntries(Object.entries(RAW).map(([k, v]) => [k, withWorkLink(v, 'lefa.pics/r/abc123')])) as Record<string, ProjectSnapshot>;
const KEYS = Object.keys(FIXTURE);
/** 안전영역을 바꾸기 전에 있던 템플릿: 지금 목록(템플릿 개편의 새 템플릿 listed: 'v3'와 조립 엔진 템플릿(Cinematic · Exploded · Dynamic Assembly)은 그때 없었다 — 저장본이 없다) + 지금은 지운 Instructions Promo(Cinematic Assembly로 옮겨 감 — 옛 프로젝트는 그대로 열린다) */
const OLD_SLUGS = [...MEDIA_TEMPLATES.filter((x) => !x.photoFirst && x.listed !== 'v3' && !ASSEMBLY_ENGINES.includes(x.slug)).map((x) => x.slug), 'instructions-promo-light'] as (MediaTemplateSlug | PastTemplateSlug)[];
const input = (s: ProjectSnapshot) => ({ snapshot: s, aspect: '9:16' as const, bounds: null });
const zoneItems = (s: ProjectSnapshot) => runQualityCheck(input(s)).items.filter((i) => i.rule === 'text_safe_zone');
const texts = (s: ProjectSnapshot) => s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips.map((c) => ({ c, t })));
/** 지금 화면에 보일 수 있는 글자 (값이 없어 숨는 것 · 조립 진행률 · 물러난 주소 줄은 빼고) */
const visible = (s: ProjectSnapshot) => { const y = yieldedLinks(s); return texts(s).filter(({ c }) => c.text && c.text.binding !== 'build-progress' && !y.has(c.id) && resolveText(c.text, s.work) !== null); };
const overlapping = (s: ProjectSnapshot) => {
  const out: string[] = [];
  const all = visible(s);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i]!.c, b = all[j]!.c;
    if (!(a.startFrame < b.startFrame + b.durationFrames && b.startFrame < a.startFrame + a.durationFrames) || !a.box || !b.box) continue;
    const ox = Math.min(a.box.x + a.box.w, b.box.x + b.box.w) - Math.max(a.box.x, b.box.x), oy = Math.min(a.box.y + a.box.h, b.box.y + b.box.h) - Math.max(a.box.y, b.box.y);
    if (ox > 1e-6 && oy > 1e-6) out.push(`${a.id}~${b.id}`);
  }
  return out;
};

describe('saved 9:16 projects made before the safe zone change', () => {
  it('the fixture is the old geometry: without the migration every template has text outside the new safe zone', () => {
    // 픽스처는 통합 전 8종 (템플릿 통합 A로 지운 Satisfying Build · Technical Showcase Light의 옛 프로젝트도 — 별칭으로 열린다)
    expect(KEYS.length).toBe(8 * 2);
    for (const slug of OLD_SLUGS) expect(KEYS).toContain(slug); // 새 템플릿(listed: 'v3' · 조립 엔진 템플릿)은 안전영역 변경 전의 저장본이 없다
    expect(KEYS).toEqual(expect.arrayContaining(['satisfying-build', 'technical-showcase-light']));
    for (const k of KEYS) expect(zoneItems(FIXTURE[k]!).length, k).toBeGreaterThan(0);
  });

  it('loading re-places the template text: no safe-zone warning, no text on text, still valid', () => {
    for (const k of KEYS) {
      const s = migrateLegacyZone(FIXTURE[k]!);
      expect(zoneItems(s).map((i) => i.id), k).toEqual([]);
      expect(overlapping(s), k).toEqual([]);
      expect(validateSnapshot(JSON.parse(JSON.stringify(s))).ok, k).toBe(true);
      for (const { c } of texts(s)) expect(safeZoneEdges('9:16', c.box!), `${k} ${c.id}`).toEqual([]);
    }
  });

  it('is idempotent, and leaves a snapshot that was already built with the new zone untouched', () => {
    for (const k of KEYS) { const s = migrateLegacyZone(FIXTURE[k]!); expect(migrateLegacyZone(s), k).toBe(s); }
    const fresh = migrateLegacyZone(FIXTURE[KEYS[0]!]!);
    expect(migrateLegacyZone(fresh)).toBe(fresh);
  });

  it('keeps the distances between the template texts (the stack is only shifted)', () => {
    for (const k of KEYS) {
      const before = FIXTURE[k]!; const after = migrateLegacyZone(before);
      const ids = (s: ProjectSnapshot) => texts(s).filter(({ t }) => t.id === 'track-text-title' || t.id === 'track-text-sub' || t.id === 'track-text-cta');
      const b = ids(before), a = ids(after);
      for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
        if (b[i]!.c.box!.y + b[i]!.c.box!.h > b[j]!.c.box!.y + b[j]!.c.box!.h) continue;
        const gapB = b[j]!.c.box!.y - (b[i]!.c.box!.y + b[i]!.c.box!.h), gapA = a[j]!.c.box!.y - (a[i]!.c.box!.y + a[i]!.c.box!.h);
        expect(gapA, `${k} ${b[i]!.c.id}→${b[j]!.c.id}`).toBeCloseTo(gapB, 9);
      }
    }
  });

  it('a text the person moved is left where it was and the check still names it; the Fix pushes it in without landing on other text', () => {
    const base = FIXTURE['cinematic-reveal']!;
    const move = (s: ProjectSnapshot, id: string, box: Box): ProjectSnapshot => ({ ...s, tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === id ? { ...c, box } : c)) })) });
    const sub = texts(base).find(({ c }) => c.id === 'text-sub-1')!.c;
    // 사람이 둘째 줄을 새 안전영역 아래(예전 안전영역 안)로 옮겨 둔 것
    const mine = move(base, 'text-sub-1', { ...sub.box!, y: sub.box!.y - 0.01, x: sub.box!.x + 0.05, w: 0.4 });
    const s = migrateLegacyZone(mine);
    expect(texts(s).find(({ c }) => c.id === 'text-sub-1')!.c.box).toEqual(texts(mine).find(({ c }) => c.id === 'text-sub-1')!.c.box);
    expect(zoneItems(s).map((i) => i.id)).toEqual(['text_safe_zone:text-sub-1']);
    const fixed = fixAllQuality(input(s)).snapshot;
    expect(zoneItems(fixed)).toEqual([]);
    expect(overlapping(fixed)).toEqual([]);
    // 같은 줄 세로 겹침이 있는 보기: 제목과 같은 칸으로 내려가 있는 둘째 줄도 Fix가 제목을 위로 밀어 겹치지 않는다
    const stacked = move(base, 'text-sub-1', { ...sub.box! });
    const loaded = stacked; // 옛 자리 그대로 (이전 없이) — 이전하지 않은 스냅샷에도 Fix는 겹치지 않아야 한다
    const all = fixAllQuality(input(loaded)).snapshot;
    expect(overlapping(all)).toEqual([]);
  });

  it('every legacy template, unmigrated, gets a Fix that does not stack text on text either', () => {
    for (const k of KEYS) {
      const s = FIXTURE[k]!;
      const fixed = fixAllQuality(input(s)).snapshot;
      expect(overlapping(fixed), k).toEqual([]);
      expect(sortedScenes(fixed.scenes).length).toBe(sortedScenes(s.scenes).length);
    }
  });

  it('an old brand closing line track is folded into the one closing line: one call to action, no “too many” advice', () => {
    const olds = KEYS.filter((k) => k.endsWith('+brand'));
    expect(olds.length).toBe(8); // 통합 전 8종
    for (const k of olds) {
      const raw = FIXTURE[k]!;
      expect(raw.tracks.some((t) => t.id === 'track-text-brand-outro'), k).toBe(true);
      const s = mergeLegacyBrandOutro(migrateLegacyZone(raw));
      expect(s.tracks.some((t) => t.id === 'track-text-brand-outro'), k).toBe(false);
      expect(texts(s).filter(({ c }) => c.text?.content === 'Follow @mybricks').length, k).toBe(1);
      expect(runQualityCheck(input(s)).items.filter((i) => i.id === 'ending:cta'), k).toEqual([]);
      expect(overlapping(s), k).toEqual([]);
      expect(mergeLegacyBrandOutro(s), k).toBe(s);
      expect(validateSnapshot(JSON.parse(JSON.stringify(s))).ok, k).toBe(true);
    }
    // 고친 줄은 그대로 남는다
    const raw = FIXTURE['cinematic-reveal+brand']!;
    const edited = { ...raw, tracks: raw.tracks.map((t) => (t.id !== 'track-text-brand-outro' ? t : { ...t, clips: t.clips.map((c) => ({ ...c, text: { binding: 'custom' as const, content: 'Mine instead' } })) })) };
    expect(mergeLegacyBrandOutro(edited)).toBe(edited);
  });

  it('folding the old brand line keeps the brand look: same colour, weight and size as a brand applied now (three-colour brand)', () => {
    const v = validateBrandData({ ...DEFAULT_BRAND, colors: ['#f2c94c', '#7cc4f2', '#e5674f'], titleWeight: 700, bodyWeight: 400, outro: 'Follow @mybricks', handle: '@mybricks' });
    if (!v.ok) throw new Error('brand');
    const brand = { presetId: null, name: 'Mine', data: v.data, logoAssetId: null };
    for (const slug of OLD_SLUGS) {
      // 옛 저장본: main이 입히던 모양 — 끝맺는 말은 따로 줄, 48px · 굵기 700 · 브랜드의 세 번째 색
      const old = { ...FIXTURE[`${slug}+brand`]!, brand };
      const oldLine = old.tracks.find((x) => x.id === 'track-text-brand-outro')!.clips[0]!;
      const oldStyle = { size: 48, weight: 700 as const, color: '#e5674f' };
      const aged: ProjectSnapshot = { ...old, tracks: old.tracks.map((x) => (x.id !== 'track-text-brand-outro' ? x : { ...x, clips: [{ ...oldLine, textStyle: { ...oldLine.textStyle!, ...oldStyle } }] })) };
      const merged = mergeLegacyBrandOutro(migrateLegacyZone(aged));
      const line = texts(merged).find(({ t: tr }) => tr.id === 'track-text-cta')!.c;
      const fresh = applyBrand(buildProjectFromTemplate(slug, { aspect: '9:16', hasModel: true, modelAssetId: 'model', title: 'Gingerbread House', creator: 'Orion Pobursky', partCount: 1461, dimensions: { length: 38, width: 20, height: 26, unit: 'cm' }, hasBuildSteps: true }).snapshot, brand, 'unchanged');
      if (!fresh.ok) throw new Error('apply');
      const now = texts(fresh.snapshot).find(({ t: tr }) => tr.id === 'track-text-cta')!.c;
      expect(line.text?.content, slug).toBe('Follow @mybricks');
      expect(line.textStyle, slug).toMatchObject({ color: brandColor(v.data, 'outro'), weight: 700, size: now.textStyle!.size, align: now.textStyle!.align });
      expect(line.textStyle, slug).toEqual(now.textStyle);
      expect(mergeLegacyBrandOutro(merged), slug).toBe(merged); // 멱등
    }
  });

  it('a project without a brand, or whose old line the person edited or whose own closing line wins, is not restyled', () => {
    const plain = FIXTURE['cinematic-reveal']!;
    expect(mergeLegacyBrandOutro(plain)).toBe(plain);
    // 사람이 쓴 엔딩 문구가 있으면 옛 줄만 빼고 그 문구의 모양은 그대로
    const raw = FIXTURE['cinematic-reveal+brand']!;
    const typed = { ...raw, tracks: raw.tracks.map((x) => (x.id !== 'track-text-cta' ? x : { ...x, clips: x.clips.map((c) => ({ ...c, text: { binding: 'custom' as const, content: 'Mine' }, textStyle: { size: 36, weight: 500 as const, color: '#abcdef', align: 'left' as const } })) })) };
    const merged = mergeLegacyBrandOutro(typed);
    expect(texts(merged).find(({ t: tr }) => tr.id === 'track-text-cta')!.c.textStyle).toEqual({ size: 36, weight: 500, color: '#abcdef', align: 'left' });
    expect(merged.tracks.some((x) => x.id === 'track-text-brand-outro')).toBe(false);
  });
});

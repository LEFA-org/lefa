// 편집기 D5 엔진 (engine5): 긴 제목은 같은 크기로 두 줄 (결정 7) · Cinematic Reveal 조립의 "N% built" (결정 8) · 템플릿 바꾸기 요약 (결정 1) ·
// 변환 뒤 다시 적용 (결정 9) · 올린 원본의 실제 단계 · 템플릿 잠금 · 배경 범위 · Project 패널 값 · 제목 프레임. 순수 — DB · 브라우저 없음
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { TITLE_CONFIG } from '../src/lib/media-direction-config';
import { previewTemplateSwitch, setAspect, setBackground, setLength, setMusic, setWork } from '../src/lib/media-quick';
import {
  MEDIA_ASPECTS, MEDIA_TEMPLATES, SLOT_STYLE, TEMPLATE_LOCK_NOTES, TEMPLATE_LOCK_REASONS, applyTemplate, backgroundScope, buildProjectFromTemplate, buildStepsOf, commit, countSourceSteps, createHistory,
  describeTemplateSwitch, dismissReapply, estimateTextWidth, evaluate, findTemplate, isStepLine, linkBox, listText, markBuiltWhileConverting, needsReapplyAfterConversion,
  projectDefaults, safeZoneRect, sceneFrames, sceneThumbFrame, setProjectBackground, setSceneBackground, sortedScenes, sourceHasSteps, sourceStepCount, switchSummaryText, templateAvailability,
  textModelOverlaps, titleFrameOf, titleNeededLines, titleSlotLines, titleSlotLinesOf, undo, validateSnapshot, wrappedLineCount,
  type Box, type MediaAspect, type MediaTemplateSlug, type ProjectSnapshot, type TemplateBuildOptions,
} from '../src/lib/media-scene';
import { CTA_TRACK } from '../src/lib/media-scene/ending';
import { runQualityCheck } from '../src/lib/media-scene/quality';
import { lineHeightFrac } from '../src/lib/media-scene/text-edit';
import { applyStyle, previewTemplateSwitchStyled } from '../src/lib/media-scene/style';
import { gridModel } from './media-scene-fixture';

const FPS = 30;
// 사진 템플릿(실물 창작자 P1 — photoFirst)은 3D 모델 매트릭스가 아니라 test/media-physical-p1에서
// Detail Edit(S12)는 글자 줄이 기본으로 숨겨져 있고 엔딩 장면이 없다 — 이 시험은 보이는 제목을 전제로 한다 (test/media-tpl-detail이 따로 본다)
const SLUGS = MEDIA_TEMPLATES.filter((t) => !t.photoFirst && !t.loop && t.slug !== 'detail-edit').map((t) => t.slug);
const model = gridModel({ steps: true });
const flat = gridModel({ steps: false });
const B = model.bounds;
const build = (slug: MediaTemplateSlug, aspect: MediaAspect, o: Partial<TemplateBuildOptions> = {}) => buildProjectFromTemplate(slug, {
  aspect, durationS: 20, fps: FPS, hasModel: true, modelAssetId: 'model', title: 'Winter Cabin', creator: 'Mira Kim', partCount: 412, hasBuildSteps: true, model, ...o,
});
const clips = (s: ProjectSnapshot) => s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips.map((c) => ({ t, c })));
const titles = (s: ProjectSnapshot) => clips(s).filter((x) => x.c.text?.binding === 'title').map((x) => x.c);
const inSafe = (aspect: MediaAspect, b: Box) => { const z = safeZoneRect(aspect); const e = 1e-9; return b.x >= z.x - e && b.y >= z.y - e && b.x + b.w <= z.x + z.w + e && b.y + b.h <= z.y + z.h + e; };
const overlap = (a: Box, b: Box) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-9 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1e-9;

// 긴 제목: 한국어 · 일본어 · 영어 (두 줄 · 세 줄 이상)
const LONG = {
  ko: '눈 내리는 겨울 숲속의 작은 통나무집과 증기기관차 정거장',
  ja: '雪の降る冬の森の小さなログハウスと蒸気機関車の駅舎',
  en: 'The Gingerbread House at the Winter Market',
  enLong: 'The Little Log Cabin and Steam Train Station in a Snowy Winter Forest by the Frozen Lake',
} as const;

describe('text width estimate (the font table the engine measures titles with)', () => {
  it('matches what Chromium measures for Wanted Sans within 1% and counts wrapped lines like the renderer', () => {
    // Chromium canvas, 700 1000px "Wanted Sans Variable" (calibration run 2026-12-08)
    expect(estimateTextWidth('Winter Cabin', 1000, 700) / 6387.7).toBeCloseTo(1, 1);
    expect(Math.abs(estimateTextWidth('Gingerbread House', 1000, 700) / 9362.8 - 1)).toBeLessThan(0.01);
    expect(estimateTextWidth('겨울집', 100, 700)).toBeCloseTo(259.5, 5);
    expect(estimateTextWidth('冬の家', 100, 500)).toBeCloseTo(259.5, 5);
    expect(estimateTextWidth('é', 1000, 700)).toBe(estimateTextWidth('e', 1000, 700));
    expect(wrappedLineCount('Winter Cabin', 1000, 72, 700)).toBe(1);
    expect(wrappedLineCount('Winter Cabin', 300, 72, 700)).toBe(2);
    expect(wrappedLineCount('', 300, 72, 700)).toBe(1);
  });
});

describe('long titles: up to two lines at the same size (decision 7)', () => {
  it('the title box is one line when the title fits and two when it needs two, bottom on the second line, size unchanged', () => {
    for (const aspect of MEDIA_ASPECTS) {
      const lh = lineHeightFrac(aspect, SLOT_STYLE.title.size); const z = safeZoneRect(aspect); const sub = lineHeightFrac(aspect, SLOT_STYLE.sub.size);
      for (const title of ['Winter Cabin', ...Object.values(LONG)]) {
        const want = Math.min(TITLE_CONFIG.maxLines, titleNeededLines(aspect, title));
        for (const slug of SLUGS) {
          const s = build(slug, aspect, { title }).snapshot;
          for (const c of titles(s)) {
            expect(c.textStyle!.size, `${slug} ${aspect}`).toBe(SLOT_STYLE.title.size);
            expect(c.box!.h, `${slug} ${aspect} ${title}`).toBeCloseTo(lh * want, 9);
            expect(c.box!.y + c.box!.h).toBeCloseTo(z.y + z.h - sub, 9);
            expect(inSafe(aspect, c.box!)).toBe(true);
          }
        }
      }
    }
    // 고른 제목이 실제로 두 줄 · 세 줄 경우를 덮는다
    expect(titleNeededLines('9:16', LONG.ko)).toBe(2);
    expect(titleNeededLines('9:16', LONG.ja)).toBe(2);
    expect(titleNeededLines('9:16', LONG.enLong)).toBeGreaterThanOrEqual(3);
    expect(titleNeededLines('16:9', 'Winter Cabin')).toBe(1);
    expect(titleSlotLines('9:16', LONG.enLong)).toBe(2);
  });

  it('every template × aspect × length with long ko/ja/en titles keeps text in the safe zone, apart, off the model and valid', () => {
    const bad: string[] = [];
    for (const title of Object.values(LONG)) for (const slug of SLUGS) for (const aspect of MEDIA_ASPECTS) for (const seconds of [10, 20, 30]) for (const m of [model, flat]) {
      const tag = `${slug} ${aspect} ${seconds}s ${title.slice(0, 8)} ${m === model ? 'steps' : 'no-steps'}`;
      const s = build(slug, aspect, { title, durationS: seconds, model: m, hasBuildSteps: m === model }).snapshot;
      const v = validateSnapshot(JSON.parse(JSON.stringify(s)));
      if (!v.ok || v.warnings.length) { bad.push(`${tag}: invalid`); continue; }
      const list = clips(s);
      for (const { c } of list) if (c.box && !inSafe(aspect, c.box)) bad.push(`${tag}: ${c.id} outside the safe zone`);
      // 같은 때 보이는 글자끼리 겹치지 않는다 (제목 두 줄이 둘째 줄 · 주소 줄을 덮지 않는다)
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i]!.c, b = list[j]!.c;
        const together = a.startFrame < b.startFrame + b.durationFrames && b.startFrame < a.startFrame + a.durationFrames;
        if (together && a.box && b.box && overlap(a.box, b.box)) bad.push(`${tag}: ${a.id} overlaps ${b.id}`);
      }
      for (const o of textModelOverlaps(s, B)) bad.push(`${tag}: ${o.clipId} over the model in ${o.sceneId}`);
    }
    expect(bad.slice(0, 20)).toEqual([]);
  }, 30_000); // 템플릿 × 비율 × 길이 × 모델 × 제목 — 템플릿이 늘어 5초를 넘는다 (템플릿 개편)

  it('the ending link sits above a two-line title', () => {
    for (const aspect of MEDIA_ASPECTS) {
      const s = build('cinematic-reveal', aspect, { title: LONG.ko }).snapshot;
      const link = s.tracks.find((t) => t.id === CTA_TRACK)!.clips[0]!;
      expect(link.box).toEqual(linkBox(aspect, 'title', SLOT_STYLE, titleSlotLines(aspect, LONG.ko)));
      const end = titles(s).at(-1)!;
      expect(link.box!.y + link.box!.h).toBeCloseTo(end.box!.y, 9);
    }
  });

  it('renaming the work re-fits the title boxes and the ending link; a moved or locked title stays as it is', () => {
    const s = build('hero-reveal', '9:16').snapshot;
    const long = (setWork(s, { title: LONG.ko }) as { snapshot: ProjectSnapshot }).snapshot;
    for (const c of titles(long)) expect(titleSlotLinesOf('9:16', c.box!)).toBe(2);
    expect(long.tracks.find((t) => t.id === CTA_TRACK)!.clips[0]!.box).toEqual(linkBox('9:16', 'title', SLOT_STYLE, 2));
    // 다시 짧게 → 한 줄, 처음과 같은 글자 상자
    const back = (setWork(long, { title: 'Winter Cabin' }) as { snapshot: ProjectSnapshot }).snapshot;
    expect(back.tracks).toEqual(s.tracks);
    // 사람이 옮긴 제목 · 잠근 제목은 그대로
    const moved = { ...s, tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.text?.binding === 'title' ? { ...c, box: { ...c.box!, y: c.box!.y - 0.1 } } : c)) })) };
    const m2 = (setWork(moved, { title: LONG.ko }) as { snapshot: ProjectSnapshot }).snapshot;
    expect(titles(m2).map((c) => c.box)).toEqual(titles(moved).map((c) => c.box));
    // 바뀌지 않으면 같은 글자 트랙
    expect((setWork(s, { creator: 'Someone' }) as { snapshot: ProjectSnapshot }).snapshot.tracks).toBe(s.tracks);
  });

  it('changing the aspect re-measures the title (one line in 16:9, two in 9:16)', () => {
    const title = LONG.en;
    expect(titleNeededLines('16:9', title)).toBe(1); expect(titleNeededLines('9:16', title)).toBe(2);
    const lines = (s: ProjectSnapshot) => titles(s).map((c) => Math.round(c.box!.h / lineHeightFrac(s.aspect, 72)));
    const noOverlap = (s: ProjectSnapshot) => {
      const list = clips(s).map((x) => x.c);
      for (const a of list) for (const b of list) if (a !== b && a.startFrame < b.startFrame + b.durationFrames && b.startFrame < a.startFrame + a.durationFrames) expect(overlap(a.box!, b.box!), `${a.id} ${b.id}`).toBe(false);
      for (const c of list) expect(inSafe(s.aspect, c.box!)).toBe(true);
    };
    const wide = build('cinematic-reveal', '16:9', { title }).snapshot;
    const tall = (setAspect(wide, '9:16') as { snapshot: ProjectSnapshot }).snapshot;
    expect(lines(wide)).toEqual([1, 1]); expect(lines(tall)).toEqual([2, 2]); noOverlap(tall);
    const back = (setAspect(tall, '16:9') as { snapshot: ProjectSnapshot }).snapshot;
    noOverlap(back);
    const tallBuilt = build('cinematic-reveal', '9:16', { title }).snapshot;
    const wideAgain = (setAspect(tallBuilt, '16:9') as { snapshot: ProjectSnapshot }).snapshot;
    expect(lines(wideAgain)).toEqual([1, 1]); noOverlap(wideAgain);
    expect(validateSnapshot(wideAgain).ok).toBe(true);
    // 모든 템플릿 · 비율 쌍
    for (const slug of SLUGS) for (const from of MEDIA_ASPECTS) for (const to of MEDIA_ASPECTS) {
      const x = (setAspect(build(slug, from, { title: LONG.ko }).snapshot, to) as { snapshot: ProjectSnapshot }).snapshot;
      noOverlap(x); expect(validateSnapshot(x).ok).toBe(true);
    }
  });

  it('styles keep the two-line title (re-measured at the style size) and put the link above it; None restores the template boxes', () => {
    for (const aspect of MEDIA_ASPECTS) {
      const s = build('cinematic-reveal', aspect, { title: LONG.ja }).snapshot;
      const st = applyStyle(s, 'playful-build'); if (!st.ok) throw new Error(st.reason);
      const size = st.snapshot.tracks.find((t) => t.id === 'track-text-title')!.clips[0]!.textStyle!.size;
      for (const c of titles(st.snapshot)) {
        const want = titleSlotLines(aspect, LONG.ja, { size, weight: 700 });
        expect(Math.round(c.box!.h / lineHeightFrac(aspect, size))).toBe(want);
        expect(inSafe(aspect, c.box!)).toBe(true);
      }
      const none = applyStyle(st.snapshot, null); if (!none.ok) throw new Error(none.reason);
      expect(none.snapshot.tracks.filter((t) => t.type === 'text').map((t) => t.clips.map((c) => c.box))).toEqual(s.tracks.filter((t) => t.type === 'text').map((t) => t.clips.map((c) => c.box)));
    }
  });

  it('switching templates treats an old one-line long title as template text (no second title), and re-fits it', () => {
    const s = build('cinematic-reveal', '9:16', { title: LONG.ko }).snapshot;
    // 결정 7 이전에 만든 프로젝트: 같은 긴 제목이 한 줄 상자에
    const old: ProjectSnapshot = { ...s, tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => {
      if (c.text?.binding === 'title') { const h = lineHeightFrac('9:16', 72); return { ...c, box: { ...c.box!, y: c.box!.y + c.box!.h - h, h } }; }
      return t.id === CTA_TRACK ? { ...c, box: linkBox('9:16', 'title') } : c;
    }) })) };
    const r = previewTemplateSwitchStyled(old, 'hero-reveal', { hasBuildSteps: true, model });
    const fresh = build('hero-reveal', '9:16', { title: LONG.ko }).snapshot;
    expect(titles(r.snapshot).map((c) => [c.startFrame, c.box])).toEqual(titles(fresh).map((c) => [c.startFrame, c.box]));
    expect(r.snapshot.tracks.find((t) => t.id === CTA_TRACK)!.clips).toHaveLength(1);
    expect(r.kept).not.toContain('text');
  });

  it('the quality check says “Your title is long and will be cut” only when three or more lines are needed', () => {
    const item = (s: ProjectSnapshot, aspect = s.aspect) => runQualityCheck({ snapshot: s, aspect, bounds: B }).items.filter((x) => x.rule === 'title_long');
    for (const aspect of MEDIA_ASPECTS) {
      expect(item(build('cinematic-reveal', aspect, { title: LONG.ko }).snapshot)).toEqual([]);
      const need = titleNeededLines(aspect, LONG.enLong);
      const got = item(build('cinematic-reveal', aspect, { title: LONG.enLong }).snapshot);
      if (need >= 3) {
        expect(got.length, aspect).toBeGreaterThan(0);
        expect(got[0]).toMatchObject({ severity: 'advice', title: 'Your title is long and will be cut', params: { need, have: 2 } });
        expect(got[0]!.fix).toBeUndefined(); // 글자를 줄이지 않는다
      } else expect(got, aspect).toEqual([]);
    }
    // 브라우저가 넘긴 measure를 쓴다 (넓은 글꼴이면 세 줄)
    const s = build('cinematic-reveal', '9:16', { title: LONG.en }).snapshot;
    expect(item(s)).toEqual([]);
    expect(runQualityCheck({ snapshot: s, aspect: '9:16', bounds: B, measure: (t, px) => t.length * px }).items.some((x) => x.rule === 'title_long')).toBe(true);
    expect(runQualityCheck({ snapshot: s, aspect: '9:16', bounds: B }).checked).toContain('title_long');
  });
});

describe('Cinematic Reveal shows “N% built” during a real build (decision 8)', () => {
  const progress = (s: ProjectSnapshot) => clips(s).filter((x) => x.c.text?.binding === 'build-progress').map((x) => x.c);
  it('bound for the length of the assembly scene with real steps, absent without steps, with the build switched off, or for photos', () => {
    for (const slug of ['cinematic-reveal'] as const) for (const aspect of MEDIA_ASPECTS) {
      const s = build(slug, aspect).snapshot;
      const asm = sortedScenes(s.scenes)[1]!;
      const p = progress(s);
      expect(p, `${slug} ${aspect}`).toHaveLength(1);
      expect(p[0]).toMatchObject({ startFrame: asm.startFrame, durationFrames: asm.durationFrames });
      expect(asm.animationTracks[0]).toMatchObject({ kind: 'assemble', order: 'build-step' });
      // 프레임마다 "N% built" (조립 진행률)
      const fs = evaluate(s, asm.startFrame + Math.floor(asm.durationFrames / 2), { models: { model } })!;
      expect(fs.overlays.find((o) => o.clipId === p[0]!.id)?.text).toMatch(/^\d+% built$/);
      expect(progress(build(slug, aspect, { hasBuildSteps: false, model: flat }).snapshot)).toEqual([]);
      expect(progress(build(slug, aspect, { hasBuildSteps: true, buildFirst: false }).snapshot)).toEqual([]);
      expect(progress(buildProjectFromTemplate(slug, { aspect, hasModel: false, photos: ['p1', 'p2'], title: 'X' }).snapshot)).toEqual([]);
    }
  });

  it('keeps the scene lengths it had before at every length (the progress text is not a reason to lengthen the scene)', () => {
    const t = findTemplate('cinematic-reveal')!;
    for (let seconds = 3; seconds <= 60; seconds++) for (const title of ['Winter Cabin', null]) {
      const s = build('cinematic-reveal', '9:16', { durationS: seconds, title }).snapshot;
      // 진행률 글자가 없던 때의 계산: 제목 장면 · 조립(글자 없음) · 엔딩
      const before = sceneFrames(t, seconds, FPS, [!!title, false, true]);
      expect(sortedScenes(s.scenes).map((x) => x.durationFrames), `${seconds}s`).toEqual(before);
    }
  });

  it('old Cinematic Reveal projects (no progress text) stay as they are, and applying the Showcase again adds its progress text', () => {
    const now = build('cinematic-reveal', '9:16').snapshot;
    const old: ProjectSnapshot = { ...now, tracks: now.tracks.filter((t) => !t.clips.some((c) => c.text?.binding === 'build-progress')) };
    expect(validateSnapshot(old).ok).toBe(true);
    const r = applyTemplate(old, 'cinematic-reveal', 'keep-content', { hasBuildSteps: true, model });
    expect(progress(r.snapshot)).toHaveLength(1);
    expect(r.kept).not.toContain('text');
    // 이 장면은 정보 장면 — 점검의 "글자 없는 긴 장면"이 사라진다
    expect(runQualityCheck({ snapshot: now, aspect: '9:16', bounds: B }).items.filter((x) => x.rule === 'rhythm')).toEqual([]);
  });
});

describe('template switch summary (decisions 1 and 9)', () => {
  it('lists what was kept and what changed in plain words', () => {
    let s = build('cinematic-reveal', '9:16', { photos: ['photo-1'] }).snapshot;
    s = (setMusic(s, 'song') as { snapshot: ProjectSnapshot }).snapshot;
    const r = previewTemplateSwitch(s, 'hero-reveal', { hasBuildSteps: true, model });
    const d = describeTemplateSwitch(r);
    expect(d).toEqual({ kept: ['your text', 'music', 'photos'], changed: ['scenes', 'camera', 'background', 'text layout'] });
    expect(switchSummaryText(d)).toBe('Kept: your text, music and photos. Changed: scenes, camera, background and text layout.');
    // 사람이 고른 배경은 남는다
    const mine = (setBackground(s, 'sunny') as { snapshot: ProjectSnapshot }).snapshot;
    const m = describeTemplateSwitch(previewTemplateSwitch(mine, 'hero-reveal', { hasBuildSteps: true, model }));
    expect(m.kept).toContain('background'); expect(m.changed).not.toContain('background');
    // 모델만 있는 프로젝트는 사진을 말하지 않는다
    const bare = build('cinematic-reveal', '9:16').snapshot;
    const b = previewTemplateSwitch(bare, 'instructions-promo-light', { hasBuildSteps: true, model });
    expect(describeTemplateSwitch(b).kept).toEqual(['your text']);
    expect(describeTemplateSwitch({ kept: b.kept, reset: b.reset }).kept).toEqual(['your text', 'photos']); // 스냅샷 없이 넘기면 자산 목록만 본다
    const both = { ...bare, assets: [...bare.assets, { id: 'p', kind: 'image' as const }, { id: 'v', kind: 'video' as const }] };
    expect(describeTemplateSwitch({ ...b, snapshot: both }).kept).toEqual(['your text', 'photos and videos']);
  });

  it('builds the sentence with the translator (each word and the joins come from the catalog)', () => {
    const ko = CATALOGS.ko as Record<string, string>;
    const t = (k: string, p: Record<string, string | number> = {}) => (ko[k] ?? k).replace(/\{(\w+)\}/g, (_, n: string) => String(p[n]));
    expect(listText(['a'])).toBe('a'); expect(listText([])).toBe(''); expect(listText(['a', 'b', 'c'])).toBe('a, b and c');
    const text = switchSummaryText({ kept: ['your text', 'music'], changed: ['scenes', 'camera', 'background'] }, t, 'ko');
    expect(text).not.toMatch(/[A-Za-z]/);
    expect(text).not.toContain('(으)');
    const ja = CATALOGS.ja as Record<string, string>;
    const tj = (k: string, p: Record<string, string | number> = {}) => (ja[k] ?? k).replace(/\{(\w+)\}/g, (_, n: string) => String(p[n]));
    expect(switchSummaryText(describeTemplateSwitch({ kept: ['text', 'music', 'overlays', 'background'], reset: ['scenes', 'camera', 'text'] }), tj, 'ja')).not.toMatch(/[A-Za-z]/);
  });
});

describe('built while converting (decision 9)', () => {
  it('marks a converting build, asks once the model is ready, and re-applying or dismissing clears it', () => {
    const conv = markBuiltWhileConverting(build('cinematic-reveal', '9:16', { hasBuildSteps: false, model: null }).snapshot);
    expect(validateSnapshot(conv).ok).toBe(true);
    expect(validateSnapshot({ ...conv, direction: { frontYawDeg: null, builtWhileConverting: 'yes' } } as never).ok).toBe(false);
    expect(needsReapplyAfterConversion(conv, 'converting')).toBe(false);
    expect(needsReapplyAfterConversion(conv, 'ready')).toBe(true);
    expect(needsReapplyAfterConversion(conv, 'failed')).toBe(false);
    expect(needsReapplyAfterConversion(build('cinematic-reveal', '9:16').snapshot, 'ready')).toBe(false);
    // 다시 적용: 같은 템플릿을 지금 모델로 — 실제 단계로 조립하고 표시가 없다
    const again = previewTemplateSwitchStyled(conv, 'cinematic-reveal', { hasBuildSteps: true, model });
    expect(again.snapshot.direction?.builtWhileConverting).toBeUndefined();
    expect(sortedScenes(again.snapshot.scenes)[1]!.animationTracks[0]).toMatchObject({ kind: 'assemble', order: 'build-step' });
    expect(needsReapplyAfterConversion(again.snapshot, 'ready')).toBe(false);
    expect(applyTemplate(conv, 'cinematic-reveal', 'keep-content', { hasBuildSteps: true, model }).snapshot.direction?.builtWhileConverting).toBeUndefined();
    // 닫기: 표시만 지운다 (되돌리기 한 단계 — history)
    const h = commit(createHistory(conv), (dismissReapply(conv) as { snapshot: ProjectSnapshot }).snapshot);
    expect(h.present.direction).toBeUndefined();
    expect(undo(h).present).toBe(conv);
    // 빈 프로젝트에는 적지 않는다
    const blank = { ...conv, templateSlug: null };
    expect(markBuiltWhileConverting(blank)).toBe(blank);
  });
});

describe('build steps known at upload (gallery lock)', () => {
  it('counts real STEP lines, not comments or file names, and only steps that place parts', () => {
    expect(isStepLine('0 STEP')).toBe(true); expect(isStepLine('0 ROTSTEP 0 90 0 ABS')).toBe(true); expect(isStepLine('  0   step  ')).toBe(true);
    expect(isStepLine('0 // next step')).toBe(false); expect(isStepLine('0 FILE house-step2.ldr')).toBe(false); expect(isStepLine('0 Step-by-step build')).toBe(false);
    const part = '1 4 0 0 0 1 0 0 0 1 0 0 0 1 3001.dat';
    expect(countSourceSteps(`0 Car\n${part}\n${part}\n`)).toBe(1);
    expect(countSourceSteps(`0 Car\n0 // Each line reading "0 STEP" begins another step\n0 // build step by step\n${part}\n0 STEP\n`)).toBe(1);
    expect(countSourceSteps(`0 Car\n${part}\n0 STEP\n${part}\n0 STEP\n0 STEP\n`)).toBe(2);
    expect(countSourceSteps(`0 Car\n${part}\n0 ROTSTEP 0 45 0 REL\n${part}\n`)).toBe(2);
    // MPD: 주 모델의 단계 + 서브모델의 (단계 - 1). 첫 FILE 앞 머리 줄은 주 모델이 아니다
    const mpd = `0 header\n0 FILE main.ldr\n1 16 0 0 0 1 0 0 0 1 0 0 0 1 sub.ldr\n0 NOFILE\n0 FILE sub.ldr\n${part}\n0 STEP\n${part}\n0 STEP\n${part}\n0 NOFILE\n`;
    expect(countSourceSteps(mpd)).toBe(3);
    expect(countSourceSteps('')).toBe(0);
  });

  it('reads LDraw files only: the Gingerbread House sample has steps, a one-step model and .io archives do not say', () => {
    const ginger = readFileSync(new URL('../../worker/seed/samples/gingerbread-house-10267.mpd', import.meta.url));
    expect(sourceHasSteps(ginger, 'gingerbread-house-10267.mpd')).toBe(true);
    expect(sourceStepCount(Buffer.from('0 x\n1 4 0 0 0 1 0 0 0 1 0 0 0 1 3001.dat\n'), 'x.dat')).toBe(1);
    expect(sourceStepCount(Buffer.from('PK'), 'x.io')).toBeNull();
    expect(countSourceSteps(ginger.toString('utf8'))).toBeGreaterThan(100);
    expect(sourceHasSteps(Buffer.from('0 FILE car.ldr\n0 Car\n1 4 0 0 0 1 0 0 0 1 0 0 0 1 3001.dat\n'), 'car.ldr')).toBe(false);
    expect(sourceHasSteps(Buffer.from('PK\u0003\u0004 zip'), 'model.io')).toBeNull();
    expect(sourceHasSteps(Buffer.from('PK\u0003\u0004 zip'), 'model.ldr')).toBeNull();
    expect(sourceHasSteps(Buffer.from('0 STEP'), 'model.lxf')).toBeNull();
  });

  it('templateAvailability locks only Assembly Preview, with a reason, as soon as the steps are known', () => {
    for (const slug of SLUGS.filter((x) => x !== 'assembly-preview' && x !== 'build-story')) expect(templateAvailability(slug, { hasSteps: false, modelState: null, hasModel: false })).toEqual({ ok: true }); // Build Story (S14)도 실제 단계가 필요해 잠긴다 (test/media-tpl-story)
    const A = (hasSteps: boolean | null, modelState: 'converting' | 'ready' | 'failed' | null, hasModel = true) => templateAvailability('assembly-preview', { hasSteps, modelState, hasModel });
    expect(A(true, 'ready')).toEqual({ ok: true });
    expect(A(true, 'converting')).toEqual({ ok: true }); // 원본에서 단계를 셌다 — 변환을 기다리지 않는다
    expect(A(false, 'converting')).toEqual({ ok: false, reason: 'Needs build steps in the file' });
    expect(templateAvailability('assembly-preview', { hasSteps: false, modelState: 'converting', hasModel: true, stepCount: 1 })).toEqual({ ok: false, reason: 'Needs build steps in the file', note: { key: 'This file has {n} step.', params: { n: 1 } } });
    expect(templateAvailability('assembly-preview', { hasSteps: false, modelState: 'ready', hasModel: true, stepCount: 0 })).toMatchObject({ note: { key: 'This file has {n} steps.', params: { n: 0 } } });
    for (const k of TEMPLATE_LOCK_NOTES) for (const lang of ['ko', 'ja'] as const) expect((CATALOGS[lang] as Record<string, string>)[k], `${lang} ${k}`).toBeTruthy();
    expect(A(null, 'converting')).toEqual({ ok: false, reason: 'The model is still converting' });
    expect(A(false, 'ready')).toEqual({ ok: false, reason: 'Needs build steps in the file' });
    expect(A(null, 'ready')).toEqual({ ok: false, reason: 'Needs build steps in the file' });
    expect(A(true, 'failed')).toEqual({ ok: false, reason: 'Needs a 3D model' });
    expect(A(null, null, false)).toEqual({ ok: false, reason: 'Needs a 3D model' });
    expect(buildStepsOf({ steps: null, stepsEarly: true })).toBe(true);
    expect(buildStepsOf({ steps: false, stepsEarly: true })).toBe(false);
    expect(buildStepsOf({ steps: null })).toBeNull(); expect(buildStepsOf(null)).toBeNull();
    for (const k of TEMPLATE_LOCK_REASONS) for (const lang of ['ko', 'ja'] as const) expect((CATALOGS[lang] as Record<string, string>)[k], `${lang} ${k}`).toBeTruthy();
  });
});

describe('background scope (ED05 / ED08)', () => {
  it('all scenes vs one scene, the scope the panel prints, template text colours follow, one undo step each', () => {
    const s = build('cinematic-reveal', '9:16').snapshot; // studio_dark, 흰 글자
    const ids = sortedScenes(s.scenes).map((x) => x.id);
    expect(backgroundScope(s)).toEqual({ project: 'studio_dark', base: 'studio_dark', overrides: [] });
    const one = setSceneBackground(s, ids[1]!, 'sunny'); if (!one.ok) throw new Error(one.reason);
    expect(backgroundScope(one.snapshot)).toEqual({ project: null, base: 'studio_dark', overrides: [ids[1]] });
    // 그 장면에서 시작하는 템플릿 글자는 밝은 배경의 검정, 다른 장면 글자는 그대로
    for (const { c } of clips(one.snapshot)) {
      const inScene = c.startFrame >= sortedScenes(s.scenes)[1]!.startFrame && c.startFrame < sortedScenes(s.scenes)[2]!.startFrame;
      expect(c.textStyle!.color, c.id).toBe(inScene ? '#161616' : '#ffffff');
    }
    expect(setSceneBackground(s, 'nope', 'sunny')).toEqual({ ok: false, reason: 'not-found' });
    expect((setSceneBackground(s, ids[1]!, 'studio_dark') as { snapshot: ProjectSnapshot }).snapshot).toBe(s);
    const all = setProjectBackground(one.snapshot, 'warm_paper'); if (!all.ok) throw new Error(all.reason);
    expect(backgroundScope(all.snapshot)).toEqual({ project: 'warm_paper', base: 'warm_paper', overrides: [] });
    expect(clips(all.snapshot).every(({ c }) => c.textStyle!.color === '#161616')).toBe(true);
    // Quick의 배경도 같은 op
    expect((setBackground(one.snapshot, 'warm_paper') as { snapshot: ProjectSnapshot }).snapshot).toEqual(all.snapshot);
    const h = commit(commit(createHistory(s), one.snapshot), all.snapshot);
    expect(undo(h).present).toBe(one.snapshot); expect(undo(undo(h)).present).toBe(s);
    // 가장 많은 쪽이 기준
    const two = (setSceneBackground((setSceneBackground(s, ids[0]!, 'sunny') as { snapshot: ProjectSnapshot }).snapshot, ids[1]!, 'sunny') as { snapshot: ProjectSnapshot }).snapshot;
    expect(backgroundScope(two)).toMatchObject({ project: null, base: 'sunny', overrides: [ids.at(-1)] });
  });

  it('styles keep a scene background the person chose; template switches keep it too (kept: background)', () => {
    const s = build('cinematic-reveal', '9:16').snapshot;
    const id = sortedScenes(s.scenes)[1]!.id;
    const mine = (setSceneBackground(s, id, 'sunny') as { snapshot: ProjectSnapshot }).snapshot;
    const st = applyStyle(mine, 'premium-product'); if (!st.ok) throw new Error(st.reason);
    expect(st.snapshot.scenes.find((x) => x.id === id)!.environment.background).toBe('sunny');
    expect(backgroundScope(st.snapshot).overrides).toEqual([id]);
    const r = previewTemplateSwitch(mine, 'instructions-promo-light', { hasBuildSteps: true, model });
    expect(r.kept).toContain('background');
    expect(sortedScenes(r.snapshot.scenes)[1]!.environment.background).toBe('sunny');
    // 프로젝트 전체로 고른 배경 = 사람 것: 새 템플릿도 그 배경
    const allMine = (setProjectBackground(s, 'sky') as { snapshot: ProjectSnapshot }).snapshot;
    expect(backgroundScope(previewTemplateSwitch(allMine, 'hero-reveal', { hasBuildSteps: true, model }).snapshot).project).toBe('sky');
  });
});

describe('Project panel values (ED05)', () => {
  it('aspect, length, background scope, style and music', () => {
    const s = build('cinematic-reveal', '4:5').snapshot;
    expect(projectDefaults(s)).toEqual({ aspect: '4:5', seconds: 20, durationFrames: 600, fps: 30, background: { project: 'studio_dark', base: 'studio_dark', overrides: [] }, style: null, music: null, templateSlug: 'cinematic-reveal' });
    const withMusic = (setMusic(s, 'song') as { snapshot: ProjectSnapshot }).snapshot;
    const styled = applyStyle((setLength(withMusic, 30) as { snapshot: ProjectSnapshot }).snapshot, 'playful-build');
    if (!styled.ok) throw new Error(styled.reason);
    const d = projectDefaults(styled.snapshot);
    expect(d).toMatchObject({ seconds: 30, style: 'playful-build', music: { assetId: 'song', gain: 0.8, muted: false } });
    expect(d.background.project).toBe('sunny');
  });
});

describe('title frame and thumbnail frames', () => {
  it('opens on the first frame where the title is fully faded in, inside its scene; 0 without a title', () => {
    for (const slug of SLUGS) for (const aspect of MEDIA_ASPECTS) {
      const s = build(slug, aspect).snapshot;
      const f = titleFrameOf(s);
      const t = titles(s).sort((a, b) => a.startFrame - b.startFrame)[0]!;
      expect(f, slug).toBe(t.startFrame + t.fadeInFrames);
      const fs = evaluate(s, f, { models: { model } })!;
      expect(fs.overlays.find((o) => o.clipId === t.id)!.opacity, slug).toBe(1);
      expect(evaluate(s, f - 1, { models: { model } })!.overlays.find((o) => o.clipId === t.id)?.opacity ?? 0).toBeLessThan(1);
    }
    const none = build('cinematic-reveal', '9:16', { title: null }).snapshot;
    expect(titleFrameOf(none)).toBe(0);
    const s = build('cinematic-reveal', '9:16').snapshot;
    expect(titleFrameOf({ ...s, tracks: s.tracks.map((t) => (t.id === 'track-text-title' ? { ...t, hidden: true } : t)) })).toBe(0);
    // 페이드가 장면보다 길면 장면 끝에서
    const first = sortedScenes(s.scenes)[0]!;
    const long = { ...s, tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === 'text-title-1' ? { ...c, fadeInFrames: 10_000, durationFrames: 10_000 } : c)) })) };
    expect(titleFrameOf(long)).toBe(first.startFrame + first.durationFrames - 1);
    expect(sceneThumbFrame(s, first.id)).toBe(first.startFrame + Math.floor((first.durationFrames - 1) / 2));
    expect(sceneThumbFrame(s, 'nope')).toBeNull();
  });
});

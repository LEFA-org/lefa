// Media Lab 템플릿 통합 A (순수, DB 없음): 별칭표 · 시네마틱 쇼케이스 "Build the model first" · 옛 프로젝트의 템플릿 바꾸기(제목이 둘이 되지 않는다) · 토스트 문구
import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { DEFAULT_TEMPLATE, cleanCreate, currentTemplate, isTemplateSlug, startMode, templateOf } from '../src/lib/media-project-config';
import { projectTemplateSlug } from '../src/lib/media-project-save';
import { previewTemplateSwitch } from '../src/lib/media-quick';
import {
  MEDIA_TEMPLATES, TEMPLATE_ALIASES, applyTemplate, assemblySceneOf, buildFirstOf, buildProjectFromTemplate, findTemplate, resolveTemplateSlug, retiredTemplateOf,
  sortedScenes, sourceTemplate, validateSnapshot, type MediaTemplateSlug, type PastTemplateSlug, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { previewTemplateSwitchStyled } from '../src/lib/media-scene/style';
import { assemblyRegion, canSetBuildFirst, setBuildFirst } from '../src/lib/media-scene/visual-build';
import { HINTS } from '../src/lib/hints';

const OLD = ['satisfying-build', 'technical-showcase-light'] as const;
const build = (slug: MediaTemplateSlug | PastTemplateSlug, o: Partial<Parameters<typeof buildProjectFromTemplate>[1]> = {}) =>
  buildProjectFromTemplate(slug, { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', creator: 'Orion', partCount: 1461, ...o }).snapshot;
const textsOf = (s: ProjectSnapshot, binding: string) => s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips).filter((c) => c.text?.binding === binding);

describe('template aliases (template merge A)', () => {
  it('every retired slug resolves to Cinematic Showcase; current slugs stay; unknown ones are null and never read object keys', () => {
    // 템플릿 통합 B가 더한 Detail Shorts · Gallery Walk(→ 모델 투어)는 media-tour2.test에서 본다
    expect(TEMPLATE_ALIASES).toEqual({ 'satisfying-build': 'cinematic-reveal', 'technical-showcase-light': 'cinematic-reveal', 'detail-shorts': 'hero-reveal', 'gallery-walk': 'hero-reveal' });
    for (const old of OLD) {
      expect(resolveTemplateSlug(old), old).toBe('cinematic-reveal');
      expect(findTemplate(old)?.name, old).toBe('Cinematic Showcase');
      expect(retiredTemplateOf(old), old).toMatchObject({ slug: old, to: 'cinematic-reveal' });
      expect(MEDIA_TEMPLATES.some((t) => (t.slug as string) === old), old).toBe(false); // 목록 · 공개 화면에는 없다
      expect(sourceTemplate(old)?.slug, old).toBe(old); // 옛 템플릿 그대로 다시 만들 수 있다 (글자를 알아볼 때)
    }
    expect(retiredTemplateOf('satisfying-build')).toMatchObject({ name: 'Satisfying Build', removed: false });
    expect(retiredTemplateOf('technical-showcase-light')).toMatchObject({ name: 'Technical Showcase Light', removed: true });
    for (const t of MEDIA_TEMPLATES) { expect(resolveTemplateSlug(t.slug)).toBe(t.slug); expect(retiredTemplateOf(t.slug)).toBeNull(); }
    for (const odd of [null, undefined, '', 'nope', 'constructor', '__proto__', 'toString', 'hasOwnProperty', 'cinematic-reveal-v1', 'satisfying_build']) {
      expect(resolveTemplateSlug(odd), String(odd)).toBeNull();
      expect(retiredTemplateOf(odd), String(odd)).toBeNull();
      if (odd !== 'cinematic-reveal-v1') expect(assemblySceneOf(odd), String(odd)).toBeUndefined(); // v1은 안에서만 쓰는 옛 모습
    }
    expect(findTemplate('constructor')).toBeNull();
  });

  it('the project column (underscore form) follows the same table: opening, saving, creating and the default', () => {
    for (const old of ['satisfying_build', 'technical_showcase_light', 'satisfying-build', 'technical-showcase-light']) {
      expect(currentTemplate(old), old).toBe('cinematic_reveal');
      expect(templateOf(old), old).toMatchObject({ purpose: 'showcase', slug: 'cinematic_reveal', name: 'Cinematic Showcase' });
      expect(startMode(old), old).toBe('quick'); // 빈 프로젝트(Advanced)로 열리지 않는다
      expect(isTemplateSlug(old), old).toBe(false); // 만들 수 있는 slug는 지금 것만 — 옛 slug는 currentTemplate를 거친다
    }
    expect(projectTemplateSlug('satisfying-build')).toBe('cinematic_reveal');
    expect(projectTemplateSlug('technical-showcase-light')).toBe('cinematic_reveal');
    expect(currentTemplate('hero_reveal')).toBe('hero_reveal');
    expect(DEFAULT_TEMPLATE).toBe('cinematic_reveal');
    const base = { source: 'work', workId: '00000000-0000-4000-8000-000000000001', aspect: '9:16', duration: 20, title: 'Reel' };
    expect(cleanCreate({ ...base, template: 'satisfying-build' })).toMatchObject({ ok: true, input: { template: 'cinematic_reveal' } });
    expect(cleanCreate({ ...base, template: 'constructor' })).toHaveProperty('error');
  });

  it('a new hint key for the one-time note', () => {
    expect(HINTS).toContain('media_template_moved');
  });
});

describe('Cinematic Showcase: “Build the model first” (S2)', () => {
  it('opens, builds and reveals in 3 / 10 / 7 seconds, and ends on the title, your name and the part count', () => {
    const t = findTemplate('cinematic-reveal')!;
    expect(t.scenes.map((s) => [s.name, s.seconds])).toEqual([['Opening', 3], ['Build', 10], ['Reveal', 7]]);
    const s = build('cinematic-reveal', { hasBuildSteps: true });
    expect(sortedScenes(s.scenes).map((x) => x.durationFrames)).toEqual([90, 300, 210]);
    const last = sortedScenes(s.scenes).at(-1)!;
    const inLast = (b: string) => textsOf(s, b).some((c) => c.startFrame >= last.startFrame);
    expect(['title', 'creator', 'part-count'].map(inLast)).toEqual([true, true, true]);
  });

  it('four ways: on × steps, on × no steps, off × steps, off × no steps — on by default only with real steps', () => {
    const order = (s: ProjectSnapshot) => assemblyRegion(s)!.scenes.map((sc) => sc.animationTracks[0]?.order ?? 'none');
    const onSteps = build('cinematic-reveal', { hasBuildSteps: true });
    expect(order(onSteps)).toEqual(['build-step']);
    expect(textsOf(onSteps, 'build-progress')).toHaveLength(1);
    const onNone = build('cinematic-reveal', { buildFirst: true });
    expect(order(onNone)).toEqual(['bottom-up']); // 켜야만 보여주기용 조립 — 순서를 말하지 않는다
    expect(textsOf(onNone, 'build-progress')).toHaveLength(0);
    for (const hasBuildSteps of [true, false]) {
      const off = build('cinematic-reveal', { hasBuildSteps, buildFirst: false });
      expect(order(off).every((x) => x === 'none'), `${hasBuildSteps}`).toBe(true);
      expect(order(off).length).toBe(3); // 10초를 4초 이하 컷 셋으로
      expect(textsOf(off, 'build-progress')).toHaveLength(0);
      expect(off.direction).toEqual(hasBuildSteps ? { frontYawDeg: null, buildFirst: false } : undefined); // 기본과 다를 때만 적는다
      expect(buildFirstOf(off)).toBe(false);
      expect(validateSnapshot(off).ok).toBe(true);
    }
    for (const s of [onSteps, onNone]) { expect(buildFirstOf(s)).toBe(true); expect(canSetBuildFirst(s)).toBe(true); }
    expect(onSteps.direction).toBeUndefined(); expect(onNone.direction).toEqual({ frontYawDeg: null, buildFirst: true });
    // 기본: 단계가 없으면 끔 (내보낸 영상에는 "실제 순서가 아니에요" 표시가 없다)
    expect(buildFirstOf(build('cinematic-reveal'))).toBe(false);
    expect(build('cinematic-reveal', { buildFirst: false })).toEqual(build('cinematic-reveal'));
    // 옛 Technical Showcase 프로젝트는 조립 장면이 없어 스위치가 없다 (분해 장면을 조립으로 바꾸지 않는다)
    expect(canSetBuildFirst(build('technical-showcase-light'))).toBe(false);
    expect(canSetBuildFirst(build('instructions-promo-light'))).toBe(false);
  });

  it('the styled template switch carries the choice', () => {
    const off = build('cinematic-reveal', { hasBuildSteps: true, buildFirst: false });
    const away = previewTemplateSwitchStyled(off, 'hero-reveal', { hasBuildSteps: true, model: null }).snapshot;
    expect(away.direction?.buildFirst).toBe(false);
    const back = previewTemplateSwitchStyled(away, 'cinematic-reveal', { hasBuildSteps: true, model: null }).snapshot;
    expect(buildFirstOf(back)).toBe(false);
  });
});

describe('old projects under a merged template', () => {
  for (const old of [...OLD, 'cinematic-reveal-v1'] as const) {
    it(`${old}: opens as it was saved, and switching templates (also behind the alias, and back again) never adds a second title`, () => {
      const saved = { ...build(old, { hasBuildSteps: true }), templateSlug: old === 'cinematic-reveal-v1' ? 'cinematic-reveal' : old };
      expect(validateSnapshot(saved).ok).toBe(true);
      expect(findTemplate(saved.templateSlug!)?.slug).toBe('cinematic-reveal');
      const titles = (s: ProjectSnapshot) => textsOf(s, 'title').length;
      for (const to of ['cinematic-reveal', 'instructions-promo-light', 'hero-reveal'] as const) {
        const fresh = build(to, { hasBuildSteps: true });
        const r = applyTemplate(saved, to, 'keep-content', { hasBuildSteps: true });
        expect(validateSnapshot(r.snapshot).ok, to).toBe(true);
        expect(titles(r.snapshot), `${old} → ${to}`).toBe(titles(fresh));
        expect(r.kept, `${old} → ${to}`).not.toContain('text'); // 옛 템플릿 글자로 알아봤다 — 사람이 쓴 글로 남지 않는다
        // 다른 템플릿을 거쳐 돌아와도 하나
        const again = applyTemplate(r.snapshot, 'cinematic-reveal', 'keep-content', { hasBuildSteps: true }).snapshot;
        expect(titles(again), `${old} → ${to} → cinematic-reveal`).toBe(titles(build('cinematic-reveal', { hasBuildSteps: true })));
      }
      // 고른 카드(같은 쇼케이스)를 누르면 화면은 바꾸지 않지만, Quick의 같은 경로도 제목을 늘리지 않는다
      expect(titles(previewTemplateSwitch(saved, 'cinematic-reveal', { hasBuildSteps: true }).snapshot)).toBe(titles(build('cinematic-reveal', { hasBuildSteps: true })));
    });
  }

  it('an old Satisfying Build keeps its scenes, and its build switch works on its own scene', () => {
    const saved = build('satisfying-build', { buildFirst: true }); // 예전 "Show a visual build"를 켠 것
    expect(sortedScenes(saved.scenes).map((x) => x.name)).toEqual(['Start', 'Build', 'Spin']);
    expect(assemblyRegion(saved)?.id).toBe('scene-2');
    expect(buildFirstOf(saved)).toBe(true); // 보여주기용 조립(단계 없음, 옛 기본 + 켬)
    const off = setBuildFirst(saved, false); if (!off.ok) throw new Error(off.reason);
    expect(sortedScenes(off.snapshot.scenes)[0]).toEqual(sortedScenes(saved.scenes)[0]);
    expect(sortedScenes(off.snapshot.scenes).at(-1)!.name).toBe('Spin');
    expect(assemblyRegion(off.snapshot)!.scenes.every((sc) => sc.name === 'Exterior')).toBe(true);
    const on = setBuildFirst(off.snapshot, true); if (!on.ok) throw new Error(on.reason);
    expect(on.snapshot.scenes).toEqual(saved.scenes);
  });
});

describe('S0 toast: only the template name', () => {
  it('reads the existing key with the new name in Korean and Japanese', () => {
    const fill = (s: string, name: string) => s.replace('{name}', name);
    expect(fill(CATALOGS.ko['Template changed to {name}']!, CATALOGS.ko['Cinematic Showcase']!)).toBe('시네마틱 쇼케이스 템플릿으로 바꿨어요');
    expect(fill(CATALOGS.ja['Template changed to {name}']!, CATALOGS.ja['Cinematic Showcase']!)).toBe('テンプレートをシネマティックショーケースに変えました');
    for (const lang of ['ko', 'ja'] as const) for (const k of ['Satisfying Build', 'Technical Showcase Light', 'This project used {name}', 'Build the model first', 'Opening'])
      expect(CATALOGS[lang][k], `${lang} ${k}`).toBeTruthy();
    expect(CATALOGS.ko['This project used {name}']).not.toContain('(으)');
  });
});

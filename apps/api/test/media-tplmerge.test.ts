// Media Lab 템플릿 통합 A (순수, DB 없음): 별칭표 · 시네마틱 쇼케이스 "Build the model first" · 옛 프로젝트의 템플릿 바꾸기(제목이 둘이 되지 않는다) · 토스트 문구
import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { DEFAULT_TEMPLATE, DIRECTOR_TEMPLATES, ENGINE_TEMPLATES, PHOTO_TEMPLATES, TEMPLATES, cleanCreate, currentTemplate, isTemplateSlug, startMode, templateOf } from '../src/lib/media-project-config';
import { CURRENT_TEMPLATE_SLUGS } from '../src/lib/media-scene/template-aliases';
import { TEMPLATE_REGISTRY } from '../src/lib/media-scene/template-registry';
import { listedTemplates, outroDefaultOn, skippedChecksOf, isLoopTemplate, templateMetaOf, templateUsable } from '../src/lib/media-scene/templates';
import { MEDIA_TEMPLATES as PUBLIC_TEMPLATES, mediaTemplate, publicTemplates } from '../src/lib/media-templates-public';
import { projectTemplateSlug } from '../src/lib/media-project-save';
import { previewTemplateSwitch } from '../src/lib/media-quick';
import {
  MEDIA_TEMPLATES, TEMPLATE_ALIASES, applyTemplate, assemblySceneOf, buildFirstOf, buildProjectFromTemplate, findTemplate, resolveTemplateSlug, retiredTemplateOf,
  sortedScenes, sourceTemplate, validateSnapshot, type MediaTemplateSlug, type PastTemplateSlug, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { previewTemplateSwitchStyled } from '../src/lib/media-scene/style';
import { assemblyRegion, canSetBuildFirst, setBuildFirst } from '../src/lib/media-scene/visual-build';
import { HINTS } from '../src/lib/hints';
import { ASSEMBLY_ENGINES } from '../src/lib/media-scene/templates';

const OLD = ['satisfying-build', 'technical-showcase-light'] as const;
/** 설명서 홍보 둘(Instructions Promo · Instructions Teaser)과 Cinematic Assembly(2026-12-22에 코드까지 지움): 쇼케이스로 열린다 */
const OLD_INSTRUCTIONS = ['instructions-promo-light', 'instructions-promo'] as const;
const REMOVED_WHOLE = ['cinematic-assembly'] as const; // 정의까지 지운 것 — 옛 프로젝트는 열리되 옛 글자를 알아보지는 않는다
const build = (slug: MediaTemplateSlug | PastTemplateSlug, o: Partial<Parameters<typeof buildProjectFromTemplate>[1]> = {}) =>
  buildProjectFromTemplate(slug, { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'Gingerbread House', creator: 'Orion', partCount: 1461, ...o }).snapshot;
const textsOf = (s: ProjectSnapshot, binding: string) => s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips).filter((c) => c.text?.binding === binding);

describe('template aliases (template merge A)', () => {
  it('every retired slug resolves to Cinematic Showcase; current slugs stay; unknown ones are null and never read object keys', () => {
    // 템플릿 통합 B가 더한 Detail Shorts · Gallery Walk(→ 모델 투어)는 media-tour2.test에서 본다
    expect(TEMPLATE_ALIASES).toEqual({ 'satisfying-build': 'cinematic-reveal', 'technical-showcase-light': 'cinematic-reveal', 'detail-shorts': 'hero-reveal', 'gallery-walk': 'hero-reveal', 'instructions-promo-light': 'cinematic-reveal', 'instructions-promo': 'cinematic-reveal', 'cinematic-assembly': 'cinematic-reveal' });
    for (const old of OLD) {
      expect(resolveTemplateSlug(old), old).toBe('cinematic-reveal');
      expect(findTemplate(old)?.name, old).toBe('Cinematic Showcase');
      expect(retiredTemplateOf(old), old).toMatchObject({ slug: old, to: 'cinematic-reveal' });
      expect(MEDIA_TEMPLATES.some((t) => (t.slug as string) === old), old).toBe(false); // 목록 · 공개 화면에는 없다
      expect(sourceTemplate(old)?.slug, old).toBe(old); // 옛 템플릿 그대로 다시 만들 수 있다 (글자를 알아볼 때)
    }
    // 설명서 홍보 둘은 쇼케이스로 옮겨 열린다 — 목록에는 없고, 옛 프로젝트의 장면은 그대로 다시 만든다
    for (const old of OLD_INSTRUCTIONS) {
      expect(resolveTemplateSlug(old), old).toBe('cinematic-reveal');
      expect(findTemplate(old)?.name, old).toBe('Cinematic Showcase');
      expect(retiredTemplateOf(old), old).toMatchObject({ slug: old, to: 'cinematic-reveal', removed: false });
      expect(MEDIA_TEMPLATES.some((t) => (t.slug as string) === old), old).toBe(false);
      expect(sourceTemplate(old)?.slug, old).toBe(old);
      expect(build(old).templateSlug, old).toBe(old);
    }
    expect(retiredTemplateOf('instructions-promo-light')).toMatchObject({ name: 'Instructions Promo' });
    expect(retiredTemplateOf('instructions-promo')).toMatchObject({ name: 'Instructions Teaser' });
    // Cinematic Assembly: 정의 · 장면 엔진까지 지웠다 — 저장된 slug는 쇼케이스로 열리고 (저장된 장면은 그대로) 안내용 이름만 남는다
    for (const old of REMOVED_WHOLE) {
      expect(resolveTemplateSlug(old), old).toBe('cinematic-reveal');
      expect(findTemplate(old)?.name, old).toBe('Cinematic Showcase');
      expect(retiredTemplateOf(old), old).toEqual({ slug: old, name: 'Cinematic Assembly', to: 'cinematic-reveal', removed: false });
      expect(MEDIA_TEMPLATES.some((t) => (t.slug as string) === old), old).toBe(false);
      expect(sourceTemplate(old), old).toBeNull(); // 다시 만들 정의가 없다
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
    expect(DEFAULT_TEMPLATE).toBe('cinematic_reveal'); // 사진만인 프로젝트의 기본
    for (const old of ['instructions_promo_light', 'instructions_promo', 'cinematic_assembly']) { expect(currentTemplate(old), old).toBe('cinematic_reveal'); expect(startMode(old), old).toBe('quick'); expect(isTemplateSlug(old), old).toBe(false); }
    const base = { source: 'work', workId: '00000000-0000-4000-8000-000000000001', aspect: '9:16', duration: 20, title: 'Reel' };
    expect(cleanCreate({ ...base, template: 'satisfying-build' })).toMatchObject({ ok: true, input: { template: 'cinematic_reveal' } });
    expect(cleanCreate({ ...base, template: 'constructor' })).toHaveProperty('error');
  });

  it('a new hint key for the one-time note', () => {
    expect(HINTS).toContain('media_template_moved');
  });
});

describe('Cinematic Showcase: “Build the model first” (S2)', () => {
  it('opens, builds and reveals in 2 / 7 / 5 seconds, and ends on the title, your name and the part count', () => {
    const t = findTemplate('cinematic-reveal')!;
    expect(t.scenes.map((s) => [s.name, s.seconds])).toEqual([['Opening', 2], ['Build', 7], ['Reveal', 5]]);
    const s = build('cinematic-reveal', { hasBuildSteps: true });
    expect(sortedScenes(s.scenes).map((x) => x.durationFrames)).toEqual([60, 210, 150]);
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
      expect(order(off).length).toBe(2); // Build 7초를 4초 이하 컷 둘로 (예전 10초는 셋)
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
      for (const to of ['cinematic-reveal', 'assembly-preview', 'hero-reveal'] as const) {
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

// ── 템플릿 개편 S1: slug 등록부 한 곳 + 템플릿 메타 + 플래그 뒤의 목록
const ELEVEN = ['cinematic-reveal', 'exploded-assembly', 'dynamic-assembly', 'hero-reveal', 'assembly-preview', 'build-timelapse', 'before-after', 'detail-reveal', 'final-brick', 'technique-tutorial', 'photo-carousel'];
const under = (s: string) => s.replace(/-/g, '_');

describe('template registry: the three places agree (template overhaul S1)', () => {
  it('MEDIA_TEMPLATES, the alias table and the project column tables all come from the one registry, in the same order', () => {
    const reg = TEMPLATE_REGISTRY.map((t) => t.slug as string);
    expect(MEDIA_TEMPLATES.map((t) => t.slug as string)).toEqual(reg); // ① 정의 목록 (이름 · 장면은 따로 들고 있어서 여기서 맞춰 본다)
    expect([...CURRENT_TEMPLATE_SLUGS] as string[]).toEqual(reg); // ② 별칭표의 지금 slug
    // ③ 프로젝트 열(밑줄형) 표: showcase + 디렉터 + 사진 + 전용 엔진
    const column = [TEMPLATES.showcase.slug, ...Object.keys(DIRECTOR_TEMPLATES), ...Object.keys(PHOTO_TEMPLATES), ...Object.keys(ENGINE_TEMPLATES)];
    expect([...column].sort()).toEqual(reg.map(under).sort());
    for (const e of TEMPLATE_REGISTRY) {
      const t = MEDIA_TEMPLATES.find((x) => x.slug === e.slug)!;
      expect(t.name, e.slug).toBe(e.name); expect(t.purpose, e.slug).toBe(e.purpose);
      expect(!!t.director || !!t.loop, `${e.slug} director`).toBe(e.family === 'director'); // 루프(Infinite Loop)도 모델이 필요한 템플릿이라 director 열 표를 쓴다 (S4) expect(!!t.photoFirst, `${e.slug} photo`).toBe(e.family === 'photo');
      expect(isTemplateSlug(under(e.slug)), e.slug).toBe(true); // 만들 수 있다
      expect(templateOf(under(e.slug)).purpose, e.slug).not.toBe('blank'); // 저장된 열은 빈 프로젝트로 열리지 않는다
      expect(resolveTemplateSlug(e.slug), e.slug).toBe(e.slug);
    }
    expect(TEMPLATES.showcase).toEqual({ slug: 'cinematic_reveal', name: 'Cinematic Showcase' });
    expect(Object.keys(TEMPLATES)).toEqual(['showcase', 'blank']); // 설명서 홍보(instructions)는 없다
    expect(Object.keys(DIRECTOR_TEMPLATES)).toEqual(['hero_reveal', 'assembly_preview', 'infinite_loop']);
    expect(Object.keys(PHOTO_TEMPLATES)).toEqual(['build_timelapse', 'before_after', 'detail_reveal', 'final_brick', 'technique_tutorial', 'photo_carousel']);
    expect(Object.keys(ENGINE_TEMPLATES)).toEqual(['exploded_assembly', 'dynamic_assembly', 'exploded_view', 'satisfying_build_v2', 'build_story', 'cinematic', 'detail_edit', 'assembly']); // 전용 장면 엔진 3D 템플릿 (템플릿 개편 S3~)
  });

  it('an unknown slug still opens as a blank project (saved projects and old tests are untouched)', () => {
    for (const odd of ['nope', 'explode_view', 'constructor', '']) {
      expect(templateOf(odd), odd).toMatchObject({ purpose: 'blank', slug: 'blank' });
      expect(startMode(odd), odd).toBe('advanced');
    }
  });
});

describe('template meta defaults and the V3 flag (template overhaul S1)', () => {
  it('with the flag off, the listed templates are exactly today’s eleven, in order — with it on the new templates come after them', () => {
    expect(listedTemplates({ v3: false }).map((t) => t.slug)).toEqual(ELEVEN);
    expect(listedTemplates({ v3: true }).map((t) => t.slug)).toEqual([...ELEVEN.slice(0, 5), 'exploded-view', 'infinite-loop', 'satisfying-build-v2', 'build-story', 'cinematic', 'detail-edit', ...ELEVEN.slice(5)]); // 템플릿 개편 S3: 새 3D 템플릿은 3D 묶음 끝, 사진 템플릿 앞
    expect(listedTemplates({ v3: false })).toEqual(MEDIA_TEMPLATES.filter((t) => t.listed !== 'v3' && t.listed !== 'asm'));
    expect(PUBLIC_TEMPLATES.map((t) => t.slug)).toEqual(['cinematic-reveal', 'exploded-assembly', 'dynamic-assembly', 'hero-reveal', 'assembly-preview']);
    expect(publicTemplates({ v3: true }).map((t) => t.slug)).toEqual([...PUBLIC_TEMPLATES.map((t) => t.slug), 'exploded-view', 'infinite-loop', 'satisfying-build-v2', 'build-story', 'cinematic', 'detail-edit']);
  });

  it('a template that leaves every meta field out behaves as today: no recommendation, no variants, ending on, no check skipped, listed, not a loop', () => {
    for (const t of MEDIA_TEMPLATES.filter((x) => x.listed !== 'v3' && !ASSEMBLY_ENGINES.includes(x.slug))) { // 개편의 새 템플릿과 조립 엔진 템플릿(Exploded · Dynamic Assembly, 점검 예외 rhythm)은 메타를 갖는다 (test/media-tpl-exploded)
      for (const k of ['defaults', 'variants', 'outroDefault', 'checks', 'listed', 'loop'] as const) expect(t[k], `${t.slug}.${k}`).toBeUndefined();
      expect(templateMetaOf(t), t.slug).toEqual({ defaults: {}, variants: [], outroDefault: 'on', skipChecks: [], listed: true, loop: false });
      expect(outroDefaultOn(t.slug), t.slug).toBe(true); expect(skippedChecksOf(t.slug), t.slug).toEqual([]); expect(isLoopTemplate(t.slug), t.slug).toBe(false);
      expect(templateUsable(t.slug, { v3: false }), t.slug).toBe(true);
    }
    // 모르는 · 옛 slug도 지금처럼 (엔딩 켬 · 점검 예외 없음)
    for (const s of [null, undefined, '', 'nope', 'satisfying-build']) { expect(outroDefaultOn(s), String(s)).toBe(true); expect(skippedChecksOf(s), String(s)).toEqual([]); expect(isLoopTemplate(s), String(s)).toBe(false); }
    expect(templateUsable('blank', { v3: false })).toBe(true);
  });

  it('listed: "v3" hides a template until the flag is on, listed: false never lists it — but both still open by slug', () => {
    const base = MEDIA_TEMPLATES.find((t) => t.slug === 'cinematic-reveal')!; // 시험용 정의가 이 템플릿 자리에 들어간다
    const at = MEDIA_TEMPLATES.indexOf(base);
    const loop = { ...base, slug: 'cinematic-reveal' as const, name: 'Probe', listed: 'v3' as const, loop: true as const, outroDefault: 'off' as const, checks: { skip: ['ending', 'rhythm'] as ('ending' | 'rhythm')[] } };
    const hidden = { ...base, name: 'Hidden probe', listed: false as const };
    // 정의 목록은 읽기 전용 모양이지만 같은 배열이다 — 시험용으로 잠깐 넣고 되돌린다
    const was = [...MEDIA_TEMPLATES];
    try {
      MEDIA_TEMPLATES.splice(0, MEDIA_TEMPLATES.length, ...was.slice(0, at), loop, hidden, ...was.slice(at + 1));
      const rest = was.filter((t) => t !== base);
      expect(listedTemplates({ v3: false }).map((t) => t.name)).toEqual(rest.filter((t) => t.listed !== 'v3' && t.listed !== 'asm').map((t) => t.name));
      expect(listedTemplates({ v3: true }).map((t) => t.name)).toEqual(was.filter((t) => t.listed !== 'asm').map((t) => (t === base ? 'Probe' : t.name)));
      expect(templateUsable('cinematic-reveal', { v3: false })).toBe(false); expect(templateUsable('cinematic_reveal', { v3: true })).toBe(true);
      expect(templateMetaOf(loop)).toMatchObject({ outroDefault: 'off', skipChecks: ['ending', 'rhythm'], loop: true, listed: 'v3' });
    } finally { MEDIA_TEMPLATES.splice(0, MEDIA_TEMPLATES.length, ...was); }
    expect(listedTemplates({ v3: false }).map((t) => t.slug)).toEqual(ELEVEN);
    expect(mediaTemplate('hero-reveal')?.slug).toBe('hero-reveal'); expect(mediaTemplate('build-timelapse')).toBeNull(); expect(mediaTemplate('nope')).toBeNull();
  });
});

// Cinematic Assembly(2026-12-22에 코드까지 지움): 저장된 프로젝트가 열리고 편집기가 깨지지 않는다
describe('a project saved with the removed Cinematic Assembly template still opens', () => {
  const saved = (): ProjectSnapshot => {
    // 지우기 전에 저장된 모습: templateSlug · 장면 · 고른 하이라이트 세기 · 카메라 거리(direction.motion)가 그대로 있다
    const base = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'Moon base', creator: 'mira', partCount: 61, hasBuildSteps: true }).snapshot;
    return { ...base, templateSlug: 'cinematic-assembly', direction: { frontYawDeg: null, motion: { spotlight: 'strong', camera: 'close' } } } as unknown as ProjectSnapshot;
  };
  it('validates, resolves to Cinematic Showcase and keeps the stored scenes untouched', () => {
    const s = saved();
    expect(validateSnapshot(s).ok).toBe(true);
    expect(resolveTemplateSlug(s.templateSlug)).toBe('cinematic-reveal');
    expect(findTemplate(s.templateSlug!)?.name).toBe('Cinematic Showcase');
    expect(projectTemplateSlug(s.templateSlug)).toBe('cinematic_reveal');
    expect(retiredTemplateOf(s.templateSlug)).toMatchObject({ name: 'Cinematic Assembly', to: 'cinematic-reveal' });
    expect(templateMetaOf(findTemplate(s.templateSlug!)).listed).toBe(true);
  });
  it('can switch to another template and back without errors (the removed template has no scene recipe)', () => {
    const s = saved();
    for (const to of ['cinematic-reveal', 'hero-reveal', 'exploded-view', 'build-story'] as const) {
      const r = applyTemplate(s, to, 'keep-content', { hasBuildSteps: true });
      expect(r.snapshot.templateSlug, to).toBe(to);
      expect(validateSnapshot(r.snapshot).ok, to).toBe(true);
      expect(JSON.stringify(r.snapshot.direction?.motion ?? {}), to).not.toContain('spotlight'); // 지운 템플릿의 선택은 새 템플릿에 남지 않는다
      expect(previewTemplateSwitch(s, to, { hasBuildSteps: true }).snapshot.templateSlug, to).toBe(to);
    }
  });
});

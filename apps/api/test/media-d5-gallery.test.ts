// 편집기 D5 갤러리 (gallery): 카드 상태 로직 — templateAvailability의 잠금 이유 (01_gallery 할 일 2) · 전환 토스트 데이터 (할 일 3 · 결정 1) ·
// 사진만 있는 프로젝트의 장면 이름 (할 일 6). 엔진 계산은 web 컴포넌트가 표시하기 전의 마지막 단계 — 브라우저 · DB 없음
import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { previewTemplateSwitch } from '../src/lib/media-quick';
import { previewTemplateSwitchStyled } from '../src/lib/media-scene/style';
import { MEDIA_TEMPLATES, buildProjectFromTemplate, buildStepsOf, describeTemplateSwitch, switchSummaryText, templateAvailability } from '../src/lib/media-scene';
import type { ProjectSnapshot } from '../src/lib/media-scene';

const base = () => buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'Winter Cabin', hasBuildSteps: true }).snapshot;

/** 카드의 잠김 이유 한 줄 (gallery.tsx가 그리는 대로 — 이유 + "This file has N steps.") */
const whyLine = (o: Parameters<typeof templateAvailability>[1]) => {
  const av = templateAvailability('assembly-preview', o);
  return av.ok ? '' : av.note ? `${av.reason} ${av.note.key.replace('{n}', String(av.note.params.n))}` : av.reason;
};

describe('template card availability (gallery lock — ED01 · ED04)', () => {
  it('only Assembly Preview locks, with one reason line', () => {
    const o = { hasSteps: true as const, modelState: 'ready' as const, hasModel: true, stepCount: null };
    for (const t of MEDIA_TEMPLATES) expect(templateAvailability(t.slug, o).ok, t.slug).toBe(true);
    expect(whyLine({ hasSteps: true, modelState: 'ready', hasModel: true, stepCount: 3 })).toBe('');
  });
  it('says why: no model, still converting, no build steps (and the step count it saw)', () => {
    expect(whyLine({ hasSteps: true, modelState: 'ready', hasModel: false, stepCount: null })).toBe('Needs a 3D model');
    expect(whyLine({ hasSteps: null, modelState: 'converting', hasModel: true, stepCount: null })).toBe('The model is still converting');
    expect(whyLine({ hasSteps: false, modelState: 'ready', hasModel: true, stepCount: null })).toBe('Needs build steps in the file');
    expect(whyLine({ hasSteps: false, modelState: 'ready', hasModel: true, stepCount: 1 })).toBe('Needs build steps in the file This file has 1 step.');
    expect(whyLine({ hasSteps: false, modelState: 'ready', hasModel: true, stepCount: 12 })).toBe('Needs build steps in the file This file has 12 steps.');
  });
  it('uses what the loader knew at upload before conversion finishes (buildStepsOf)', () => {
    expect(buildStepsOf({ steps: true, stepsEarly: false })).toBe(true);
    expect(buildStepsOf({ steps: null, stepsEarly: true })).toBe(true);
    expect(buildStepsOf({ steps: null, stepsEarly: null })).toBeNull();
    expect(buildStepsOf(null)).toBeNull();
  });
  it('other templates stay usable while converting, and the reason lines read fine in ko and ja', () => {
    const o = { hasSteps: false as const, modelState: 'ready' as const, hasModel: true, stepCount: 2 };
    expect(MEDIA_TEMPLATES.filter((t) => templateAvailability(t.slug, o).ok).length).toBe(MEDIA_TEMPLATES.length - 1);
    for (const lang of ['ko', 'ja'] as const) {
      const cat = CATALOGS[lang];
      expect(cat['Needs build steps in the file']).toBeTruthy();
      expect(cat['The model is still converting']).toBeTruthy();
      expect(cat['This file has {n} steps.']).toBeTruthy();
    }
  });
});

describe('switch toast data (decision 1 — apply at once, then Undo)', () => {
  const mine = base();
  it('the summary lists photos by what the snapshot has, and reads in the user language', () => {
    const withPhoto: ProjectSnapshot = { ...mine, assets: [...mine.assets, { id: 'p1', kind: 'image' }] };
    const r = previewTemplateSwitch(withPhoto, 'hero-reveal', { hasBuildSteps: true });
    const d = describeTemplateSwitch(r);
    expect(d.kept).toContain('your text'); expect(d.kept).toContain('photos');
    for (const lang of ['ko', 'ja'] as const) {
      const t = (k: string, v?: Record<string, string | number>) => (CATALOGS[lang][k] ?? k).replace(/\{(\w+)\}/g, (_, n) => String(v?.[n] ?? `{${n}}`));
      const line = switchSummaryText(d, t as never, lang);
      expect(line).not.toMatch(/Kept:/); expect(line).not.toMatch(/your text|photos/); // 영어가 남지 않는다
    }
  });
  it('blank switch keeps background and content', () => {
    const b = previewTemplateSwitch(base(), 'blank');
    expect(b.snapshot.templateSlug).toBeNull();
    expect(b.kept).toContain('background'); expect(b.reset).toContain('scenes');
  });
  it('the styled switch keeps the chosen style and the reapply path uses the same slug', () => {
    const withStyle = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', style: 'architectural-gallery' }).snapshot;
    expect(withStyle.templateSlug === 'cinematic-reveal').toBe(true);
    const r = previewTemplateSwitchStyled(withStyle, 'satisfying-build', { hasBuildSteps: true, model: null });
    expect(r.kept.length > 0).toBe(true);
    expect(() => previewTemplateSwitchStyled(r.snapshot, r.snapshot.templateSlug as 'satisfying-build', { hasBuildSteps: true, model: null })).not.toThrow();
  });
});

describe('photos-only scene names (gallery card · strip — task 6)', () => {
  it('Photo N instead of the 3D scene names, in the classic and the director templates', () => {
    for (const slug of ['technical-showcase-light', 'hero-reveal'] as const) {
      const withPhotos = buildProjectFromTemplate(slug, { aspect: '9:16', hasModel: false, photos: ['p1', 'p2', 'p3'] });
      const names = withPhotos.snapshot.scenes.map((s) => s.name);
      expect(names.every((n) => /^Photo [1-3]$/.test(n)), `${slug}: ${names.join(', ')}`).toBe(true);
      expect(withPhotos.notes).toContain('photo-scenes-instead-of-model');
    }
  });
  it('one photo keeps the look of the template, no invented numbers beyond the photos you have', () => {
    const one = buildProjectFromTemplate('satisfying-build', { aspect: '9:16', hasModel: false, photos: ['p1'] });
    expect(one.snapshot.scenes.every((s) => s.name === 'Photo 1')).toBe(true);
    const none = buildProjectFromTemplate('satisfying-build', { aspect: '9:16', hasModel: false });
    expect(none.snapshot.scenes.map((s) => s.name)).toEqual(['Start', 'Build', 'Spin']);
  });
});

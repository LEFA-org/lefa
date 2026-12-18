// 편집기 D5 갤러리 (gallery): 카드 상태 로직 — templateAvailability의 잠금 이유 (01_gallery 할 일 2) · 전환 토스트 데이터 (할 일 3 · 결정 1) ·
// 사진만 있는 프로젝트의 장면 이름 (할 일 6). 엔진 계산은 web 컴포넌트가 표시하기 전의 마지막 단계 — 브라우저 · DB 없음
import { describe, expect, it } from 'vitest';
import { CATALOGS } from '../../web/src/i18n';
import { previewTemplateSwitch } from '../src/lib/media-quick';
import { previewTemplateSwitchStyled } from '../src/lib/media-scene/style';
import { MEDIA_TEMPLATES, buildProjectFromTemplate, buildStepsOf, describeTemplateSwitch, evaluate, modelFacts, resolveTargets, sortedScenes, switchSummaryText, templateAvailability } from '../src/lib/media-scene';
import type { ModelInfo, ProjectSnapshot } from '../src/lib/media-scene';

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
    expect(MEDIA_TEMPLATES.filter((t) => templateAvailability(t.slug, o).ok).length).toBe(MEDIA_TEMPLATES.length - 2); // 조립 미리보기 · Build Story (S14) 둘이 단계 없는 파일에서 잠긴다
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
    const r = previewTemplateSwitchStyled(withStyle, 'instructions-promo-light', { hasBuildSteps: true, model: null });
    expect(r.kept.length > 0).toBe(true);
    expect(() => previewTemplateSwitchStyled(r.snapshot, r.snapshot.templateSlug as 'instructions-promo-light', { hasBuildSteps: true, model: null })).not.toThrow();
  });
});

describe('photos-only scene names (gallery card · strip — task 6)', () => {
  it('Photo N instead of the 3D scene names, in the classic and the director templates', () => {
    for (const slug of ['cinematic-reveal', 'hero-reveal'] as const) {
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

/** 큰 모델 (단계 n개 · 서브모델 m개, 단계마다 k개) — 인스턴스 목록을 몇 번 읽는지 센다 (조립 미리보기 끊김 — 할 일 4) */
function bigModel(n: number, k: number, m: number): { model: ModelInfo; reads: () => number } {
  const list: ModelInfo['instances'] = [];
  for (let s = 0; s < n; s++) for (let j = 0; j < k; j++) {
    const i = s * k + j;
    list.push({ id: `p${i}`, step: s + 1, submodel: i % m, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, (i % 40) * 8, Math.floor(i / 400) * 9.6, (Math.floor(i / 40) % 10) * 8, 1], color: i % 3 });
  }
  let reads = 0;
  const instances = new Proxy(list, { get: (t, p, r) => { if (typeof p === 'string' && /^\d+$/.test(p)) reads++; return Reflect.get(t, p, r); } });
  return { model: { bounds: { min: [0, 0, 0], max: [320, 96, 80] }, instances }, reads: () => reads };
}

describe('Assembly Preview stays smooth on big models (no stutter between steps)', () => {
  it('hiding hundreds of build steps reads the model once, not once per step', () => {
    const { model, reads } = bigModel(600, 4, 50); // 2,400 parts · 600 steps (Voltron: 2,317 · 761)
    const s = buildProjectFromTemplate('assembly-preview', { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'Big', hasBuildSteps: true, model }).snapshot;
    const hide = s.scenes.flatMap((sc) => sc.animationTracks).filter((a) => a.name === 'Hide');
    expect(hide.reduce((n, a) => n + a.targetIds.length, 0)).toBeGreaterThan(400);
    const before = reads();
    for (const sc of sortedScenes(s.scenes)) evaluate(s, sc.startFrame, { models: { m: model } });
    // 장면마다 첫 프레임: 단계마다 모델 전체를 훑으면 수십만 번 (600 × 2,400) — 색인은 한 번 훑는다 (+ 조립 순서 계획)
    expect(reads() - before).toBeLessThan(model.instances.length * 12);
  });
  it('a step or submodel target picks the same parts, in the same order, as before', () => {
    const { model } = bigModel(30, 3, 4);
    const naive = (t: string) => {
      const n = Number(t.slice(t.indexOf(':') + 1));
      return model.instances.filter((i) => i.id === t || (t.startsWith('step:') && i.step === n) || (t.startsWith('submodel:') && i.submodel === n)).map((i) => i.id);
    };
    for (const t of ['step:1', 'step:30', 'step:05', 'step:31', 'submodel:0', 'submodel:3', 'submodel:9', 'p7', 'nope', 'step:x'])
      expect(resolveTargets(model, [t]).map((i) => i.id), t).toEqual(naive(t));
  });
  it('model facts are worked out once per model (switching templates rebuilds several times)', () => {
    const { model, reads } = bigModel(200, 3, 20);
    const a = modelFacts(model)!; const r = reads();
    for (const [slug, tour] of [['hero-reveal', {}], ['hero-reveal', { closeUps: 3, closeFirst: true }], ['hero-reveal', { layout: 'walk' }], ['assembly-preview', {}]] as const) buildProjectFromTemplate(slug, { tour, aspect: '9:16', hasModel: true, modelAssetId: 'm', partCount: 9, hasBuildSteps: true, model });
    const b = modelFacts(model, { partCount: 9 })!;
    expect(b.groups).toBe(a.groups); expect(b.steps).toBe(a.steps);
    expect(b.partCount).toBe(9); expect(a.partCount).toBe(600);
    // 그 사이 다시 계산하지 않았다 (계산은 서브모델 · 단계 묶음마다 모델을 여러 번 훑는다)
    expect(reads() - r).toBeLessThan(model.instances.length * 8);
    // 다른 모델 정보면 새로
    expect(modelFacts({ ...model, instances: [...model.instances] })!.groups).not.toBe(a.groups);
  });
});

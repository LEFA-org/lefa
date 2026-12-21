// Media Lab v2 프로젝트 입력 정리 (DB 없이)
import { describe, expect, it } from 'vitest';
import { MODEL_CONTENT_ERROR, MODEL_MAX_BYTES, MODEL_SIZE_ERROR, MODEL_TYPE_ERROR, SLOW_CONVERSION_MS, TITLE_MAX, checkAutoContinues, cleanCreate, cleanTitle, convertSteps, copyTitle, isProjectKind, STILL_SECONDS, modelContentError, modelFileError, modelTitle, newProjectLanding, slowConversion, templateOf } from '../src/lib/media-project-config';

const base = { source: 'work', workId: '00000000-0000-4000-8000-000000000001', aspect: '9:16', duration: 20, title: 'Reel' };
describe('media project input', () => {
  it('accepts the template’s own length (Cinematic 18 s) next to 10 / 20 / 30, and only for that template', () => {
    expect(cleanCreate({ ...base, template: 'cinematic', duration: 18 })).toMatchObject({ ok: true, input: { template: 'cinematic', durationS: 18 } });
    expect(cleanCreate({ ...base, duration: 18 })).toEqual({ error: 'Choose a length.' });
    expect(cleanCreate({ ...base, template: 'cinematic', duration: 17 })).toEqual({ error: 'Choose a length.' });
    expect(cleanCreate({ ...base, template: 'cinematic', duration: 30 })).toMatchObject({ ok: true, input: { durationS: 30 } });
  });
  it('keeps only known values and starts from Cinematic Showcase unless a known template is given (a project with a 3D model that asked for none starts from Cinematic Assembly)', () => {
    expect(cleanCreate(base)).toEqual({ ok: true, input: { kind: 'video', source: 'work', workId: base.workId, sampleId: null, template: 'cinematic_reveal', templateAsked: false, aspect: '9:16', durationS: 20, title: 'Reel', brandId: null } });
    // "Use a saved kit" (ML-105): 프리셋 id만 (없으면 null, 모양이 틀리면 거절)
    expect(cleanCreate({ ...base, brandId: base.workId })).toMatchObject({ ok: true, input: { brandId: base.workId } });
    expect(cleanCreate({ ...base, brandId: 'abc' })).toHaveProperty('error');
    expect(cleanCreate({ ...base, aspect: '4:5', duration: 30 })).toMatchObject({ ok: true, input: { template: 'cinematic_reveal', aspect: '4:5', durationS: 30 } });
    // 템플릿은 slug로 바로 (기본 템플릿 · 빈 프로젝트 · 디렉터 레시피). 목적(purpose)은 더 이상 받지 않는다
    for (const template of ['cinematic_assembly', 'blank', 'hero_reveal', 'assembly_preview'])
      expect(cleanCreate({ ...base, template })).toMatchObject({ ok: true, input: { template, templateAsked: true } });
    // 지운 설명서 홍보 둘(Instructions Promo · Instructions Teaser)의 옛 주소는 Cinematic Assembly로 만든다
    for (const template of ['instructions_promo_light', 'instructions_promo', 'instructions-promo-light', 'instructions-promo'])
      expect(cleanCreate({ ...base, template })).toMatchObject({ ok: true, input: { template: 'cinematic_assembly', templateAsked: true } });
    // 지운 템플릿의 옛 "Use template" 주소(밑줄형 · 하이픈형)는 옮겨 간 쇼케이스로 만든다 (템플릿 통합 A)
    for (const template of ['satisfying_build', 'technical_showcase_light', 'satisfying-build', 'technical-showcase-light'])
      expect(cleanCreate({ ...base, template })).toMatchObject({ ok: true, input: { template: 'cinematic_reveal' } });
    expect(cleanCreate({ ...base, template: null })).toMatchObject({ ok: true, input: { template: 'cinematic_reveal', templateAsked: false } });
    // 모델 파일로 시작하거나 샘플로 시작하면 템플릿을 고르지 않았을 때 Cinematic Assembly (작품에서 시작한 프로젝트는 createProject가 모델이 있을 때 같은 것으로 — media-projects.int)
    for (const source of ['upload', 'sample']) expect(cleanCreate({ ...base, source, ...(source === 'sample' ? { sampleId: base.workId } : {}) })).toMatchObject({ ok: true, input: { template: 'cinematic_assembly', templateAsked: false } });
    expect(cleanCreate({ ...base, source: 'photos' })).toMatchObject({ ok: true, input: { template: 'cinematic_reveal' } }); // 사진만은 그대로 쇼케이스
    expect(cleanCreate({ ...base, source: 'photos', workId: base.workId })).toMatchObject({ ok: true, input: { source: 'photos', workId: null } });
    // 모델 파일로 시작 (Upload a model) — 작품 id는 버린다 (파일은 서버가 따로 받는다)
    expect(cleanCreate({ ...base, source: 'upload', workId: base.workId })).toMatchObject({ ok: true, input: { source: 'upload', workId: null, sampleId: null } });
  });
  it('kind: no kind means video (old clients), an unknown kind is refused, and an image has no length, no template and no Build Log', () => {
    expect(cleanCreate(base)).toMatchObject({ ok: true, input: { kind: 'video', durationS: 20 } });
    expect(cleanCreate({ ...base, kind: 'video' })).toMatchObject({ ok: true, input: { kind: 'video' } });
    for (const kind of ['carousel', '', 'IMAGE', 1, {}]) expect(cleanCreate({ ...base, kind })).toHaveProperty('error'); // 모르는 값은 video로 바꾸지 않는다
    // 길이는 고르지 않는다: 없으면 템플릿의 처음 길이 (아래 'length is optional' 테스트)
    expect(cleanCreate({ ...base, kind: 'video', duration: undefined })).toMatchObject({ ok: true, input: { durationS: 20 } });
    const { duration: _d, ...noLength } = base;
    expect(cleanCreate({ ...noLength, kind: 'image', aspect: '4:5' })).toEqual({ ok: true, input: { kind: 'image', source: 'work', workId: base.workId, sampleId: null, template: 'blank', templateAsked: false, aspect: '4:5', durationS: STILL_SECONDS, title: 'Reel', brandId: null } });
    // 이미지는 길이를 받지 않고 (보내도 쓰지 않는다) 템플릿은 blank 고정, Build Log는 영상 전용
    expect(cleanCreate({ ...base, kind: 'image', duration: 30, template: 'hero_reveal', buildLog: 'all' })).toMatchObject({ ok: true, input: { kind: 'image', durationS: STILL_SECONDS, template: 'blank' } });
    expect(cleanCreate({ ...base, kind: 'image', buildLog: 'all' })).not.toHaveProperty('input.buildLog');
    expect(cleanCreate({ ...base, kind: 'image', aspect: '2:3' })).toHaveProperty('error');
    expect(STILL_SECONDS).toBe(3); // SCENE_LIMITS.minTotalSeconds
    expect(isProjectKind('image') && isProjectKind('video') && !isProjectKind('gif')).toBe(true);
  });
  it('still understands the purpose an old cached client sends (deprecated), but a template wins', () => {
    const old = (purpose: unknown, template?: unknown) => cleanCreate({ ...base, purpose, ...(template === undefined ? {} : { template }) });
    expect(old('build')).toMatchObject({ ok: true, input: { template: 'cinematic_reveal' } }); // 지운 목적은 쇼케이스 (템플릿 통합 A)
    expect(old('blank')).toMatchObject({ ok: true, input: { template: 'blank' } });
    expect(old('technical')).toMatchObject({ ok: true, input: { template: 'cinematic_reveal' } });
    expect(old('showcase')).toMatchObject({ ok: true, input: { template: 'cinematic_reveal' } });
    expect(old('instructions')).toMatchObject({ ok: true, input: { template: 'cinematic_assembly' } }); // 설명서 홍보 목적은 Cinematic Assembly로 옮겨 갔다
    expect(old('build', 'hero_reveal')).toMatchObject({ ok: true, input: { template: 'hero_reveal' } });
    expect(old('ad')).toMatchObject({ ok: true, input: { template: 'cinematic_reveal' } }); // 모르는 목적은 기본 템플릿 (예전에도 목적 없이는 만들 수 없었지만 새 화면은 목적을 보내지 않는다)
    expect(old('build', 'nope')).toHaveProperty('error');
  });
  it('where a new project lands: models go through the file check, photos and videos go straight to the editor', () => {
    for (const m of ['ready', 'converting', 'failed'] as const) expect(newProjectLanding('work', m)).toBe('check');
    expect(newProjectLanding('upload', null)).toBe('check');
    expect(newProjectLanding('sample', null)).toBe('check');
    expect(newProjectLanding('work', 'none')).toBe('edit'); // 사진만 있는 작품
    expect(newProjectLanding('work', null)).toBe('edit');
    expect(newProjectLanding('photos', null)).toBe('edit');
  });
  it('the file check moves on by itself only from a new project, read, with nothing to tell', () => {
    const ok = { auto: true, state: 'ready', notes: 0, failedFiles: 0 };
    expect(checkAutoContinues(ok)).toBe(true);
    expect(checkAutoContinues({ ...ok, auto: false })).toBe(false); // 개요의 "Check files"로 연 화면은 튕기지 않는다
    expect(checkAutoContinues({ ...ok, notes: 1 })).toBe(false); // 경고가 있으면 Continue
    expect(checkAutoContinues({ ...ok, failedFiles: 1 })).toBe(false);
    for (const state of ['converting', 'failed', 'missing', null]) expect(checkAutoContinues({ ...ok, state })).toBe(false);
  });
  it('refuses unknown or missing values instead of guessing', () => {
    for (const bad of [{ source: 'nope' }, { workId: 'abc' }, { template: 'ad' }, { template: 'showcase' }, { template: 3 }, { aspect: '3:2' }, { duration: 15 }, { duration: '20' }, { title: ' ' }, { title: 'x'.repeat(TITLE_MAX + 1) }, { source: 'sample' }])
      expect(cleanCreate({ ...base, ...bad })).toHaveProperty('error');
    expect(cleanCreate(null)).toHaveProperty('error');
  });
  it('tidies names and makes copy names that still fit', () => {
    expect(cleanTitle('  a \n  b ')).toBe('a b'); expect(cleanTitle(3)).toBeNull();
    expect(copyTitle('Reel')).toBe('Reel (copy)');
    // 화면 언어의 꼬리 (웹이 t(' (copy)')로 넘긴다) — 비었거나 길거나 문자열이 아니면 영어
    expect(copyTitle('Reel', ' (사본)')).toBe('Reel (사본)'); expect(copyTitle('Reel', ' (コピー)')).toBe('Reel (コピー)');
    for (const bad of [undefined, '', '  ', 'x'.repeat(21), 3]) expect(copyTitle('Reel', bad)).toBe('Reel (copy)');
    expect(copyTitle('x'.repeat(TITLE_MAX), ' (사본)').endsWith('… (사본)')).toBe(true);
    const long = copyTitle('x'.repeat(TITLE_MAX)); expect(long.length).toBe(TITLE_MAX); expect(long.endsWith('… (copy)')).toBe(true);
    // 지운 설명서 홍보 둘은 옮겨 간 Cinematic Assembly
    for (const old of ['instructions_promo_light', 'instructions_promo']) expect(templateOf(old)).toMatchObject({ purpose: 'build', slug: 'cinematic_assembly', name: 'Cinematic Assembly' });
    // 지운 템플릿은 옮겨 간 쇼케이스 (빈 프로젝트가 되지 않는다)
    for (const old of ['satisfying_build', 'technical_showcase_light']) expect(templateOf(old)).toMatchObject({ purpose: 'showcase', slug: 'cinematic_reveal', name: 'Cinematic Showcase' });
    expect(templateOf('unknown')).toMatchObject({ purpose: 'blank' });
  });
});

describe('model file upload (Upload a model · Add a 3D model)', () => {
  const PK = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2]);
  it('takes .io, .ldr and .mpd up to 64 MB, in any letter case, and says plainly what is wrong otherwise', () => {
    for (const name of ['car.ldr', 'Car.LDR', 'castle.mpd', 'elephant v2.io']) expect(modelFileError({ name, size: 10 })).toBeNull();
    expect(modelFileError({ name: 'car.ldr', size: MODEL_MAX_BYTES })).toBeNull();
    expect(modelFileError({ name: 'car.ldr', size: MODEL_MAX_BYTES + 1 })).toBe(MODEL_SIZE_ERROR);
    for (const name of ['car.litor', 'car.lxf', 'car.ldr.zip', 'car', 'io', '.io.txt']) expect(modelFileError({ name, size: 10 })).toBe(MODEL_TYPE_ERROR);
    expect(modelFileError({ name: 'car.ldr', size: 0 })).toBe('This file is empty.');
  });
  it('checks the file head: .io is a ZIP, .ldr and .mpd are text', () => {
    expect(modelContentError('car.io', PK)).toBeNull();
    expect(modelContentError('car.IO', new TextEncoder().encode('0 FILE car.ldr'))).toBe(MODEL_CONTENT_ERROR);
    expect(modelContentError('car.ldr', new TextEncoder().encode('0 FILE car.ldr\n1 4 0 0 0 1 0 0 0 1 0 0 0 1 3001.dat\n'))).toBeNull();
    expect(modelContentError('car.mpd', PK)).toBeNull(); // 글자는 다 괜찮다 — NUL만 막는다
    expect(modelContentError('car.ldr', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13]))).toBe(MODEL_CONTENT_ERROR); // PNG를 이름만 바꾼 것
  });
  it('names the hidden work after the file', () => {
    expect(modelTitle('steam elephant v2.io')).toBe('steam elephant v2');
    expect(modelTitle('C:\\models\\car.ldr')).toBe('car');
    expect(modelTitle('  a\tb  .mpd')).toBe('a b');
    expect(modelTitle('.ldr')).toBe('Uploaded model');
    expect(modelTitle(`${'x'.repeat(200)}.ldr`)).toHaveLength(TITLE_MAX);
  });
  it('turns the worker stages into three honest rows', () => {
    expect(convertSteps('parse', 40).map((s) => [s.state, s.pct])).toEqual([['now', 40], ['next', 0], ['next', 0]]);
    expect(convertSteps('convert', 62.4).map((s) => [s.label, s.state, s.pct])).toEqual([['Read and check file', 'done', 100], ['Build 3D view', 'now', 62], ['Match parts', 'next', 0]]);
    expect(convertSteps('preview', 40).map((s) => s.state)).toEqual(['done', 'done', 'now']);
    expect(convertSteps(null, 150)[0]).toMatchObject({ state: 'now', pct: 100 });
  });
  it('calls a conversion slow only after a while', () => {
    const now = Date.parse('2026-12-06T12:00:00Z');
    expect(slowConversion(null, now)).toBe(false);
    expect(slowConversion(new Date(now - SLOW_CONVERSION_MS + 1000).toISOString(), now)).toBe(false);
    expect(slowConversion(new Date(now - SLOW_CONVERSION_MS - 1000).toISOString(), now)).toBe(true);
  });
});

// 이벤트 효과음(S8) 일정: 도착 프레임이 evaluate의 assembled 증가와 같은 곳 · 결정성 · 솎아내기 · final-click 한 번 · 조립 없는 템플릿 · 스냅샷 왕복 (순수, DB 없음)
import { describe, expect, it } from 'vitest';
import {
  MEDIA_TEMPLATES, audioEvents, buildProjectFromTemplate, clickGain, evaluate, sfxRingSeconds, sfxSettingOf, templateMetaOf, validateSnapshot,
  type AudioEvent, type EvalContext, type ModelInfo, type ProjectSnapshot, type Transition,
} from '../src/lib/media-scene';
import { SFX_CONFIG } from '../src/lib/media-sfx-config';
import { gridModel } from './media-scene-fixture';

const base = (slug: Parameters<typeof buildProjectFromTemplate>[0] = 'cinematic-reveal'): ProjectSnapshot =>
  buildProjectFromTemplate(slug, { aspect: '9:16', hasModel: true, modelAssetId: 'm', hasBuildSteps: true, title: 'T', creator: 'C', partCount: 48 }).snapshot;
const withSfx = (s: ProjectSnapshot, sfx: { on: boolean; volume?: number } = { on: true }): ProjectSnapshot => ({ ...s, direction: { frontYawDeg: null, ...(s.direction ?? {}), sfx } });
const ctxFor = (m: ModelInfo = gridModel()): EvalContext => ({ models: { m } });
/** 부품 n개 (10개씩 한 단계) */
function bigModel(n: number): ModelInfo {
  const instances: ModelInfo['instances'] = [];
  for (let i = 0; i < n; i++) instances.push({ id: `p${i}`, step: Math.floor(i / 10) + 1, submodel: 1, transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, (i % 50) * 8, Math.floor(i / 2500) * 9.6, Math.floor((i % 2500) / 50) * 8, 1] });
  return { bounds: { min: [0, 0, 0], max: [400, 30, 400] }, instances };
}
const withTransitions = (s: ProjectSnapshot, tr: Partial<Transition>): ProjectSnapshot => ({ ...s, scenes: s.scenes.map((sc) => ({ ...sc, transition: { type: 'cut', durationFrames: 0, ...tr } as Transition })) });
const clicks = (e: AudioEvent[]) => e.filter((x) => x.kind === 'click' || x.kind === 'final-click');

describe('media-sfx audioEvents', () => {
  it('is off unless direction.sfx (or the template default) turns it on', () => {
    expect(audioEvents(base(), ctxFor())).toEqual([]);
    expect(audioEvents(withSfx(base(), { on: false }), ctxFor())).toEqual([]);
    expect(audioEvents(withSfx(base(), { on: true, volume: 0 }), ctxFor())).toEqual([]);
    expect(audioEvents(withSfx(base()), ctxFor()).length).toBeGreaterThan(0);
    expect(sfxSettingOf(base())).toEqual({ on: SFX_CONFIG.defaultOn, volume: SFX_CONFIG.defaultVolume });
    expect(sfxSettingOf(withSfx(base(), { on: true, volume: 0.3 }))).toEqual({ on: true, volume: 0.3 });
  });

  it('puts the click frames exactly where evaluate()’s assembled goes up, and the final-click on the last part', () => {
    const s = withSfx(base()); const ctx = ctxFor();
    const ev = audioEvents(s, ctx); const cs = clicks(ev);
    expect(cs.length).toBeGreaterThan(3);
    const rises = new Set<number>(); let prev = 0; let firstFull = -1;
    for (let f = 0; f < s.durationFrames; f++) {
      const a = evaluate(s, f, ctx)!.model?.assembled ?? null;
      if (a == null) { prev = 0; continue; }
      if (a > prev + 1e-9) rises.add(f);
      if (a >= 1 - 1e-9 && firstFull < 0) firstFull = f;
      prev = a;
    }
    for (const e of cs) expect(rises.has(e.frame)).toBe(true);       // 모든 결합음은 놓임 비율이 오르는 프레임에 있다
    expect(cs[0]!.frame).toBe(Math.min(...rises));                   // 첫 부품이 붙는 프레임에서 시작한다
    const fin = ev.filter((e) => e.kind === 'final-click');
    expect(fin.map((e) => e.frame)).toEqual([firstFull]);            // 마지막 부품 = 비율이 처음 1이 되는 프레임, 한 번
    expect(cs[cs.length - 1]).toBe(fin[0]);
    expect(ev.every((e) => e.timeSec === e.frame / s.fps)).toBe(true);
  });

  it('is deterministic and the seed comes only from the frame', () => {
    const s = withSfx(base());
    const a = audioEvents(s, ctxFor()); const b = audioEvents(JSON.parse(JSON.stringify(s)), ctxFor());
    expect(b).toEqual(a);
    expect(new Set(a.map((e) => e.seed)).size).toBe(a.length);
    for (const e of a) { expect(e.pan).toBeGreaterThanOrEqual(-SFX_CONFIG.panMax); expect(e.pan).toBeLessThanOrEqual(SFX_CONFIG.panMax); }
    // 음량을 바꿔도 seed · 프레임은 그대로, 세기만 따라간다
    const half = audioEvents(withSfx(base(), { on: true, volume: SFX_CONFIG.defaultVolume / 2 }), ctxFor());
    expect(half.map((e) => [e.frame, e.seed])).toEqual(a.map((e) => [e.frame, e.seed]));
    half.forEach((e, i) => expect(e.gain).toBeCloseTo(a[i]!.gain / 2, 6));
  });

  it('scales click gain with the number of fused parts on a log scale', () => {
    expect(clickGain(1)).toBeCloseTo(SFX_CONFIG.click.gain.base, 6);
    const d = SFX_CONFIG.click.gain.perDoubling * SFX_CONFIG.click.gain.base;
    expect(clickGain(2) - clickGain(1)).toBeCloseTo(d, 6);
    expect(clickGain(4) - clickGain(2)).toBeCloseTo(d, 6);
    expect(clickGain(1e9)).toBe(SFX_CONFIG.click.gain.max);
  });

  it('thins out dense assemblies: minimum gap, at most maxPerAssembly clicks, all parts still counted', () => {
    const s = withSfx(base()); const ctx = ctxFor(bigModel(3000));
    const cs = clicks(audioEvents(s, ctx));
    expect(cs.length).toBeLessThanOrEqual(SFX_CONFIG.click.maxPerAssembly + 1);
    const plain = cs.filter((e) => e.kind === 'click');
    for (let i = 1; i < plain.length; i++) expect(plain[i]!.timeSec - plain[i - 1]!.timeSec).toBeGreaterThanOrEqual(SFX_CONFIG.click.minGapS - 1e-9);
    expect(cs.reduce((n, e) => n + (e.parts ?? 0), 0)).toBeGreaterThanOrEqual(2900); // 묶인 부품 수 합 ≈ 전체 (반올림 오차)
    expect(Math.max(...cs.map((e) => e.parts ?? 0))).toBeGreaterThan(10);
    const small = clicks(audioEvents(s, ctxFor()));
    expect(Math.max(...cs.map((e) => e.gain))).toBeGreaterThanOrEqual(Math.max(...small.map((e) => e.gain)));
    expect(cs.filter((e) => e.kind === 'final-click')).toHaveLength(1);
  });

  it('keeps the concurrent voices under maxConcurrent without dropping the final-click', () => {
    const s = withSfx(withTransitions(base(), { type: 'fade', kind: 'flash', durationFrames: 6 })); const ctx = ctxFor(bigModel(3000));
    const ev = audioEvents(s, ctx);
    for (const e of ev) expect(ev.filter((x) => x.timeSec <= e.timeSec && x.timeSec + sfxRingSeconds(x) > e.timeSec).length).toBeLessThanOrEqual(SFX_CONFIG.maxConcurrent);
    expect(ev.filter((e) => e.kind === 'final-click')).toHaveLength(1);
    expect(ev.length).toBeLessThanOrEqual(SFX_CONFIG.maxTotal);
  });

  it('adds whoosh for moving transitions (not on the first scene) and impact for flash', () => {
    const push = audioEvents(withSfx(withTransitions(base('hero-reveal'), { type: 'slide', kind: 'push', durationFrames: 12 })), ctxFor());
    const starts = base('hero-reveal').scenes.map((x) => x.startFrame).slice(1);
    expect(push.map((e) => e.kind)).toEqual(starts.map(() => 'whoosh'));
    expect(push.map((e) => e.frame)).toEqual(starts);
    expect(push.every((e) => e.durationS === 12 / 30)).toBe(true);
    const fade = audioEvents(withSfx(withTransitions(base('hero-reveal'), { type: 'fade', durationFrames: 12 })), ctxFor());
    expect(fade).toEqual([]);
    const flash = audioEvents(withSfx(withTransitions(base('hero-reveal'), { type: 'fade', kind: 'flash', durationFrames: 10 })), ctxFor());
    expect(flash.map((e) => e.kind)).toEqual(starts.map(() => 'impact'));
    expect(flash.map((e) => e.frame)).toEqual(starts.map((f) => f + 5));
  });

  it('makes no clicks without an assembly (or without model info) — whoosh only or nothing', () => {
    expect(audioEvents(withSfx(base('hero-reveal')), ctxFor())).toEqual([]);
    expect(clicks(audioEvents(withSfx(base()), {}))).toEqual([]);
  });

  it('survives a snapshot round trip (validate + JSON) with the same events', () => {
    const s = withSfx(base(), { on: true, volume: 0.55 });
    const v = validateSnapshot(JSON.parse(JSON.stringify(s))); expect(v.ok ? [] : v.issues).toEqual([]);
    const back = JSON.parse(JSON.stringify(s)) as ProjectSnapshot;
    expect(back.direction?.sfx).toEqual({ on: true, volume: 0.55 });
    expect(audioEvents(back, ctxFor())).toEqual(audioEvents(s, ctxFor()));
  });
});

describe('sound defaults per template (owner decision 2026-12-18)', () => {
  it('Cinematic, Satisfying Build and Exploded View start with sound on; every other template starts with it off', () => {
    const on = MEDIA_TEMPLATES.filter((t) => templateMetaOf(t).defaults.sfx === true).map((t) => t.slug).sort();
    expect(on).toEqual(['cinematic', 'exploded-view', 'satisfying-build-v2']);
    for (const t of MEDIA_TEMPLATES.filter((x) => !on.includes(x.slug))) expect(templateMetaOf(t).defaults.sfx, t.slug).toBeUndefined();
    expect(SFX_CONFIG.defaultOn).toBe(false); // 템플릿 기본이 없으면 꺼짐 (옛 프로젝트 · 내보내기는 소리 그대로)
  });
});

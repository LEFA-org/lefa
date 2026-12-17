// 조명 키프레임 (템플릿 개편 S5): 보간(이징 · 클램프 · 따뜻함), 키가 없으면 예전과 같은 값, evaluate의 lights가 키를 따름, 옛 스냅샷 왕복 · 검증, 길이 · fps 바꾸기, lighting_jump 보강, 결정성. 순수 — DB · 브라우저 없음
import { describe, expect, it } from 'vitest';
import { LIGHT_KEY_CONFIG } from '../src/lib/media-light-key-config';
import {
  DEFAULT_LIGHTING, MEDIA_TEMPLATES, emptySnapshot, buildProjectFromTemplate, ease, evaluate, lightMoves, lightReveal, lightRig, lightSweep, lightingAt, remapFps, setSceneDuration, sortedScenes, tint, updateScene,
  validateSnapshot, type LightKey, type ProjectSnapshot, type Scene,
} from '../src/lib/media-scene';
import { runQualityCheck } from '../src/lib/media-scene/quality';

const B = { min: [-156, 0, -105.5] as [number, number, number], max: [156, 243, 105.5] as [number, number, number] };
const build = (slug: (typeof MEDIA_TEMPLATES)[number]['slug'] = 'cinematic-reveal') =>
  buildProjectFromTemplate(slug, { aspect: '16:9', hasModel: true, hasBuildSteps: true, title: 'Gingerbread House', creator: 'Orion Pobursky', partCount: 1234, durationS: 20, cta: 'Instructions on Lefa' }).snapshot;
const scene = (s: ProjectSnapshot, i = 0) => sortedScenes(s.scenes)[i]!;
const withKeys = (s: ProjectSnapshot, i: number, lightKeys: LightKey[] | undefined): ProjectSnapshot => { const id = scene(s, i).id; return { ...s, scenes: s.scenes.map((x) => (x.id === id ? { ...x, lightKeys } : x)) }; };
const only = (s: ProjectSnapshot, i: number, lightKeys: LightKey[]) => { const r = updateScene(s, scene(s, i).id, { lightKeys }); if (!r.ok) throw new Error(r.reason); return r.snapshot; };
const valid = (s: ProjectSnapshot) => { const v = validateSnapshot(JSON.parse(JSON.stringify(s))); return v.ok ? [] : v.issues; };
const base = { environment: { background: 'studio_dark' as const, lighting: { preset: 'dramatic' as const, intensity: 1.3, azimuthDeg: 45 } } };

describe('lightingAt: 보간', () => {
  const keys: LightKey[] = [{ frame: 10, intensity: 0.2, azimuthDeg: -60, warmth: -0.5, easing: 'linear' }, { frame: 50, intensity: 1.2, azimuthDeg: 60, warmth: 0.5, easing: 'linear' }];
  it('키가 없으면 장면의 lighting 그 객체 (빈 배열도 같다)', () => {
    expect(lightingAt({ ...base }, 7)).toBe(base.environment.lighting);
    expect(lightingAt({ ...base, lightKeys: [] }, 7)).toBe(base.environment.lighting);
  });
  it('처음 키 앞 · 마지막 키 뒤는 붙잡고, 프리셋은 장면 것을 쓴다', () => {
    const sc = { ...base, lightKeys: keys };
    expect(lightingAt(sc, 0)).toEqual({ preset: 'dramatic', intensity: 0.2, azimuthDeg: -60, warmth: -0.5 });
    expect(lightingAt(sc, 10)).toEqual({ preset: 'dramatic', intensity: 0.2, azimuthDeg: -60, warmth: -0.5 });
    expect(lightingAt(sc, 50)).toEqual({ preset: 'dramatic', intensity: 1.2, azimuthDeg: 60, warmth: 0.5 });
    expect(lightingAt(sc, 999)).toEqual({ preset: 'dramatic', intensity: 1.2, azimuthDeg: 60, warmth: 0.5 });
  });
  it('구간은 앞 키의 이징으로 (linear 가운데 = 평균, ease-in은 아래, ease-out은 위)', () => {
    const mid = (e: LightKey['easing']) => lightingAt({ ...base, lightKeys: [{ ...keys[0]!, easing: e }, keys[1]!] }, 30);
    expect(mid('linear')).toMatchObject({ intensity: 0.7, azimuthDeg: 0, warmth: 0 });
    expect(mid('ease-in').intensity).toBeCloseTo(0.2 + 1.0 * ease('ease-in', 0.5), 12);
    expect(mid('ease-in').intensity).toBeLessThan(0.7); expect(mid('ease-out').intensity).toBeGreaterThan(0.7);
    expect(lightingAt({ ...base, lightKeys: [{ frame: 0, intensity: 0, azimuthDeg: 0 }, { frame: 10, intensity: 1, azimuthDeg: 0 }] }, 5).intensity).toBeCloseTo(0.5, 12); // easing 없으면 ease-in-out
  });
  it('방위는 접지 않는다: 0 → 360이면 한 바퀴를 돈다', () => {
    const sc = { ...base, lightKeys: [{ frame: 0, intensity: 1, azimuthDeg: 0, easing: 'linear' as const }, { frame: 40, intensity: 1, azimuthDeg: 360 }] };
    expect(lightingAt(sc, 10).azimuthDeg).toBeCloseTo(90, 9); expect(lightingAt(sc, 20).azimuthDeg).toBeCloseTo(180, 9); expect(lightingAt(sc, 40).azimuthDeg).toBe(360);
  });
  it('따뜻함은 한쪽에만 있으면 없는 쪽을 0으로 본다; 둘 다 없으면 키를 안 둔다', () => {
    expect(lightingAt({ ...base, lightKeys: [{ frame: 0, intensity: 1, azimuthDeg: 0, easing: 'linear' }, { frame: 10, intensity: 1, azimuthDeg: 0, warmth: 1 }] }, 5).warmth).toBeCloseTo(0.5, 12);
    expect('warmth' in lightingAt({ ...base, lightKeys: [{ frame: 0, intensity: 1, azimuthDeg: 0 }, { frame: 10, intensity: 2, azimuthDeg: 9 }] }, 5)).toBe(false);
  });
  it('결정적: 같은 프레임은 몇 번을 물어도 같고, 순서와 무관하다', () => {
    const sc = { ...base, lightKeys: keys };
    const order = [33, 5, 33, 12, 5, 49, 33].map((f) => lightingAt(sc, f));
    expect(order[0]).toEqual(order[2]); expect(order[0]).toEqual(order[6]); expect(order[1]).toEqual(order[4]);
  });
  it('lightMoves: 값이 다른 키가 둘 이상일 때만', () => {
    expect(lightMoves({})).toBe(false); expect(lightMoves({ lightKeys: [keys[0]!] })).toBe(false);
    expect(lightMoves({ lightKeys: [{ frame: 0, intensity: 1, azimuthDeg: 0 }, { frame: 5, intensity: 1, azimuthDeg: 0 }] })).toBe(false);
    expect(lightMoves({ lightKeys: keys })).toBe(true);
  });
});

describe('lightRig: 따뜻함', () => {
  const pose = { position: [0, 100, 300] as [number, number, number], target: [0, 50, 0] as [number, number, number], fov: 35 };
  it('따뜻함이 없거나 0이면 예전 결과와 한 글자도 다르지 않다', () => {
    const l = { preset: 'studio-3-point' as const, intensity: 1.2, azimuthDeg: 30 };
    const old = lightRig(l, pose, { heroDeg: 20, background: 'studio_dark' });
    expect(lightRig({ ...l, warmth: 0 }, pose, { heroDeg: 20, background: 'studio_dark' })).toEqual(old);
    expect(JSON.stringify(lightRig({ ...l, warmth: undefined }, pose, { heroDeg: 20, background: 'studio_dark' }))).toBe(JSON.stringify(old));
  });
  it('따뜻하면 파랑 성분이 줄고 차가우면 빨강 성분이 준다; 방향 · 세기는 그대로', () => {
    const l = { preset: 'soft' as const, intensity: 1, azimuthDeg: 0 }; const neutral = lightRig(l, pose);
    const warm = lightRig({ ...l, warmth: 1 }, pose), cool = lightRig({ ...l, warmth: -1 }, pose);
    const ch = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    expect(ch(warm.lights[0]!.color)[2]).toBeLessThan(ch(neutral.lights[0]!.color)[2]!); expect(ch(cool.lights[0]!.color)[0]).toBeLessThan(ch(neutral.lights[0]!.color)[0]!);
    expect(warm.lights.map((x) => x.direction)).toEqual(neutral.lights.map((x) => x.direction)); expect(warm.lights.map((x) => x.intensity)).toEqual(neutral.lights.map((x) => x.intensity));
    expect(tint('#ffffff', 0.5)).not.toBe('#ffffff'); expect(tint('not-a-colour', 1)).toBe('not-a-colour');
  });
});

describe('evaluate: 프레임의 lights가 키를 따른다', () => {
  const s0 = build(); const sc0 = scene(s0, 1); // 모델 장면
  const models = { [sc0.assetRefs[0] ?? 'model']: { bounds: B, instances: [], submodels: [] } } as never;
  const frameOf = (s: ProjectSnapshot, localFrame: number) => evaluate(s, scene(s, 1).startFrame + localFrame, { models })!;
  it('키가 없는 스냅샷은 키 필드가 없을 때와 모든 프레임이 비트까지 같다', () => {
    const plain = JSON.parse(JSON.stringify(s0)) as ProjectSnapshot;
    const empty = withKeys(JSON.parse(JSON.stringify(s0)), 1, []);
    for (let f = 0; f < s0.durationFrames; f += 7) expect(JSON.stringify(evaluate(empty, f, { models }))).toBe(JSON.stringify(evaluate(plain, f, { models })));
  });
  it('lightReveal: 처음엔 어둡고(낮은 세기 · 차가운 빛) 끝에 켜지며, 프레임마다 단조롭게 밝아진다', () => {
    const keys = lightReveal(sc0.durationFrames);
    const s = only(s0, 1, keys); expect(valid(s)).toEqual([]);
    const k = scene(s, 1).environment.lighting.intensity;
    const rigs = Array.from({ length: sc0.durationFrames }, (_, f) => frameOf(s, f).lights!);
    const level = (i: number) => rigs[i]!.lights[0]!.intensity;
    expect(level(0)).toBeCloseTo(keys[0]!.intensity * 1.9, 9); // studio-3-point 키 라이트 1.9 × 밝기 — 어두운 쪽은 lighting.intensity(k)와 무관하게 키가 정한다
    for (let i = 1; i < rigs.length; i++) expect(level(i)).toBeGreaterThanOrEqual(level(i - 1) - 1e-12);
    expect(level(rigs.length - 1)).toBeGreaterThan(level(0) * 4); expect(k).toBeGreaterThan(0);
    expect(rigs[0]!.lights[0]!.color).not.toBe(rigs[rigs.length - 1]!.lights[0]!.color); // 차갑게 시작해 중립으로
  });
  it('lightSweep: 방위가 흘러 같은 카메라에서도 키 라이트 방향이 프레임마다 변한다; 밝기는 그대로', () => {
    const s = only(s0, 1, lightSweep(sc0.durationFrames, { fromDeg: -70, toDeg: 70 })); expect(valid(s)).toEqual([]);
    const a = frameOf(s, 0).lights!, m = frameOf(s, Math.floor(sc0.durationFrames / 2)).lights!, z = frameOf(s, sc0.durationFrames - 1).lights!;
    expect(a.lights[0]!.direction).not.toEqual(m.lights[0]!.direction); expect(m.lights[0]!.direction).not.toEqual(z.lights[0]!.direction);
    expect(a.lights[0]!.intensity).toBeCloseTo(z.lights[0]!.intensity, 9);
  });
  it('같은 프레임을 두 번(순서를 바꿔) 평가해도 같다', () => {
    const s = only(s0, 1, lightReveal(sc0.durationFrames)); const f = [20, 3, 20, 55, 3];
    const out = f.map((x) => JSON.stringify(frameOf(s, Math.min(x, sc0.durationFrames - 1)).lights));
    expect(out[0]).toBe(out[2]); expect(out[1]).toBe(out[4]);
  });
  it('키 있는 장면의 카메라 · 모델 · 그림자 방향 정보는 그대로 (빛만 바뀐다)', () => {
    const s = only(s0, 1, lightSweep(sc0.durationFrames));
    for (const f of [0, 40]) { const a = frameOf(s0, f), b = frameOf(s, f); expect(b.camera).toEqual(a.camera); expect(b.model).toEqual(a.model); }
  });
});

describe('도우미: lightSweep · lightReveal', () => {
  it('lightSweep: 키 둘 (처음 · 끝), 기본 방위, 한 장면 1프레임이면 하나', () => {
    const k = lightSweep(90); expect(k.map((x) => x.frame)).toEqual([0, 89]); expect([k[0]!.azimuthDeg, k[1]!.azimuthDeg]).toEqual([LIGHT_KEY_CONFIG.sweep.fromDeg, LIGHT_KEY_CONFIG.sweep.toDeg]);
    expect(k[0]!.intensity).toBe(DEFAULT_LIGHTING.intensity); expect(lightSweep(1)).toHaveLength(1); expect(lightSweep(60, { fromDeg: 0, toDeg: 360 }).map((x) => x.azimuthDeg)).toEqual([0, 360]);
  });
  it('lightReveal: startFrame 뒤부터 켜지고, 끝 프레임을 넘지 않으며, 켜진 뒤는 붙잡는다', () => {
    const k = lightReveal(120, { startFrame: 30, revealFrames: 40 }); expect(k.map((x) => x.frame)).toEqual([30, 70]);
    expect(k[0]!.intensity).toBe(LIGHT_KEY_CONFIG.reveal.fromIntensity); expect(k[1]!.intensity).toBe(DEFAULT_LIGHTING.intensity); expect(k[1]!.warmth).toBe(0);
    expect(lightReveal(30, { startFrame: 20, revealFrames: 999 }).map((x) => x.frame)).toEqual([20, 29]);
    expect(lightReveal(1)).toHaveLength(1); expect(lightReveal(10, { startFrame: 999 })).toHaveLength(1);
    const dark = { ...base, lightKeys: k }; expect(lightingAt(dark, 10).intensity).toBe(LIGHT_KEY_CONFIG.reveal.fromIntensity); expect(lightingAt(dark, 120).intensity).toBe(1);
  });
  it('도우미가 만든 키는 어떤 장면 길이에서도 검증을 통과한다', () => {
    const s0 = build();
    for (const len of [2, 5, 31, 200]) for (const keys of [lightReveal(len), lightSweep(len), lightReveal(len, { startFrame: 1, revealFrames: 1 })]) {
      const sc = scene(s0, 1); const s = { ...s0, scenes: s0.scenes.map((x) => (x.id === sc.id ? ({ ...x, lightKeys: keys.filter((k) => k.frame < sc.durationFrames) } as Scene) : x)) };
      expect(valid(s)).toEqual([]);
    }
  });
});

describe('스키마: 옛 스냅샷 · 검증', () => {
  const s0 = build();
  it('옛 스냅샷(키 필드 없음)은 검증을 통과하고 JSON 왕복 뒤에도 같다; 키가 있는 스냅샷도 왕복한다', () => {
    expect(valid(s0)).toEqual([]);
    const v = validateSnapshot(JSON.parse(JSON.stringify(s0))); expect(v.ok && v.snapshot.scenes.every((x) => !('lightKeys' in x))).toBe(true);
    const k = only(s0, 1, lightReveal(scene(s0, 1).durationFrames));
    const back = validateSnapshot(JSON.parse(JSON.stringify(k))); expect(back.ok && back.snapshot).toEqual(k);
  });
  it('잘못된 키는 거절한다: 범위 밖 · 순서 · 중복 · 값 범위 · 개수 · 모르는 이징', () => {
    const dur = scene(s0, 1).durationFrames; const ok: LightKey = { frame: 0, intensity: 1, azimuthDeg: 0 };
    const issues = (keys: unknown) => valid(withKeys(s0, 1, keys as LightKey[])).map((x) => x.code);
    expect(issues([ok, { ...ok, frame: dur }])).toContain('keyframe-range');
    expect(issues([{ ...ok, frame: 5 }, { ...ok, frame: 3 }])).toContain('keyframe-order');
    expect(issues([ok, { ...ok }])).toContain('duplicate-keyframe');
    expect(issues([{ ...ok, intensity: 3.5 }])).toContain('type'); expect(issues([{ ...ok, intensity: -0.1 }])).toContain('type');
    expect(issues([{ ...ok, warmth: 1.5 }])).toContain('type'); expect(issues([{ ...ok, azimuthDeg: Number.NaN }])).toContain('type'); expect(issues([{ ...ok, azimuthDeg: 9999 }])).toContain('type');
    expect(issues([{ ...ok, easing: 'bounce' }])).toContain('type'); expect(issues('nope')).toContain('type');
    expect(issues(Array.from({ length: LIGHT_KEY_CONFIG.maxKeys + 1 }, (_, i) => ({ ...ok, frame: i })))).toContain('type');
    expect(issues([ok, { frame: 4, intensity: 0, azimuthDeg: 360, warmth: -1, easing: 'ease-out' }])).toEqual([]);
  });
  it('장면 길이를 바꾸면 키가 같은 비율로 따라가고, 줄여도 검증을 통과한다', () => {
    const e = emptySnapshot({ aspect: '16:9', seconds: 10 }); const sc = scene(e, 0);
    const s = only(e, 0, lightReveal(sc.durationFrames, { startFrame: 100, revealFrames: 100 })); // 300프레임 중 100 → 200
    const short = setSceneDuration(s, sc.id, 150); if (!short.ok) throw new Error(short.reason);
    const ks = scene(short.snapshot, 0).lightKeys!; expect(ks.map((k) => k.frame)).toEqual([50, 100]); expect(valid(short.snapshot)).toEqual([]);
    const longer = setSceneDuration(s, sc.id, 600); if (!longer.ok) throw new Error(longer.reason);
    expect(scene(longer.snapshot, 0).lightKeys!.map((k) => k.frame)).toEqual([200, 401]); expect(valid(longer.snapshot)).toEqual([]);
  });
  it('fps를 바꿔도 키가 같이 옮겨가 검증을 통과한다', () => {
    const s = only(s0, 1, lightSweep(scene(s0, 1).durationFrames)); const r = remapFps(s, 24).snapshot;
    expect(valid(r)).toEqual([]); const sc = scene(r, 1); expect(sc.lightKeys![1]!.frame).toBe(sc.durationFrames - 1);
  });
});

describe('품질 점검: lighting_jump', () => {
  const s0 = build();
  const jumps = (s: ProjectSnapshot) => runQualityCheck({ snapshot: s, aspect: s.aspect, bounds: B }).items.filter((x) => x.rule === 'lighting_jump').map((x) => x.params.n);
  it('키가 없으면 예전과 같다 (같은 배경 · 같은 세기는 통과)', () => { expect(jumps(s0)).toEqual([]); });
  it('장면 안에서 연속해 켜지는 빛은 점프로 세지 않는다 (같은 장면이 밝은 → 어두운 컷이어도 경계 값은 키가 정한다)', () => {
    // 가운데 장면의 정적 값이 앞 장면과 크게 다르면(어두움) 예전에는 점프, 키로 앞 장면과 같은 밝기에서 시작해 어두워지는 것은 점프 아님
    const mid = scene(s0, 1); const prevI = scene(s0, 0).environment.lighting.intensity;
    const dim = { ...s0, scenes: s0.scenes.map((x) => (x.id === mid.id ? { ...x, environment: { ...x.environment, lighting: { ...x.environment.lighting, intensity: 0.2 } } } : x)) };
    expect(jumps(dim).length).toBeGreaterThan(0);
    const keyed = { ...dim, scenes: dim.scenes.map((x) => (x.id === mid.id ? { ...x, lightKeys: [{ frame: 0, intensity: prevI, azimuthDeg: 35 }, { frame: 30, intensity: 0.2, azimuthDeg: 35 }] } : x)) };
    const next = scene(s0, 2); const settled = { ...keyed, scenes: keyed.scenes.map((x) => (x.id === next.id ? { ...x, environment: { ...x.environment, lighting: { ...x.environment.lighting, intensity: 0.2 } } } : x)) };
    expect(jumps(settled)).toEqual([]);
  });
  it('컷 사이 경계 점프는 키가 있어도 잡는다 (어두운 데서 시작하는 장면이 밝은 장면 뒤에 오면)', () => {
    const mid = scene(s0, 1);
    const reveal = { ...s0, scenes: s0.scenes.map((x) => (x.id === mid.id ? { ...x, lightKeys: lightReveal(x.durationFrames) } : x)) };
    expect(jumps(reveal)).toContain(2);
  });
  it('끝에 어두워지는 장면은 다음 장면과의 경계에서 어두운 쪽 값으로 비교한다', () => {
    const mid = scene(s0, 1);
    const fade = { ...s0, scenes: s0.scenes.map((x) => (x.id === mid.id ? { ...x, lightKeys: [{ frame: 0, intensity: 1, azimuthDeg: 35 }, { frame: x.durationFrames - 1, intensity: 0.1, azimuthDeg: 35 }] } : x)) };
    expect(jumps(fade)).toContain(3);
  });
});

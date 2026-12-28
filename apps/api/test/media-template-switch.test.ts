// Media Lab v2 · 템플릿 바꾸기 (MLQ02, 순수): 사람이 고른 배경은 남고, 템플릿 배경은 새 템플릿 것으로. 글자색은 배경에 맞춘다
import { describe, expect, it } from 'vitest';
import { setBackground } from '../src/lib/media-quick';
import {
  addClip, addTrack, applyTemplate, buildProjectFromTemplate, commit, createClip, createHistory, emptySnapshot, sortedScenes, undo, updateClip, updateScene, validateSnapshot,
  type OpResult, type ProjectSnapshot,
} from '../src/lib/media-scene';

const take = (r: OpResult): ProjectSnapshot => { if (!r.ok) throw new Error(`op failed: ${r.reason}`); return r.snapshot; };
// 단계 없는 모델의 조립 장면은 기본이 외관 몽타주(장면 수가 바뀐다) — 배경 규칙만 보려고 "Build the model first"를 켠다(장면 셋). 밝은 템플릿은 Build Story(studio_light · 장면 셋), 어두운 것은 쇼케이스(studio_dark)
const cinematic = () => buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm1', title: 'Moon base', creator: 'Mira', buildFirst: true }).snapshot;
const LIGHT = 'build-story' as const;
const LIGHT_BG = 'studio_light'; // LIGHT의 배경
const bgs = (s: ProjectSnapshot) => sortedScenes(s.scenes).map((sc) => sc.environment.background);
const colors = (s: ProjectSnapshot) => Object.fromEntries(s.tracks.flatMap((t) => t.clips).filter((c) => c.textStyle).map((c) => [c.id, c.textStyle!.color]));
const valid = (s: ProjectSnapshot) => { const v = validateSnapshot(s); if (!v.ok) throw new Error(JSON.stringify(v.issues.slice(0, 3))); };

describe('switching templates and the background', () => {
  it('a background still set by the template moves to the new template’s, and the text turns readable', () => {
    const s = cinematic();
    expect(bgs(s)).toEqual(['studio_dark', 'studio_dark', 'studio_dark']);
    const r = applyTemplate(s, LIGHT, 'keep-content');
    valid(r.snapshot);
    expect(bgs(r.snapshot)).toEqual([LIGHT_BG, LIGHT_BG, LIGHT_BG]);
    expect(r.kept).not.toContain('background');
    // 아무도 고치지 않은 템플릿 글자는 새 템플릿의 자리 · 때로 (옛 장면 시간에 남으면 새 장면 위에 얹힌다)
    expect(r.reset).toEqual(['length', 'scenes', 'camera', 'model-animation', 'transitions', 'background', 'text']); // Build Story는 길이를 스스로 정해 길이도 새로 맞춘다
    expect(r.kept).not.toContain('text');
    const fresh = buildProjectFromTemplate(LIGHT, { aspect: '9:16', hasModel: true, modelAssetId: 'm1', title: 'Moon base', creator: 'Mira' }).snapshot;
    const timing = (x: ProjectSnapshot) => x.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips.map((c) => [t.id, c.id, c.text?.binding, c.startFrame, c.durationFrames, c.box]));
    expect(timing(r.snapshot)).toEqual(timing(fresh));
    // 흰 글자가 밝은 배경에 남지 않는다
    expect(new Set(Object.values(colors(r.snapshot)))).toEqual(new Set(['#161616']));
  });

  it('keeps a background the person picked in Quick Create, on every scene', () => {
    const s = take(setBackground(cinematic(), 'sky'));
    const r = applyTemplate(s, LIGHT, 'keep-content');
    valid(r.snapshot);
    expect(bgs(r.snapshot)).toEqual(['sky', 'sky', 'sky']);
    expect(r.kept).toEqual(['assets', 'background', 'work-info', 'aspect']); // Build Story는 길이를 스스로 정해 길이는 남지 않는다
    expect(r.reset).toEqual(['length', 'scenes', 'camera', 'model-animation', 'transitions', 'text']);
    // 밝은 배경이 남았으니 글자는 검정 그대로
    expect(Object.values(colors(r.snapshot)).every((c) => c === '#161616')).toBe(true);
    // 다시 바꿔도 그 배경 — 새 템플릿(어두운 쇼케이스)의 배경과 비교한다
    const again = applyTemplate(r.snapshot, 'cinematic-reveal', 'keep-content');
    expect(bgs(again.snapshot)).toEqual(['sky', 'sky', 'sky']);
    expect(Object.values(colors(again.snapshot)).every((c) => c === '#161616')).toBe(true);
    expect(again.kept).toContain('background');
  });

  it('keeps a kept dark background readable when the new template is light, and the other way round', () => {
    const dark = take(setBackground(cinematic(), 'brick_red'));
    expect(Object.values(colors(dark)).every((c) => c === '#ffffff')).toBe(true);
    const toLight = applyTemplate(dark, LIGHT, 'keep-content');
    expect(bgs(toLight.snapshot)).toEqual(['brick_red', 'brick_red', 'brick_red']);
    expect(Object.values(colors(toLight.snapshot)).every((c) => c === '#ffffff')).toBe(true);

    const light = buildProjectFromTemplate(LIGHT, { aspect: '1:1', hasModel: true, title: 'Moon base' }).snapshot;
    const mine = take(setBackground(light, 'sunny'));
    const toDark = applyTemplate(mine, 'cinematic-reveal', 'keep-content');
    expect(new Set(bgs(toDark.snapshot))).toEqual(new Set(['sunny'])); // 단계 없는 모델은 조립 자리가 짧은 컷 여럿
    expect(Object.values(colors(toDark.snapshot)).every((c) => c === '#161616')).toBe(true);
  });

  it('leaves a text colour the person picked alone', () => {
    const s = take(updateClip(cinematic(), 'text-title-1', { textStyle: { size: 72, weight: 700, color: '#ffcc00', align: 'left' } }));
    const r = applyTemplate(s, LIGHT, 'keep-content');
    // 새 템플릿의 첫 제목이 사람이 고른 색을, 둘째 제목이 템플릿 색(밝은 배경에 맞춘 검정)을 이어받는다
    expect(colors(r.snapshot)['text-title-1']).toBe('#ffcc00');
    expect(colors(r.snapshot)['text-title-2']).toBe('#161616');
  });

  it('keeps only the scenes the person changed in a multi-scene project, and matches each text to its scene', () => {
    // 편집기 Scene 패널에서 두 번째 장면만 밝게
    const s = take(updateScene(cinematic(), 'scene-2', { environment: { ...cinematic().scenes[1]!.environment, background: 'brick_red' } }));
    const r = applyTemplate(s, LIGHT, 'keep-content');
    valid(r.snapshot);
    expect(bgs(r.snapshot)).toEqual([LIGHT_BG, 'brick_red', LIGHT_BG]);
    expect(r.kept).toContain('background');
    expect(r.reset).not.toContain('background');
    // 둘째 장면(어두운 벽돌색)에서 시작하는 글자는 흰색, 나머지(밝은 종이)는 검정
    const [, second] = sortedScenes(r.snapshot.scenes);
    const t = addTrack(r.snapshot, 'text', 'Mine');
    const withText = take(addClip(take(t), t.trackId!, createClip({ id: 'mine-1', type: 'text', startFrame: second!.startFrame + 1, durationFrames: 10, text: { binding: 'custom', content: 'Hi' }, textStyle: { size: 40, weight: 500, color: '#161616', align: 'left' } })));
    const back = applyTemplate(withText, LIGHT, 'keep-content');
    expect(bgs(back.snapshot)).toEqual([LIGHT_BG, 'brick_red', LIGHT_BG]);
    expect(colors(back.snapshot)['mine-1']).toBe('#ffffff');
    expect(colors(back.snapshot)['text-title-1']).toBe('#161616');
  });

  it('uses the last scene’s choice when the new template has more scenes than before', () => {
    const s = cinematic();
    const two = { ...s, scenes: s.scenes.slice(0, 2), durationFrames: s.scenes[1]!.startFrame + s.scenes[1]!.durationFrames, tracks: [] };
    valid(two);
    const withSky = take(updateScene(two, 'scene-2', { environment: { ...two.scenes[1]!.environment, background: 'sky' } }));
    const r = applyTemplate(withSky, LIGHT, 'keep-content');
    expect(bgs(r.snapshot)).toEqual([LIGHT_BG, 'sky', 'sky']);
  });

  it('treats any background as the person’s when the project has no template or one we do not know', () => {
    const blank = emptySnapshot({ aspect: '16:9', seconds: 10 });
    expect(bgs(blank)).toEqual(['studio_dark']);
    const r = applyTemplate(blank, LIGHT, 'keep-content');
    valid(r.snapshot);
    expect(bgs(r.snapshot)).toEqual(['studio_dark', 'studio_dark', 'studio_dark']);
    expect(r.kept).toContain('background');
    expect(r.reset).not.toContain('background');

    const unknown = applyTemplate({ ...cinematic(), templateSlug: 'retired-template' }, LIGHT, 'keep-content');
    expect(bgs(unknown.snapshot)).toEqual(['studio_dark', 'studio_dark', 'studio_dark']);
    expect(Object.values(colors(unknown.snapshot)).every((c) => c === '#ffffff')).toBe(true);
    expect(unknown.kept).toContain('background');
  });

  it('one Undo puts back everything from before the switch, the person’s background included', () => {
    const before = take(setBackground(cinematic(), 'warm_paper'));
    let h = createHistory(before);
    h = commit(h, applyTemplate(before, LIGHT, 'keep-content').snapshot);
    expect(h.present.templateSlug).toBe(LIGHT);
    h = undo(h);
    expect(h.present).toBe(before);
    expect(bgs(h.present)).toEqual(['warm_paper', 'warm_paper', 'warm_paper']);
    expect(h.present.templateSlug).toBe('cinematic-reveal');
  });
});

describe('switching templates with two lines of your own on the ending track', () => {
  it('shares the new ending between them in order, so the project still saves', () => {
    const base = cinematic();
    const last = sortedScenes(base.scenes).at(-1)!;
    const half = Math.floor(last.durationFrames / 2);
    let s = { ...base, tracks: base.tracks.map((t) => (t.id === 'track-text-cta' ? { ...t, clips: [] } : t)) };
    for (const [id, content, startFrame] of [['mine-b', 'Then follow me', last.startFrame + half], ['mine-a', 'Get the guide', last.startFrame]] as const) {
      s = take(addClip(s, 'track-text-cta', createClip({ id, type: 'text', startFrame, durationFrames: half, box: { x: 0.1, y: 0.7, w: 0.8, h: 0.1 }, text: { binding: 'custom', content } })));
    }
    valid(s);
    const r = applyTemplate(s, LIGHT, 'keep-content');
    valid(r.snapshot);
    const [a, b] = r.snapshot.tracks.find((t) => t.id === 'track-text-cta')!.clips.slice().sort((x, y) => x.startFrame - y.startFrame);
    expect([a!.text!.content, b!.text!.content]).toEqual(['Get the guide', 'Then follow me']);
    expect(b!.startFrame).toBe(a!.startFrame + a!.durationFrames);
    const end = sortedScenes(r.snapshot.scenes).at(-1)!;
    expect(b!.startFrame + b!.durationFrames).toBe(end.startFrame + end.durationFrames);
  });
});

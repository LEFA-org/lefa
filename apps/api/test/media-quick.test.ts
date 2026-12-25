// Media Lab v2 · Quick Create 편집 (순수, DB 없음): 작품 정보 · 배경 · 비율 · 길이 · 글자 켜기/끄기 · 음원 · 템플릿 바꾸기 · 자동 저장 판단
import { describe, expect, it } from 'vitest';
import {
  afterSave, assemblyStep, backgroundOf, lengthSeconds, musicOf, previewTemplateSwitch, setAspect, setBackground, setLength, setMusic, setShown, setWork, shownBindings, takeLatest,
} from '../src/lib/media-quick';
import {
  buildProjectFromTemplate, commit, createHistory, evaluate, isDirty, safeZoneEdges, undo, validateSnapshot, type OpResult, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { gridModel } from './media-scene-fixture';

const base = () => buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm1', photos: ['p1'], title: 'Steampunk Elephant', creator: 'FOXduFutur', partCount: 812, buildFirst: true }).snapshot; // 보여주기용 조립(장면 셋) — 단계 없는 모델의 기본은 외관 몽타주 (영상 연출 3.5)
const take = (r: OpResult): ProjectSnapshot => { if (!r.ok) throw new Error(`op failed: ${r.reason}`); return r.snapshot; };
const valid = (s: ProjectSnapshot) => { const v = validateSnapshot(s); if (!v.ok) throw new Error(JSON.stringify(v.issues.slice(0, 3))); return v; };
const textAt = (s: ProjectSnapshot, frame: number) => evaluate(s, frame)!.overlays.map((o) => o.text);

describe('media quick create edits', () => {
  it('changes the work name and creator everywhere the text is bound', () => {
    const s = take(setWork(base(), { title: '  Moon   base ', creator: '' }));
    expect(s.work.title).toBe('Moon base ');
    expect(s.work.creator).toBeNull();
    valid(s);
    const last = s.durationFrames - 1;
    expect(textAt(s, last)).toContain('Moon base');
    expect(textAt(s, last).some((t) => t?.startsWith('by '))).toBe(false); // 비운 창작자 이름은 숨는다
  });

  it('sets one background on every scene and keeps template text readable', () => {
    const s = take(setBackground(base(), 'studio_light'));
    expect(s.scenes.every((sc) => sc.environment.background === 'studio_light')).toBe(true);
    expect(backgroundOf(s)).toBe('studio_light');
    const colors = s.tracks.flatMap((t) => t.clips.map((c) => c.textStyle?.color));
    expect(new Set(colors)).toEqual(new Set(['#161616']));
    valid(s);
  });

  it('moves text into the new safe zone when the aspect changes', () => {
    const s = take(setAspect(base(), '16:9'));
    expect(s.aspect).toBe('16:9');
    for (const t of s.tracks) for (const c of t.clips) expect(safeZoneEdges('16:9', c.box!)).toEqual([]);
    expect(valid(s).warnings.filter((w) => w.code === 'safe-zone')).toEqual([]);
  });

  it('stretches scenes and clips to a new length and keeps the rules', () => {
    const before = base();
    for (const sec of [10, 30, 20]) {
      const s = take(setLength(before, sec));
      expect(lengthSeconds(s)).toBe(sec);
      expect(s.durationFrames).toBe(sec * s.fps);
      valid(s);
      // 장면 비율은 거의 그대로 (쇼케이스 2 : 7 : 5 — 짧으면 글자 장면이 2초를 지킨다)
      const d = s.scenes.map((sc) => sc.durationFrames / s.durationFrames);
      expect(Math.abs(d[1]! - 7 / 14)).toBeLessThan(0.07); expect(Math.abs(d[2]! - 5 / 14)).toBeLessThan(0.07); // 10초에서는 글자 장면 둘이 2초를 지켜 Build가 0.44까지
      // 제목은 여전히 마지막 장면에 나온다
      expect(textAt(s, s.durationFrames - 1)).toContain('Steampunk Elephant');
    }
    expect(setLength(before, 900).ok).toBe(false);
    expect(setLength(before, 1)).toEqual({ ok: false, reason: 'too-short' });
  });

  it('turns work info text off and on again', () => {
    let s = base();
    // 쇼케이스는 마지막 장면에 부품 수를 둔다 (옛 Satisfying Build의 끝 — 템플릿 통합 S2)
    expect(shownBindings(s)).toEqual({ title: true, creator: true, 'part-count': true, dimensions: false });
    s = take(setShown(s, 'part-count', false));
    expect(textAt(s, s.durationFrames - 1)).not.toContain('812 parts');
    s = take(setShown(s, 'creator', false));
    expect(shownBindings(s).creator).toBe(false);
    expect(textAt(s, s.durationFrames - 1).some((t) => t?.startsWith('by '))).toBe(false);
    s = take(setShown(s, 'creator', true));
    expect(textAt(s, s.durationFrames - 1)).toContain('by FOXduFutur');
    s = take(setShown(s, 'part-count', true));
    expect(textAt(s, s.durationFrames - 1)).toContain('812 parts');
    // 크기는 값이 없어 켜도 나오지 않는다 (지어내지 않는다)
    s = take(setShown(s, 'dimensions', true));
    expect(shownBindings(s).dimensions).toBe(true);
    expect(textAt(s, s.durationFrames - 1).some((t) => t?.includes('×'))).toBe(false);
    valid(s);
    expect(setShown(s, 'title', true)).toEqual({ ok: true, snapshot: s }); // 이미 켜져 있으면 그대로
  });

  it('adds and removes one music clip for the whole video', () => {
    let s = take(setMusic(base(), 'a1'));
    expect(musicOf(s)).toBe('a1');
    expect(s.assets).toContainEqual({ id: 'a1', kind: 'audio' });
    expect(evaluate(s, s.durationFrames - 1)!.audio[0]?.assetId).toBe('a1');
    valid(s);
    s = take(setMusic(s, null));
    expect(musicOf(s)).toBeNull();
    expect(setMusic(base(), 'p1').ok).toBe(false); // 사진은 음원이 아니다
  });

  it('switching templates keeps text, music and work info and resets scenes', () => {
    let s = take(setWork(base(), { title: 'My own title' }));
    s = take(setMusic(s, 'a1'));
    s = take(setLength(s, 30));
    const r = previewTemplateSwitch(s, 'hero-reveal');
    expect(r.snapshot.templateSlug).toBe('hero-reveal');
    expect(r.snapshot.scenes.map((sc) => sc.name)).toEqual(['Hero', 'Silhouette', 'Other side', 'Ending']);
    expect(r.snapshot.work.title).toBe('My own title');
    expect(musicOf(r.snapshot)).toBe('a1');
    expect(r.snapshot.durationFrames).toBe(s.durationFrames);
    // 고치지 않은 템플릿 글자는 새 템플릿의 자리 · 때로 (길이를 바꾼 뒤에도 알아본다), 글자색은 새 밝은 배경에 맞춘다. 음원은 그대로
    const timing = (x: ProjectSnapshot) => x.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips.map((c) => [c.text?.binding, c.startFrame, c.durationFrames, c.box]));
    const fresh = previewTemplateSwitch(take(setLength(base(), 30)), 'hero-reveal').snapshot;
    expect(timing(r.snapshot)).toEqual(timing(fresh));
    expect(r.snapshot.tracks.find((t) => t.type === 'audio')).toEqual(s.tracks.find((t) => t.type === 'audio'));
    expect(r.snapshot.tracks.flatMap((t) => t.clips).filter((c) => c.type === 'text').every((c) => c.textStyle!.color === '#ffffff')).toBe(true); // 어두운 배경 위 흰 글자
    // 밝은 배경의 템플릿으로 바꾸면 글자색이 그 배경에 맞춰 어두워진다 (Build Story는 밝은 배경 · 길이는 템플릿이 정한다)
    const light = previewTemplateSwitch(s, 'build-story').snapshot;
    expect(backgroundOf(light)).toBe('studio_light');
    expect(light.tracks.flatMap((t) => t.clips).filter((c) => c.type === 'text').every((c) => c.textStyle!.color === '#161616')).toBe(true);
    expect(r.kept).toEqual(expect.arrayContaining(['music', 'assets', 'work-info']));
    expect(r.reset).toEqual(expect.arrayContaining(['scenes', 'camera', 'background', 'text']));
    valid(r.snapshot);
  });
});

describe('media quick preview assembly', () => {
  it('maps placed bricks to the build step the viewer can show', () => {
    const model = gridModel(); // 3층, 층마다 한 단계 (16개씩)
    const s = buildProjectFromTemplate('cinematic-reveal', { aspect: '1:1', hasModel: true, modelAssetId: 'm', hasBuildSteps: true }).snapshot;
    const build = s.scenes[1]!; const steps = model.instances.map((i) => i.step);
    const at = (local: number) => assemblyStep(steps, evaluate(s, build.startFrame + local, { models: { m: model } })!.model);
    expect(at(0)).toBe(1); // 첫 부품이 내려오기 시작: 1단계까지
    const mid = at(Math.round(build.durationFrames * 0.5));
    expect(mid).toBeGreaterThanOrEqual(1); expect(mid).toBeLessThanOrEqual(3);
    expect(at(build.durationFrames - 1)).toBeNull(); // 끝: 완성 모습
    expect(assemblyStep(model.instances.map(() => null), evaluate(s, build.startFrame + 5, { models: { m: model } })!.model)).toBeNull(); // 단계 정보 없음
    expect(assemblyStep(steps, null)).toBeNull();
  });
});

describe('media quick autosave', () => {
  const start = () => createHistory(base(), 3);
  it('marks what was sent as saved and keeps later edits dirty', () => {
    let h = commit(start(), take(setBackground(base(), 'warm_paper')));
    const sent = h.present;
    h = commit(h, take(setWork(h.present, { title: 'Later' })));
    const r = afterSave(h, sent, { ok: true, revision: 4 });
    expect(r.state).toBe('saved');
    expect(r.history.baseRevision).toBe(4);
    expect(isDirty(r.history)).toBe(true);
    const r2 = afterSave(r.history, r.history.present, { ok: true, revision: 5 });
    expect(isDirty(r2.history)).toBe(false);
    // 저장 뒤에도 되돌릴 수 있다
    expect(undo(r2.history).present).toBe(sent);
  });

  it('reports a conflict instead of overwriting, and loads the latest on request', () => {
    const h = commit(start(), take(setBackground(base(), 'warm_paper')));
    const remote = take(setWork(base(), { title: 'Edited elsewhere' }));
    const r = afterSave(h, h.present, { ok: false, code: 'conflict', current: { revision: 7, snapshot: remote } });
    expect(r.state).toBe('conflict');
    expect(r.history).toBe(h);
    const l = takeLatest(r.history, r.latest!);
    expect(l.present.work.title).toBe('Edited elsewhere');
    expect(l.baseRevision).toBe(7);
    expect(isDirty(l)).toBe(false);
  });

  it('takes the new revision when the server has the same content (a rename elsewhere)', () => {
    const h = commit(start(), take(setBackground(base(), 'warm_paper')));
    const same = JSON.parse(JSON.stringify(h.present)) as ProjectSnapshot;
    const r = afterSave(h, h.present, { ok: false, code: 'conflict', current: { revision: 9, snapshot: same } });
    expect(r.state).toBe('saved');
    expect(r.history.baseRevision).toBe(9);
    expect(r.history.present).toBe(h.present);
  });

  it('treats other failures as not saved', () => {
    const h = commit(start(), take(setBackground(base(), 'warm_paper')));
    expect(afterSave(h, h.present, { ok: false, code: 'invalid' }).state).toBe('error');
  });

  it('a rate-limited save keeps the edit unsaved and keeps saving (no error, nothing lost)', () => {
    const h = commit(start(), take(setBackground(base(), 'warm_paper')));
    const r = afterSave(h, h.present, { ok: false, code: 'rate_limited' });
    expect(r).toEqual({ history: h, state: 'saving', latest: null });
    expect(r.history.present).not.toBe(r.history.saved); // 아직 dirty — 다음 저장이 다시 보낸다
  });
});

// Media Lab v2 · 스냅샷 v2 (W2-3, DB 없음): v1 → v2 판 올리기(값을 잃지 않는다 · 멱등), 비율별 글자 · 요소 자리(Clip.boxes)의 검증 ·
// 평가(따로 둔 자리 → 없으면 reflow) · 고치기(setAspectBox) · 나누기 · fps 바꾸기 · Quick Create의 비율 바꾸기에서 따로 둔 자리 지키기
import { describe, expect, it } from 'vitest';
import { setAspect } from '../src/lib/media-quick';
import {
  MEDIA_TEMPLATES, SCENE_SCHEMA_VERSION, addElement, buildProjectFromTemplate, emptySnapshot, evaluate, migrateSnapshot, remapFps, safeZoneRect, splitClip, updateClip, validateSnapshot,
  type Box, type Clip, type MediaAspect, type OpResult, type ProjectSnapshot,
} from '../src/lib/media-scene';
import { addTextPreset } from '../src/lib/media-scene/text-edit';
import { aspectBoxOf, hasAspectBox, mapBox, reflowSnapshot, reflowTextBoxes, setAspectBox } from '../src/lib/media-scene/reflow';
import { checkInput } from '../src/lib/media-export/from-snapshot';

const ASPECTS: MediaAspect[] = ['9:16', '4:5', '1:1', '16:9'];
const take = (r: OpResult): ProjectSnapshot => { if (!r.ok) throw new Error(`op failed: ${r.reason}`); return r.snapshot; };
const base = (aspect: MediaAspect = '9:16') => buildProjectFromTemplate('cinematic-reveal', { aspect, hasModel: true, modelAssetId: 'm1', photos: ['p1'], title: 'Steampunk Elephant', creator: 'FOXduFutur', partCount: 812 }).snapshot;
const textClips = (s: ProjectSnapshot) => s.tracks.filter((t) => t.type === 'text').flatMap((t) => t.clips);
const clipOf = (s: ProjectSnapshot, id: string) => s.tracks.flatMap((t) => t.clips).find((c) => c.id === id)!;
/** 지금 판의 스냅샷 → 그 시절 저장본 모양 (v1: boxes가 없고 판이 1) */
const asV1 = (s: ProjectSnapshot) => JSON.parse(JSON.stringify({ ...s, schemaVersion: 1, tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.map(({ boxes: _b, ...c }) => c) })) }));
const deepFreeze = <T>(x: T): T => { if (x && typeof x === 'object') { Object.values(x).forEach(deepFreeze); Object.freeze(x); } return x; };
const errors = (x: unknown) => { const v = validateSnapshot(x); return v.ok ? [] : v.issues.filter((i) => i.severity === 'error').map((i) => i.code); };
/** 템플릿 · 빈 프로젝트 · 사진만 · 영상만 — 테스트와 E2E가 쓰는 처음 모습 (initialSnapshot도 이 둘로 만든다) */
const fixtures = (): [string, ProjectSnapshot][] => [
  ...MEDIA_TEMPLATES.flatMap((t) => ASPECTS.map((a) => [`${t.slug} ${a}`, buildProjectFromTemplate(t.slug, { aspect: a, hasModel: true, modelAssetId: 'm1', photos: ['p1', 'p2'], logoAssetId: 'logo', musicAssetId: 'a1', title: 'Car', creator: 'Mira', partCount: 61 }).snapshot] as [string, ProjectSnapshot])),
  ...MEDIA_TEMPLATES.map((t) => [`${t.slug} photos only`, buildProjectFromTemplate(t.slug, { aspect: '1:1', hasModel: false, photos: ['p1'], videos: ['v1'], title: null, creator: null, partCount: null }).snapshot] as [string, ProjectSnapshot]),
  ['empty', emptySnapshot({ aspect: '16:9', seconds: 5, work: { title: 'Blank' } })],
];

describe('migrateSnapshot (v1 → v2)', () => {
  it('the current version is 2 and every v1 fixture comes up to it without losing or changing a value', () => {
    expect(SCENE_SCHEMA_VERSION).toBe(2);
    for (const [name, s] of fixtures()) {
      const v1 = deepFreeze(asV1(s));
      const up = migrateSnapshot(v1) as ProjectSnapshot;
      expect(up, name).not.toBe(v1);
      expect(up, name).toEqual({ ...v1, schemaVersion: 2 });
      // 같은 값 그대로 — 판 번호만 다르다
      expect(JSON.stringify({ ...up, schemaVersion: 1 }), name).toBe(JSON.stringify(v1));
      // 멱등: 지금 판은 같은 객체
      expect(migrateSnapshot(up), name).toBe(up);
      // 검증은 두 판을 다 받고, 지금 판으로 돌려준다
      const v = validateSnapshot(v1);
      expect(v.ok ? v.snapshot.schemaVersion : v.issues, name).toBe(2);
      expect(v.ok && v.snapshot, name).toEqual(up);
      expect(validateSnapshot(up).ok, name).toBe(true);
      // 평가는 판과 상관없이 같은 그림
      for (const f of [0, Math.floor(s.durationFrames / 2), s.durationFrames - 1]) expect(evaluate(up, f), `${name} @${f}`).toEqual(evaluate(s, f));
    }
  });

  it('leaves what it does not know alone, and validation still refuses unknown versions', () => {
    for (const x of [null, undefined, 3, 'snapshot', [1, 2], { schemaVersion: 3 }, { schemaVersion: '1' }]) expect(migrateSnapshot(x)).toBe(x);
    expect(errors({ ...base(), schemaVersion: 3 })).toContain('type');
    expect(errors({ ...base(), schemaVersion: 0 })).toContain('type');
    expect(validateSnapshot({ ...asV1(base()), schemaVersion: 1 }).ok).toBe(true);
  });
});

describe('a place per shape (Clip.boxes)', () => {
  const s0 = base('9:16');
  const title = textClips(s0)[0]!;
  const square: Box = { x: 0.2, y: 0.2, w: 0.5, h: 0.08 };

  it('is validated: known shapes, sane boxes, only on text and elements, never the project shape itself', () => {
    const put = (boxes: unknown, id = title.id) => ({ ...s0, tracks: s0.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === id ? { ...c, boxes } : c)) })) });
    expect(errors(put({ '1:1': square }))).toEqual([]);
    expect(errors(put({ '2:1': square }))).toContain('type');
    expect(errors(put({ '1:1': { ...square, w: 'wide' } }))).toContain('type');
    expect(errors(put([square]))).toContain('type');
    expect(errors(put({ '9:16': square }))).toContain('aspect-box');
    const audio = s0.tracks.find((t) => t.type === 'audio')?.clips[0];
    if (audio) expect(errors(put({ '1:1': square }, audio.id))).toContain('aspect-box');
    // 그 비율의 안전영역 밖이면 경고 (막지는 않는다)
    const v = validateSnapshot(put({ '16:9': { x: 0, y: 0, w: 0.3, h: 0.1 } }));
    expect(v.ok && v.warnings.some((w) => w.code === 'safe-zone' && w.path.endsWith('boxes.16:9'))).toBe(true);
  });

  it('setAspectBox stores a place for another shape, edits the base box for the project shape, and clears with null', () => {
    const a = take(setAspectBox(s0, title.id, '1:1', square));
    expect(clipOf(a, title.id).boxes).toEqual({ '1:1': square });
    expect(clipOf(a, title.id).box).toEqual(title.box); // 9:16 자리는 그대로
    expect(hasAspectBox(clipOf(a, title.id), '1:1')).toBe(true);
    expect(validateSnapshot(JSON.parse(JSON.stringify(a))).ok).toBe(true);
    const b = take(setAspectBox(a, title.id, '16:9', { x: 0.1, y: 0.1, w: 0.4, h: 0.1 }));
    expect(Object.keys(clipOf(b, title.id).boxes!).sort()).toEqual(['16:9', '1:1']);
    const base9 = take(setAspectBox(b, title.id, '9:16', { ...title.box!, y: 0.3 }));
    expect(clipOf(base9, title.id).box!.y).toBe(0.3);
    expect(clipOf(base9, title.id).boxes).toEqual(clipOf(b, title.id).boxes);
    // Reset for this shape
    const c = take(setAspectBox(b, title.id, '1:1', null));
    expect(clipOf(c, title.id).boxes).toEqual({ '16:9': { x: 0.1, y: 0.1, w: 0.4, h: 0.1 } });
    const d = take(setAspectBox(c, title.id, '16:9', null));
    expect('boxes' in clipOf(d, title.id)).toBe(false);
    expect(setAspectBox(d, title.id, '16:9', null)).toEqual({ ok: true, snapshot: d }); // 없는 것을 지우면 그대로
    expect(setAspectBox(s0, title.id, '9:16', null)).toMatchObject({ ok: false, reason: 'out-of-range' });
    expect(setAspectBox(s0, 'nope', '1:1', square)).toMatchObject({ ok: false, reason: 'not-found' });
    const locked = take(updateClip(s0, title.id, { locked: true }));
    expect(setAspectBox(locked, title.id, '1:1', square)).toMatchObject({ ok: false, reason: 'locked' });
    const audio = s0.tracks.find((t) => t.type === 'audio')?.clips[0];
    if (audio) expect(setAspectBox(s0, audio.id, '1:1', square)).toMatchObject({ ok: false, reason: 'out-of-range' });
  });

  it('evaluate on a shape uses its own place, and reflows the base box for shapes without one — preview, export and checks see the same', () => {
    const s = take(setAspectBox(s0, title.id, '1:1', square));
    const frame = title.startFrame + 1;
    const at = (snap: ProjectSnapshot, a: MediaAspect) => evaluate(reflowSnapshot(snap, a), frame)!.overlays.find((o) => o.clipId === title.id)!.box;
    expect(at(s, '1:1')).toEqual(square);
    // 따로 둔 자리가 없는 비율: 예전과 같은 reflow (따로 둔 것이 없는 스냅샷과 같은 자리)
    expect(at(s, '16:9')).toEqual(at(s0, '16:9'));
    expect(at(s, '4:5')).toEqual(at(s0, '4:5'));
    expect(at(s, '9:16')).toEqual(title.box);
    expect(at(s, '1:1')).not.toEqual(at(s0, '1:1'));
    expect(aspectBoxOf(s, title.id, '1:1')).toEqual(square);
    expect(aspectBoxOf(s, title.id, '16:9')).toEqual(at(s0, '16:9'));
    expect(aspectBoxOf(s, 'nope', '16:9')).toBeNull();
    // 내보내기 점검(checkInput)도 같은 자리에서 안전영역을 본다
    const check = checkInput(s, { aspect: '1:1', assets: [], requested: { kind: 'video', format: 'mp4', quality: '1080p', fps: 30 }, rightsConfirmed: true, capability: null, model: null, usage: null } as never);
    expect(check.text.find((x) => x.id === title.id)!.box).toEqual({ x: square.x, y: square.y, width: square.w, height: square.h });
  });

  it('reflow leaves out texts that have their own place, so the others are placed as before', () => {
    const s = take(setAspectBox(s0, title.id, '16:9', square));
    const others = textClips(s0).filter((c) => c.box && c.id !== title.id);
    const alone = reflowTextBoxes(others.map((c) => ({ id: c.id, box: c.box!, size: c.textStyle?.size ?? 48, startFrame: c.startFrame, durationFrames: c.durationFrames })), '9:16', '16:9');
    const view = reflowSnapshot(s, '16:9');
    others.forEach((c, i) => expect(clipOf(view, c.id).box).toEqual(alone[i]));
  });

  it('elements get their own place per shape too, otherwise the same relative spot in the safe zone', () => {
    const r = addElement(s0, { shape: 'rect', position: 'bottom-left', size: 0.3 }); const s1 = take(r); const id = (r as { clipId: string }).clipId;
    const el = clipOf(s1, id);
    expect(clipOf(reflowSnapshot(s1, '16:9'), id).box).toEqual(mapBox(el.box!, '9:16', '16:9'));
    const z = safeZoneRect('16:9'); const mine: Box = { x: z.x, y: z.y, w: 0.1, h: 0.1 };
    const s2 = take(setAspectBox(s1, id, '16:9', mine));
    expect(clipOf(reflowSnapshot(s2, '16:9'), id).box).toEqual(mine);
    expect(evaluate(reflowSnapshot(s2, '16:9'), 0)!.overlays.find((o) => o.clipId === id)!.box).toEqual(mine);
  });

  it('Quick Create’s aspect switch promotes the place a person set for the new shape and keeps the others', () => {
    const s = take(setAspectBox(take(setAspectBox(s0, title.id, '1:1', square)), title.id, '16:9', { x: 0.1, y: 0.1, w: 0.4, h: 0.1 }));
    const sq = take(setAspect(s, '1:1'));
    expect(sq.aspect).toBe('1:1');
    expect(clipOf(sq, title.id).box).toEqual(square);
    expect(clipOf(sq, title.id).boxes).toEqual({ '16:9': { x: 0.1, y: 0.1, w: 0.4, h: 0.1 } });
    expect(validateSnapshot(JSON.parse(JSON.stringify(sq))).ok).toBe(true);
    // 따로 둔 자리가 없는 글자는 예전처럼 다시 놓인다
    for (const c of textClips(s0).filter((x) => x.id !== title.id && x.box)) expect(clipOf(sq, c.id).box).toEqual(clipOf(reflowSnapshot(s0, '1:1'), c.id).box);
    expect(reflowSnapshot(s, '9:16')).toBe(s);
  });

  it('splitting a text keeps its places on both halves; changing fps keeps them; new texts start without any', () => {
    const s = take(setAspectBox(s0, title.id, '1:1', square));
    const mid = title.startFrame + Math.floor(title.durationFrames / 2);
    const r = splitClip(s, title.id, mid); const sp = take(r);
    expect(clipOf(sp, title.id).boxes).toEqual({ '1:1': square });
    expect(clipOf(sp, (r as { newClipId: string }).newClipId).boxes).toEqual({ '1:1': square });
    expect(validateSnapshot(JSON.parse(JSON.stringify(sp))).ok).toBe(true);
    const f = remapFps(s, 24).snapshot;
    expect(clipOf(f, title.id).boxes).toEqual({ '1:1': square });
    const added = addTextPreset(s0, 'caption', 0);
    if (added.ok) for (const c of textClips(added.snapshot)) expect((c as Clip).boxes).toBeUndefined();
  });
});

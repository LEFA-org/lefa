// Media Lab v2 · W1B: 영상 클립 장면(fit/fill · 자르기 · 되풀이/멈춤 · 소리) · Elements(로고 · 그림 · 도형 얹기) · 템플릿의 영상 · 로고 자리 ·
// 새 파일 놓기(Quick "+") · 파일 빼기 전 확인 · 올리기 규칙 · 내보내기 확인의 영상 클립 줄 (DB 없음 — 순수 함수)
import { describe, expect, it } from 'vitest';
import { SCENE_LIMITS } from '../src/lib/media-scene/schema';
import { CATALOGS } from '../../web/src/i18n';
import { mediaW1b as koW1b } from '../../web/src/i18n/ko/media-w1b';
import { mediaW1b as jaW1b } from '../../web/src/i18n/ja/media-w1b';
import { placeNewMedia, setSceneSource, sceneSource } from '../src/lib/media-editor-scene';
import { checkInput, runExportChecks, type ExportCheckInput } from '../src/lib/media-export';
import { containRect, coverRect } from '../src/lib/media-export/render-plan';
import { ASSETS_FULL, UPLOAD_RULES, fillParams, uploadKindOf } from '../src/lib/media-project-config';
import {
  DEFAULT_MEDIA_CLIP, ELEMENT_CONFIG, addElement, applyTemplate, assetInUse, buildProjectFromTemplate, elementBox, elementOutsideSafeZone, elementPositionOf, elementSizeOf, emptySnapshot, evaluate,
  fitInSafeZone, forgetAsset, mediaClipOf, mediaSourceFrame, remapFps, removeElement, safeZoneEdges, safeZoneRect, setElementTiming, setMediaClip, sortedScenes, trimmedFrames, validateSnapshot,
  videoAudioPlan, type ProjectSnapshot,
} from '../src/lib/media-scene';

const ok = <T extends { ok: boolean }>(r: T) => { expect(r.ok).toBe(true); return (r as Extract<T, { ok: true }>); };
/** 영상 한 장면 (30 fps, 4초) */
function videoProject(clip?: Partial<ProjectSnapshot['scenes'][number]['mediaClip']>): ProjectSnapshot {
  const s = emptySnapshot({ aspect: '9:16', seconds: 4 });
  const sc = s.scenes[0]!;
  return { ...s, assets: [{ id: 'v1', kind: 'video' }], scenes: [{ ...sc, kind: 'media', assetRefs: ['v1'], cameraTrack: { ...sc.cameraTrack, preset: null }, ...(clip ? { mediaClip: { ...DEFAULT_MEDIA_CLIP, ...clip } } : {}) }] };
}

describe('video clips in media scenes', () => {
  it('old snapshots without mediaClip stay valid and use the defaults (fill, from the start, loop, muted)', () => {
    const s = videoProject();
    expect(validateSnapshot(s).ok).toBe(true);
    expect(mediaClipOf(s.scenes[0]!)).toEqual({ fit: 'fill', inFrame: 0, outFrame: null, end: 'loop', muted: true });
  });

  it('validates the clip: known fit and end, an end after the start', () => {
    expect(validateSnapshot(videoProject({ fit: 'fit', inFrame: 15, outFrame: 45, end: 'hold', muted: false })).ok).toBe(true);
    const bad = validateSnapshot(videoProject({ inFrame: 30, outFrame: 30 }));
    expect(bad.ok).toBe(false);
    expect(validateSnapshot({ ...videoProject(), scenes: [{ ...videoProject().scenes[0]!, mediaClip: { ...DEFAULT_MEDIA_CLIP, fit: 'stretch' } }] } as unknown).ok).toBe(false);
  });

  it('maps scene frames to source frames: loop starts over, hold stops on the last frame, unknown length just runs', () => {
    const loop = { ...DEFAULT_MEDIA_CLIP, inFrame: 10, outFrame: 40 }; // 30 프레임
    expect(trimmedFrames(loop)).toBe(30);
    expect([0, 29, 30, 65].map((f) => mediaSourceFrame(loop, f))).toEqual([10, 39, 10, 15]);
    const hold = { ...loop, end: 'hold' as const };
    expect([0, 29, 30, 90].map((f) => mediaSourceFrame(hold, f))).toEqual([10, 39, 39, 39]);
    // 끝을 모르면 원본 길이로, 그것도 모르면 그대로 흘러간다
    expect(mediaSourceFrame(DEFAULT_MEDIA_CLIP, 50, 45)).toBe(5);
    expect(mediaSourceFrame(DEFAULT_MEDIA_CLIP, 50)).toBe(50);
    // 자른 끝이 원본보다 길면 원본 끝까지
    expect(trimmedFrames({ ...DEFAULT_MEDIA_CLIP, outFrame: 300 }, 60)).toBe(60);
  });

  it('evaluate gives the video’s source time, fit and sound for every frame (same from any scrub position)', () => {
    const s = videoProject({ inFrame: 15, end: 'loop', fit: 'fit', muted: false });
    const at = (f: number) => evaluate(s, f, { mediaFrames: { v1: 45 } })!.media!; // 원본 1.5초
    expect(at(0)).toMatchObject({ assetId: 'v1', fit: 'fit', video: { sourceFrame: 15, seconds: 0.5, muted: false } });
    expect(at(29).video!.sourceFrame).toBe(44);
    expect(at(30).video!.sourceFrame).toBe(15); // 30 프레임을 쓰고 처음으로
    expect(at(30)).toEqual(evaluate(s, 30, { mediaFrames: { v1: 45 } })!.media);
    // 사진 장면에는 영상 상태가 없다
    const photo: ProjectSnapshot = { ...s, assets: [{ id: 'p1', kind: 'image' }], scenes: [{ ...s.scenes[0]!, assetRefs: ['p1'] }] };
    expect(evaluate(photo, 0)!.media).toMatchObject({ assetId: 'p1', fit: 'fit', video: null });
  });

  it('setMediaClip keeps the trim inside the source and refuses what can’t be', () => {
    const s = videoProject();
    const a = ok(setMediaClip(s, 'scene-1', { inFrame: 12.4, outFrame: 400 }, 90)).snapshot;
    expect(a.scenes[0]!.mediaClip).toMatchObject({ inFrame: 12, outFrame: 90 });
    expect(setMediaClip(s, 'scene-1', { inFrame: 90 }, 90)).toMatchObject({ ok: false, reason: 'out-of-range' });
    expect(setMediaClip(s, 'scene-1', { inFrame: 30, outFrame: 20 })).toMatchObject({ ok: false, reason: 'too-short' });
    expect(setMediaClip(s, 'nope', { fit: 'fit' })).toMatchObject({ ok: false, reason: 'not-found' });
    const model = emptySnapshot({ aspect: '9:16' });
    expect(setMediaClip(model, 'scene-1', { fit: 'fit' })).toMatchObject({ ok: false, reason: 'out-of-range' });
    expect(validateSnapshot(a).ok).toBe(true);
  });

  it('changing fps keeps the trim in seconds', () => {
    const s = videoProject({ inFrame: 15, outFrame: 45 });
    const r = remapFps(s, 60).snapshot;
    expect(r.scenes[0]!.mediaClip).toMatchObject({ inFrame: 30, outFrame: 90 });
    expect(validateSnapshot(r).ok).toBe(true);
  });

  it('video sound: muted clips add nothing, loops repeat the trimmed part, hold plays it once', () => {
    expect(videoAudioPlan(videoProject(), () => 10)).toEqual([]);
    const loop = videoAudioPlan(videoProject({ inFrame: 15, outFrame: 60, muted: false }), () => 10); // 1.5초씩, 장면 4초
    expect(loop.map((p) => [p.when, p.offset, p.duration])).toEqual([[0, 0.5, 1.5], [1.5, 0.5, 1.5], [3, 0.5, 1]]);
    const hold = videoAudioPlan(videoProject({ outFrame: 30, end: 'hold', muted: false }), () => 10);
    expect(hold.map((p) => [p.when, p.duration])).toEqual([[0, 1]]);
    // 길이를 모르면 장면 길이만큼 한 번
    expect(videoAudioPlan(videoProject({ muted: false }), () => null).map((p) => p.duration)).toEqual([4]);
  });

  it('Source can switch a scene to a video (no gentle zoom, trim from the start) and back', () => {
    const s = { ...videoProject({ inFrame: 20 }), assets: [{ id: 'v1', kind: 'video' as const }, { id: 'v2', kind: 'video' as const }, { id: 'p1', kind: 'image' as const }] };
    const v2 = ok(setSceneSource(s, 'scene-1', { kind: 'video', assetId: 'v2' })).snapshot;
    expect(v2.scenes[0]).toMatchObject({ kind: 'media', assetRefs: ['v2'], mediaMotion: null, mediaClip: { inFrame: 0, outFrame: null, muted: true } });
    expect(sceneSource(v2, 'scene-1')).toEqual({ kind: 'video', assetId: 'v2' });
    const p1 = ok(setSceneSource(v2, 'scene-1', { kind: 'image', assetId: 'p1' })).snapshot;
    expect(p1.scenes[0]!.mediaMotion).not.toBeNull();
    expect(sceneSource(p1, 'scene-1')).toEqual({ kind: 'image', assetId: 'p1' });
    // 종류가 다르면 거절
    expect(setSceneSource(s, 'scene-1', { kind: 'image', assetId: 'v1' }).ok).toBe(false);
  });
});

describe('templates and the starting look use videos', () => {
  it('a project with only videos gets video scenes, never an empty one', () => {
    const { snapshot: s, notes } = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: false, videos: ['v1', 'v2'] });
    expect(validateSnapshot(s).ok).toBe(true);
    expect(s.scenes.every((sc) => sc.kind === 'media' && sc.assetRefs.length === 1)).toBe(true);
    // 글자 없는 긴 장면은 4초 이하 컷으로 나뉘어 영상을 번갈아 (템플릿 점검 tp1)
    expect(sortedScenes(s.scenes).map((sc) => sc.assetRefs[0])).toEqual(['v1', 'v2', 'v1', 'v2']); // Build 7초 → 4초 이하 컷 둘 (예전 10초는 셋)
    expect(s.scenes.every((sc) => sc.mediaMotion === null)).toBe(true);
    expect(s.assets).toEqual([{ id: 'v1', kind: 'video' }, { id: 'v2', kind: 'video' }]);
    expect(notes).toContain('photo-scenes-instead-of-model');
    expect(evaluate(s, 0)!.media!.video).not.toBeNull();
  });

  it('photos and videos mixed: photos first, the cover is a photo', () => {
    const { snapshot: s } = buildProjectFromTemplate('instructions-promo-light', { aspect: '4:5', hasModel: false, photos: ['p1'], videos: ['v1'] });
    expect(validateSnapshot(s).ok).toBe(true);
    // 표지는 사진, 다음 장면은 다음 파일 (같은 사진이 두 장면 이어 나오지 않는다) — 글자 없는 긴 장면은 컷으로 나뉜다
    expect(sortedScenes(s.scenes).map((sc) => sc.assetRefs[0])).toEqual(['p1', 'v1', 'p1', 'v1', 'p1']);
    expect(sortedScenes(s.scenes).filter((sc) => sc.assetRefs[0] === 'v1').every((sc) => sc.mediaMotion === null)).toBe(true);
  });

  it('a logo goes on the last scene, top right, inside the safe zone, and stays when the template changes', () => {
    for (const aspect of ['9:16', '16:9', '1:1', '4:5'] as const) {
      const { snapshot: s } = buildProjectFromTemplate('instructions-promo-light', { aspect, hasModel: true, modelAssetId: 'm', logoAssetId: 'logo' });
      expect(validateSnapshot(s).ok).toBe(true);
      const track = s.tracks.find((t) => t.type === 'overlay')!;
      const last = sortedScenes(s.scenes).at(-1)!;
      expect(track.clips[0]).toMatchObject({ assetId: 'logo', startFrame: last.startFrame, durationFrames: last.durationFrames });
      expect(safeZoneEdges(aspect, track.clips[0]!.box!)).toEqual([]);
      expect(s.assets).toContainEqual({ id: 'logo', kind: 'image' });
      // 장면에는 쓰지 않는다 — 템플릿을 바꿔도 로고 그림이 사진 장면이 되지 않는다
      expect(s.scenes.some((sc) => sc.assetRefs.includes('logo'))).toBe(false);
      const switched = applyTemplate(s, 'cinematic-reveal', 'keep-content').snapshot;
      expect(switched.tracks.find((t) => t.type === 'overlay')!.clips[0]!.assetId).toBe('logo');
      expect(switched.scenes.some((sc) => sc.assetRefs.includes('logo'))).toBe(false);
    }
    // 사진만 있는 프로젝트에서도 로고는 장면이 되지 않는다
    const photos = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: false, photos: ['p1'], logoAssetId: 'logo' }).snapshot;
    expect(applyTemplate(photos, 'hero-reveal', 'keep-content').snapshot.scenes.flatMap((sc) => sc.assetRefs)).not.toContain('logo');
  });
});

describe('Elements: logo, image and shape overlays', () => {
  const base = () => emptySnapshot({ aspect: '9:16', seconds: 6 });

  it('a logo gets its own track and a pixel-square box inside the safe zone, over the whole video', () => {
    const r = ok(addElement(base(), { assetId: 'logo', name: 'Logo' }));
    const s = r.snapshot; const t = s.tracks.find((x) => x.id === r.trackId)!;
    expect(t).toMatchObject({ type: 'overlay', name: 'Logo' });
    expect(t.clips[0]).toMatchObject({ id: r.clipId, assetId: 'logo', shape: null, startFrame: 0, durationFrames: s.durationFrames, opacity: 1 });
    const b = t.clips[0]!.box!; const z = safeZoneRect('9:16');
    expect(b.w * 1080).toBeCloseTo(b.h * 1920); // 화면에서 정사각형
    expect(b.x + b.w).toBeCloseTo(z.x + z.w); expect(b.y).toBeCloseTo(z.y);
    expect(s.assets).toContainEqual({ id: 'logo', kind: 'image' });
    expect(validateSnapshot(s)).toMatchObject({ ok: true, warnings: [] });
    // 두 번째는 다른 트랙 (겹쳐도 된다), 도형은 그림 없이
    const two = ok(addElement(s, { shape: 'ellipse', position: 'bottom-left', size: 0.3 })).snapshot;
    expect(two.tracks.filter((x) => x.type === 'overlay')).toHaveLength(2);
    expect(two.tracks.at(-1)!.clips[0]).toMatchObject({ assetId: null, shape: 'ellipse' });
    expect(two.tracks.at(-1)!.zIndex).toBeGreaterThan(t.zIndex);
    // 그림 상태 (evaluate)
    const fs = evaluate(two, 10)!;
    expect(fs.overlays.map((o) => o.kind)).toEqual(['image', 'shape']);
  });

  it('positions, size and the safe zone', () => {
    for (const aspect of ['9:16', '16:9', '1:1', '4:5'] as const) {
      for (const p of ['top-left', 'top-right', 'center', 'bottom-left', 'bottom-right'] as const) {
        const b = elementBox(aspect, p, 0.25);
        expect(elementOutsideSafeZone(aspect, b)).toBe(false);
        expect(elementPositionOf(aspect, b)).toBe(p);
        expect(elementSizeOf(aspect, b)).toBeCloseTo(0.25);
      }
      expect(elementSizeOf(aspect, elementBox(aspect, 'center', 5))).toBeCloseTo(ELEMENT_CONFIG.maxSize);
    }
    const out = { x: -0.1, y: 0.9, w: 0.3, h: 0.2 };
    expect(elementOutsideSafeZone('9:16', out)).toBe(true);
    expect(elementOutsideSafeZone('9:16', fitInSafeZone('9:16', out))).toBe(false);
    // 안전영역 밖은 저장할 수 있지만 경고가 붙는다
    const r = ok(addElement(base(), { assetId: 'logo' }));
    const moved = { ...r.snapshot, tracks: r.snapshot.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => ({ ...c, box: out })) })) };
    const v = validateSnapshot(moved);
    expect(v.ok && v.warnings.map((w) => w.code)).toEqual(['safe-zone']);
  });

  it('timing (whole video · one scene) and removing take the empty track away too', () => {
    const r = ok(addElement(base(), { assetId: 'logo' }));
    const t = ok(setElementTiming(r.snapshot, r.clipId!, 30, 60)).snapshot;
    expect(t.tracks.at(-1)!.clips[0]).toMatchObject({ startFrame: 30, durationFrames: 60, inFrame: 0, outFrame: 60 });
    expect(setElementTiming(r.snapshot, r.clipId!, 170, 60)).toMatchObject({ ok: false, reason: 'out-of-range' });
    expect(validateSnapshot(t).ok).toBe(true);
    const gone = ok(removeElement(t, r.clipId!)).snapshot;
    expect(gone.tracks.filter((x) => x.type === 'overlay')).toEqual([]);
    expect(removeElement(gone, r.clipId!)).toMatchObject({ ok: false, reason: 'not-found' });
    // 사진이 아닌 자산은 얹지 않는다
    expect(addElement(videoProject(), { assetId: 'v1' })).toMatchObject({ ok: false });
  });

  it('a file used by a scene or an element can’t be forgotten; an unused one leaves the asset list', () => {
    const r = ok(addElement(videoProject(), { assetId: 'logo' })).snapshot;
    expect(assetInUse(r, 'logo')).toBe(true); expect(assetInUse(r, 'v1')).toBe(true);
    expect(forgetAsset(r, 'logo')).toBe(r);
    const unused = { ...r, assets: [...r.assets, { id: 'p9', kind: 'image' as const }] };
    expect(forgetAsset(unused, 'p9').assets.map((a) => a.id)).toEqual(['v1', 'logo']);
  });
});

describe('Quick “+”: new files go into the video', () => {
  it('fills empty photo and video scenes first, then adds 3 s scenes up to the length limit', () => {
    const blank = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: false }).snapshot; // 빈 사진 장면 셋
    expect(blank.scenes.every((sc) => !sc.assetRefs.length)).toBe(true);
    const r = placeNewMedia(blank, [{ id: 'v1', kind: 'video' }, { id: 'p1', kind: 'image' }, { id: 'p2', kind: 'image' }, { id: 'p3', kind: 'image' }]);
    expect(r.placed).toBe(4);
    expect(sortedScenes(r.snapshot.scenes).map((sc) => sc.assetRefs[0])).toEqual(['v1', 'p1', 'p2', 'p3']);
    expect(r.snapshot.durationFrames).toBe(blank.durationFrames + 90);
    expect(validateSnapshot(r.snapshot).ok).toBe(true);
    // 한도에 닿으면 프로젝트 파일로만 남는다
    const many = Array.from({ length: SCENE_LIMITS.maxScenes }, (_, i) => ({ id: `x${i}`, kind: 'image' as const }));
    const full = placeNewMedia(r.snapshot, many);
    expect(full.placed).toBeLessThan(many.length);
    expect(full.snapshot.durationFrames).toBeLessThanOrEqual(SCENE_LIMITS.maxTotalSeconds * 30);
    expect(validateSnapshot(full.snapshot).ok).toBe(true);
  });
});

describe('upload rules (extension + MIME + size)', () => {
  const f = (name: string, type: string, mb = 1) => ({ name, type, size: mb * 1024 * 1024 });
  it('picks the kind from the extension and needs a matching MIME', () => {
    expect(uploadKindOf(f('a.JPG', 'image/jpeg'))).toEqual({ ok: true, kind: 'image' });
    expect(uploadKindOf(f('clip.webm', 'video/webm'))).toEqual({ ok: true, kind: 'video' });
    expect(uploadKindOf(f('clip.mp4', 'image/png'))).toMatchObject({ ok: false, error: '{name} doesn’t look like the kind of file its name says.' });
    // music goes through the same table (Audio panel and the overview's Add files); a browser that doesn't know the MIME still gets a music file through
    expect(uploadKindOf(f('song.mp3', 'audio/mpeg'))).toEqual({ ok: true, kind: 'audio' });
    expect(uploadKindOf(f('song.ogg', ''))).toEqual({ ok: true, kind: 'audio' });
    expect(uploadKindOf(f('song.mp3', 'audio/mpeg'), ['image', 'video'])).toMatchObject({ ok: false, error: '{name} isn’t a photo (JPEG, PNG, WebP, GIF) or a video (MP4, MOV, WebM).' });
    expect(uploadKindOf(f('notes.pdf', 'application/pdf'))).toMatchObject({ ok: false });
    expect(uploadKindOf(f('big.wav', 'audio/wav', UPLOAD_RULES.audio.maxMB + 1))).toMatchObject({ ok: false, params: { mb: 25 } });
    expect(uploadKindOf(f('clip.mp4', 'video/mp4'), 'image')).toMatchObject({ ok: false, error: '{name} isn’t a JPEG, PNG, WebP or GIF image.' });
    expect(uploadKindOf(f('big.mp4', 'video/mp4', UPLOAD_RULES.video.maxMB + 1))).toMatchObject({ ok: false, params: { mb: 100 } });
    expect(fillParams(ASSETS_FULL.video, { n: 20 })).toBe('A project can have up to 20 videos. Remove one from the project first.');
  });
});

describe('export: contain for fit and logos, plain checks for video clips', () => {
  it('containRect shows all of it, coverRect fills', () => {
    const dst = { x: 0, y: 0, w: 100, h: 100 };
    expect(containRect({ width: 200, height: 100 }, dst)).toEqual({ x: 0, y: 25, w: 100, h: 50 });
    expect(coverRect({ width: 200, height: 100 }, dst)).toEqual({ x: -50, y: 0, w: 200, h: 100 });
  });

  const input = (assets: ExportCheckInput['assets']): ExportCheckInput => ({
    aspect: '9:16', durationFrames: 300, fps: 30, requested: { format: 'mp4', quality: '1080p', fps: 30 }, assets, text: [], model: null,
    audio: { present: false, rightsConfirmed: false }, capability: null,
  });
  it('flags clips a browser can’t play, clips larger than 4K, a trim past the end, and a missing clip', () => {
    const items = (a: ExportCheckInput['assets']) => runExportChecks(input(a)).items.filter((i) => i.check === 'files');
    expect(items([{ id: 'v', kind: 'video', status: 'ready', name: 'clip.mp4', codec: 'avc1', width: 1080, height: 1920 }])).toMatchObject([{ state: 'ok' }]);
    expect(items([{ id: 'v', kind: 'video', status: 'ready', name: 'clip.mov', codec: 'hvc1' }])).toMatchObject([{ state: 'error', title: 'We can’t use the video clip {name}', params: { name: 'clip.mov' } }]);
    expect(items([{ id: 'v', kind: 'video', status: 'ready', name: 'big.mp4', codec: 'avc1', width: 7680, height: 4320 }])).toMatchObject([{ state: 'error', title: 'The video clip {name} is too large' }]);
    expect(items([{ id: 'v', kind: 'video', status: 'ready', name: 'c.webm', codec: 'V_VP9', trimPastEnd: true }])).toMatchObject([{ state: 'warn' }]);
    expect(items([{ id: 'v', kind: 'video', status: 'missing', name: 'gone.mp4' }])).toMatchObject([{ state: 'error', title: 'A video clip is missing' }]);
    const r = runExportChecks(input([{ id: 'v', kind: 'video', status: 'ready', name: 'clip.mov', codec: 'hvc1' }]));
    expect(r.canStart).toBe(false); expect(r.blocker!.text).toBe('Replace the video clip that can’t be played first.');
  });

  it('checkInput passes the clip info through and finds a trim that starts after the clip ends', () => {
    const s = videoProject({ inFrame: 90 }); // 3초부터
    const c = checkInput(s, { aspect: '9:16', requested: { format: 'mp4', quality: '1080p', fps: 30 }, assets: [{ id: 'v1', kind: 'video', name: 'c.mp4', status: 'ready', codec: 'avc1', width: 720, height: 1280, durationS: 2 }],
      model: null, rightsConfirmed: false, capability: null, usage: null });
    expect(c.assets).toEqual([{ id: 'v1', kind: 'video', status: 'ready', name: 'c.mp4', codec: 'avc1', width: 720, height: 1280, trimPastEnd: true }]);
  });

  it('every new line has Korean and Japanese, and the W1B catalogs have the same keys', () => {
    expect(Object.keys(jaW1b).sort()).toEqual(Object.keys(koW1b).sort());
    const lines = [
      'We can’t use the video clip {name}', 'Its format can’t be played in a browser. Save it as an H.264 MP4 or a WebM and add it again.', 'Replace the video clip that can’t be played first.',
      'The video clip {name} is too large', 'Clips can be up to 4K (3840 × 2160). Save a smaller copy and add it again.', 'Replace the video clip that’s too large first.',
      'The video clip {name} starts after its end', 'The scene shows its last frame. Move the trim start earlier in the Scene panel.',
      ...Object.values(ASSETS_FULL), 'Logo', 'Image', 'Shape', 'Elements',
    ];
    for (const lang of ['ko', 'ja'] as const) expect(lines.filter((s) => !CATALOGS[lang][s]), lang).toEqual([]);
  });
});

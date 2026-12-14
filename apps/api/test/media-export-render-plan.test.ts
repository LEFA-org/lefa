// Media Lab v2 내보내기 어댑터 (순수): 출력 프레임 ↔ 프로젝트 프레임 · 사진 채우기 · 글자 상자 · 전환 섞기 · 줄 나누기 · 실패 사유 · 스냅샷 → 확인 입력
import { describe, expect, it } from 'vitest';
import {
  alignX, boxRect, checkInput, coverRect, errorCodeOf, outputFrameCount, runExportChecks, sourceFrame, stillFrame, stoppedAt, stoppedAtNote, textPx, transitionMix, usedAssetIds, wrapText,
  type SnapshotAsset,
} from '../src/lib/media-export';
import { buildProjectFromTemplate, createClip, createTrack, evaluate, type ProjectSnapshot } from '../src/lib/media-scene';

const snap = (fps: number, seconds: number) => ({ fps, durationFrames: fps * seconds });

describe('frames', () => {
  it('keeps the length in seconds when the export fps differs from the project fps', () => {
    expect(outputFrameCount(snap(30, 20), 30)).toBe(600);
    expect(outputFrameCount(snap(30, 20), 24)).toBe(480);
    expect(outputFrameCount(snap(24, 10), 30)).toBe(300);
  });
  it('maps each output frame to the project frame shown at that time, inside the project', () => {
    const s = snap(30, 2);
    expect(sourceFrame(0, s, 30)).toBe(0);
    expect(sourceFrame(59, s, 30)).toBe(59);
    // 24 fps 출력: 1초(24번째 프레임)는 프로젝트 30번째 프레임
    expect(sourceFrame(24, s, 24)).toBe(30);
    expect(sourceFrame(47, s, 24)).toBe(58);
    expect(sourceFrame(10_000, s, 24)).toBe(59);
    expect(sourceFrame(-3, s, 24)).toBe(0);
    // 프레임마다 바뀌지 않거나 늘기만 한다
    const seq = Array.from({ length: 48 }, (_, i) => sourceFrame(i, s, 24));
    expect(seq.every((f, i) => i === 0 || f >= seq[i - 1]!)).toBe(true);
  });
  it('uses the picked frame for a still, else the last frame', () => {
    expect(stillFrame({ durationFrames: 300 })).toBe(299);
    expect(stillFrame({ durationFrames: 300 }, 12)).toBe(12);
    expect(stillFrame({ durationFrames: 300 }, 9999)).toBe(299);
    expect(stillFrame({ durationFrames: 300 }, null)).toBe(299);
  });
});

describe('painting numbers', () => {
  it('covers the box with a photo, cropping the long side, and zooms around the centre', () => {
    const r = coverRect({ width: 4000, height: 3000 }, { x: 0, y: 0, w: 1080, h: 1920 });
    expect(r.h).toBeCloseTo(1920); expect(r.w).toBeCloseTo(2560); expect(r.x).toBeCloseTo(-740); expect(r.y).toBeCloseTo(0);
    const z = coverRect({ width: 1080, height: 1920 }, { x: 0, y: 0, w: 1080, h: 1920 }, 1.08);
    expect(z.w).toBeCloseTo(1166.4); expect(z.x + z.w / 2).toBeCloseTo(540); expect(z.y + z.h / 2).toBeCloseTo(960);
  });
  it('turns 0..1 boxes and 1080-based text sizes into output pixels', () => {
    expect(boxRect({ x: 0.1, y: 0.5, w: 0.8, h: 0.1 }, { width: 1080, height: 1920 })).toEqual({ x: 108, y: 960, w: 864, h: 192 });
    expect(textPx({ size: 72 }, { width: 1080, height: 1920 })).toBe(72);
    expect(textPx({ size: 72 }, { width: 720, height: 1280 })).toBe(48);
    expect(alignX({ x: 10, y: 0, w: 100, h: 10 }, 'center')).toBe(60);
    expect(alignX({ x: 10, y: 0, w: 100, h: 10 }, 'right')).toBe(110);
  });
  it('mixes transitions: cut shows only the new scene, fade goes through the background, dissolve overlaps', () => {
    expect(transitionMix('cut', 0.3)).toEqual({ from: 0, to: 1, shiftX: 0, shiftY: 0, fromShiftX: 0, fromShiftY: 0, scale: 1, clip: null, flash: 0 });
    expect(transitionMix('fade', 0.25)).toMatchObject({ from: 0.5, to: 0 });
    expect(transitionMix('fade', 0.75)).toMatchObject({ from: 0, to: 0.5 });
    expect(transitionMix('cross-dissolve', 0.4)).toMatchObject({ from: 1, to: 0.4 });
    expect(transitionMix('slide', 0.25).shiftX).toBeCloseTo(0.75);
    expect(transitionMix('zoom', 0).scale).toBeCloseTo(1.15);
    expect(transitionMix('zoom', 1)).toMatchObject({ to: 1, scale: 1 });
    expect(transitionMix('fade', Number.NaN)).toMatchObject({ to: 1 });
  });
  it('mixes the new effects: wipe clips the new scene, push moves both, flash goes through white, and a direction picks the side', () => {
    expect(transitionMix({ type: 'slide', kind: 'wipe' }, 0.25)).toMatchObject({ from: 1, to: 1, shiftX: 0, clip: { x: 0.75, y: 0, w: 0.25, h: 1 } });
    expect(transitionMix({ type: 'slide', kind: 'wipe', dir: 'left' }, 0.25).clip).toEqual({ x: 0, y: 0, w: 0.25, h: 1 });
    expect(transitionMix({ type: 'slide', kind: 'wipe', dir: 'up' }, 0.5).clip).toEqual({ x: 0, y: 0, w: 1, h: 0.5 });
    expect(transitionMix({ type: 'slide', kind: 'wipe', dir: 'down' }, 0.5).clip).toEqual({ x: 0, y: 0.5, w: 1, h: 0.5 });
    const push = transitionMix({ type: 'slide', kind: 'push', dir: 'down' }, 0.25);
    expect(push.shiftY).toBeCloseTo(0.75); expect(push.fromShiftY).toBeCloseTo(-0.25); expect(push.shiftX).toBeCloseTo(0);
    expect(transitionMix({ type: 'slide', dir: 'left' }, 0.25).shiftX).toBeCloseTo(-0.75); // an old slide with a direction
    expect(transitionMix({ type: 'slide', dir: 'left' }, 0.25).fromShiftX).toBe(0); // slide leaves the old scene where it is
    const f = (p: number) => transitionMix({ type: 'fade', kind: 'flash' }, p);
    expect(f(0.25)).toMatchObject({ from: 1, to: 0, flash: 0.5 }); expect(f(0.5).flash).toBe(1); expect(f(0.75)).toMatchObject({ from: 0, to: 1, flash: 0.5 });
    expect(f(0).flash).toBe(0); expect(f(1).flash).toBe(0);
    // an old tab writes type only, a future kind falls back to its type
    expect(transitionMix({ type: 'fade', kind: 'sparkle' as never }, 0.25)).toMatchObject({ from: 0.5, to: 0, flash: 0 });
    expect(transitionMix({ type: 'slide' }, 1)).toMatchObject({ shiftX: 0, clip: null });
  });
  it('wraps text by words, breaks a too-long word, and ends with … past the last line', () => {
    const w = (s: string) => s.length * 10; // 글자 하나 10px
    expect(wrapText('Steampunk Elephant', 200, w)).toEqual(['Steampunk Elephant']);
    expect(wrapText('Steampunk Elephant', 100, w)).toEqual(['Steampunk', 'Elephant']);
    expect(wrapText('Supercalifragilistic', 100, w)).toEqual(['Supercalif', 'ragilistic']);
    expect(wrapText('one two three four five six', 80, w, 2)).toEqual(['one two', 'three…']);
    expect(wrapText('a\nb', 100, w)).toEqual(['a', 'b']);
  });
});

describe('failures', () => {
  it('keeps the frame where a video stopped, and reads it back', () => {
    const msg = `This device ran out of memory while saving the file.${stoppedAtNote(412, 600)}`;
    expect(stoppedAt(msg)).toEqual({ frame: 412, frames: 600 });
    expect(stoppedAt('Something else')).toBeNull();
    expect(errorCodeOf(msg)).toBe('RENDER_OOM');
  });
  it('reads a code the renderer put in front, and never invents one', () => {
    expect(errorCodeOf('UNSUPPORTED_CODEC: This browser can’t make videos.')).toBe('UNSUPPORTED_CODEC');
    expect(errorCodeOf('EXPIRED_ASSET: a file is gone')).toBe('EXPIRED_ASSET');
    expect(errorCodeOf('NOPE: not a code')).toBeNull();
    expect(errorCodeOf(null)).toBeNull();
  });
});

describe('snapshot → export checks', () => {
  const base = () => buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', durationS: 20, hasModel: true, modelAssetId: 'm1', photos: ['p1'], title: 'Steampunk Elephant', creator: 'Fox' }).snapshot;
  const assets: SnapshotAsset[] = [{ id: 'm1', kind: 'model', name: 'Elephant', status: 'ready' }, { id: 'p1', kind: 'image', name: 'beach-02.jpg', status: 'ready' }];
  const ctx = (s: ProjectSnapshot, o: Partial<Parameters<typeof checkInput>[1]> = {}) => checkInput(s, {
    aspect: s.aspect, requested: { format: 'mp4', quality: '1080p', fps: 30 }, assets, model: { version: 4, newer: false }, rightsConfirmed: false,
    capability: { mp4: { max: '1080p' }, webm: true, still: true, mobile: false, audio: { mp4: true, webm: true }, reasons: [] }, usage: { used: 3, limit: 10 }, ...o,
  });

  it('only looks at the files the snapshot uses', () => {
    const s = base();
    expect([...usedAssetIds(s)]).toEqual(['m1']); // 모델이 있으면 사진은 장면에 쓰이지 않는다
    const i = ctx(s);
    expect(i.assets).toEqual([{ id: 'm1', kind: 'model', status: 'ready', name: 'Elephant' }]);
    expect(i.model).toEqual({ version: 4, lockedVersion: 4, newerVersionExists: false });
    const r = runExportChecks(i);
    expect(r.canStart).toBe(true);
    // 프로젝트는 모델 버전을 고정해 두었다 (MLX01 "Model version v4 is locked for this video")
    expect(r.items.find((x) => x.check === 'model_version')).toMatchObject({ state: 'ok', title: 'Model version v{version} is locked for this video', params: { version: 4 } });
    expect(r.estimate?.frames).toBe(600);
  });

  it('a photo that was removed from Media blocks the export with a fix link (MLX02)', () => {
    const s = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', durationS: 20, hasModel: false, photos: ['p1', 'gone'], title: 'Beach' }).snapshot;
    const r = runExportChecks(ctx(s, { assets: [assets[1]!], model: null }));
    expect(r.canStart).toBe(false);
    const missing = r.items.find((x) => x.id === 'files:gone')!;
    expect(missing).toMatchObject({ state: 'error', title: 'A photo is missing', action: { kind: 'replace_asset' } });
    expect(r.blocker?.text).toBe('Fix the missing photo first.');
  });

  it('a model that is still converting blocks the export even before the snapshot uses it (MLST)', () => {
    const s = buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', durationS: 10, hasModel: false, photos: ['p1'] }).snapshot;
    const r = runExportChecks(ctx(s, { assets: [{ id: 'm1', kind: 'model', name: 'Elephant', status: 'pending' }, assets[1]!], model: null }));
    expect(r.canStart).toBe(false);
    expect(r.items.find((x) => x.id === 'files:m1')).toMatchObject({ state: 'error', title: 'The 3D model is still converting' });
  });

  it('music on a visible track needs the rights box; muted or hidden music does not', () => {
    const s = base();
    const music = createTrack({ id: 'track-audio', type: 'audio', name: 'Music', clips: [createClip({ id: 'mu', type: 'audio', startFrame: 0, durationFrames: s.durationFrames, assetId: 'a1' })] });
    const withMusic: ProjectSnapshot = { ...s, assets: [...s.assets, { id: 'a1', kind: 'audio' }], tracks: [...s.tracks, music] };
    const all = [...assets, { id: 'a1', kind: 'audio' as const, name: 'summer-drive.mp3', status: 'ready' as const }];
    expect(runExportChecks(ctx(withMusic, { assets: all })).blocker?.text).toBe('Confirm the music first.');
    expect(runExportChecks(ctx(withMusic, { assets: all, rightsConfirmed: true })).canStart).toBe(true);
    const hidden = { ...withMusic, tracks: withMusic.tracks.map((t) => (t.type === 'audio' ? { ...t, hidden: true } : t)) };
    expect(ctx(hidden, { assets: all }).audio.present).toBe(false);
  });

  it('text outside the safe zone is a warning with Fix, and the monthly limit blocks', () => {
    const s = base();
    const low = { ...s, tracks: s.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.box ? { ...c, box: { ...c.box, y: 0.95 } } : c)) })) };
    const r = runExportChecks(ctx(low));
    expect(r.items.some((x) => x.check === 'safe_zone' && x.state === 'warn' && x.action?.kind === 'fix_text')).toBe(true);
    expect(r.canStart).toBe(true);
    expect(runExportChecks(ctx(s, { usage: { used: 10, limit: 10 } })).blocker?.text).toBe('You’ve reached this month’s limit.');
  });

  it('a browser that can only make 720p MP4 gets the "Make 720p" fix (MLX02)', () => {
    const r = runExportChecks(ctx(base(), { capability: { mp4: { max: '720p' }, webm: true, still: true, mobile: false, audio: { mp4: true, webm: true }, reasons: ['no_avc_1080p'] } }));
    expect(r.items.find((x) => x.check === 'browser')).toMatchObject({ state: 'warn', title: 'This browser can’t make 1080p', action: { kind: 'set_quality', value: '720p' } });
  });

  it('evaluate() of the same snapshot gives the frame the export paints (camera on the model, title text)', () => {
    const s = base();
    const models = { m1: { bounds: { min: [-50, 0, -50] as [number, number, number], max: [50, 120, 50] as [number, number, number] }, instances: [] } };
    const last = evaluate(s, s.durationFrames - 1, { models })!;
    expect(last.camera?.framing).toBe('model');
    expect(last.overlays.some((o) => o.text === 'Steampunk Elephant')).toBe(true);
    // 다른 비율로 내보내면 카메라를 그 비율로 다시 맞춘다 (같은 프레임, 다른 시야)
    const wide = evaluate({ ...s, aspect: '16:9' }, 0, { models })!;
    expect(wide.camera!.position).not.toEqual(evaluate(s, 0, { models })!.camera!.position);
  });
});

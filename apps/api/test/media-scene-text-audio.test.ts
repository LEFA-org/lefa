// Media Lab v2 편집기 Text · Audio 패널의 순수 편집 (MLE04 · MLE05): 안전영역 안의 자리 · 크기에 맞춘 상자 · 프리셋 더하기 · 음원 일정 (DB 없음)
import { describe, expect, it } from 'vitest';
import { TEXT_PLACES, TEXT_PRESET_IDS, TEXT_PRESETS, TEXT_EDIT_CONFIG } from '../src/lib/media-editor-text-config';
import { LINE_HEIGHT } from '../src/lib/media-export/render-plan';
import { MEDIA_ASPECTS } from '../src/lib/media-config';
import { audioMix, buildProjectFromTemplate, checkSnapshot, emptySnapshot, evaluate, safeZoneEdges, safeZoneRect, validateSnapshot, type ProjectSnapshot } from '../src/lib/media-scene';
import { addAudioAsset, audibleSeconds, audioSchedule, audioSpanAt, clipGainAt, projectAudioSchedule, removeAllAudio, setSourceIn } from '../src/lib/media-scene/audio-edit';
import { updateClip } from '../src/lib/media-scene/ops';
import {
  addTextPreset, boxLines, boxPlace, clampFades, clampToSafe, lineHeightFrac, moveTextBox, placeBox, resizeTextBox, setTextLines, spanAt, textBox,
} from '../src/lib/media-scene/text-edit';

const project = () => buildProjectFromTemplate('cinematic-reveal', { aspect: '9:16', hasModel: true, modelAssetId: 'm', title: 'Steampunk Elephant', creator: 'FOXduFutur', partCount: 48 }).snapshot;
const close = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-9);
const errors = (s: ProjectSnapshot) => checkSnapshot(s).filter((i) => i.severity === 'error');

describe('text boxes stay inside the safe zone', () => {
  it('line height matches the exporter (size × LINE_HEIGHT on a 1080 short side)', () => {
    // 9:16 = 1080 × 1920: 72 px × 1.3 / 1920
    close(lineHeightFrac('9:16', 72), (72 * LINE_HEIGHT) / 1920);
    // 16:9 = 1920 × 1080: the short side is the height
    close(lineHeightFrac('16:9', 40), (40 * LINE_HEIGHT) / 1080);
    expect(boxLines('9:16', { x: 0, y: 0, w: 0.5, h: lineHeightFrac('9:16', 40) * 3 }, 40)).toBe(3);
  });

  it('every place of every aspect lands inside the safe zone, and is recognised again', () => {
    for (const a of MEDIA_ASPECTS) for (const p of TEXT_PLACES) {
      const b = textBox(a, 72, 2, p);
      expect(safeZoneEdges(a, b)).toEqual([]);
      expect(boxPlace(a, b)).toBe(p);
    }
  });

  it('places corners on the safe-zone edges', () => {
    const z = safeZoneRect('9:16'); const b = placeBox('9:16', { w: 0.3, h: 0.05 }, 'bottom-right');
    close(b.x + b.w, z.x + z.w); close(b.y + b.h, z.y + z.h);
    const t = placeBox('9:16', { w: 0.3, h: 0.05 }, 'top-left'); close(t.x, z.x); close(t.y, z.y);
  });

  // 슬라이스 TM: 안전영역은 안내일 뿐 — 끌어 옮기기는 안전영역 밖도 되고, 화면 밖으로 사라지지만 않는다 (상자의 keepOnScreen만큼은 화면 안)
  it('dragging past an edge leaves the safe zone but keeps part of the box on screen; a box wider than the zone shrinks to fit when clamped', () => {
    const z = safeZoneRect('9:16'); const b = textBox('9:16', 40, 1, 'middle-center');
    const far = moveTextBox('9:16', b, 5, -3); const k = TEXT_EDIT_CONFIG.keepOnScreen;
    expect(safeZoneEdges('9:16', far)).toEqual(['top', 'right']); close(far.x, 1 - b.w * k); close(far.y, -b.h * (1 - k));
    const low = moveTextBox('9:16', b, z.x, 0.9); close(low.y, 0.9); expect(safeZoneEdges('9:16', low)).toEqual(['bottom']);
    // 밖에 둔 글자의 크기를 바꿔도 안으로 끌려 들어오지 않는다
    close(resizeTextBox('9:16', low, 40, 80).y, 0.9);
    const wide = clampToSafe('9:16', { x: -1, y: 0.5, w: 3, h: 0.01 });
    close(wide.w, z.w); close(wide.x, z.x);
    expect(boxPlace('9:16', moveTextBox('9:16', b, b.x + 0.01, b.y))).toBeNull();
  });

  it('changing the size keeps the line count and the place (a bottom box keeps its bottom edge)', () => {
    const b = textBox('9:16', 40, 2, 'bottom-left');
    const big = resizeTextBox('9:16', b, 40, 96);
    expect(boxLines('9:16', big, 96)).toBe(2); expect(boxPlace('9:16', big)).toBe('bottom-left');
    close(big.y + big.h, b.y + b.h);
    // dragged boxes keep their top edge, still inside the zone
    const dragged = moveTextBox('9:16', b, b.x + 0.02, 0.4);
    const r = resizeTextBox('9:16', dragged, 40, 80); close(r.y, 0.4); expect(safeZoneEdges('9:16', r)).toEqual([]);
    const three = setTextLines('9:16', b, 40, 3); expect(boxLines('9:16', three, 40)).toBe(3); expect(boxPlace('9:16', three)).toBe('bottom-left');
  });

  it('fades never add up to more than the clip', () => {
    expect(clampFades(30, 10, 10, 'in')).toEqual({ fadeInFrames: 10, fadeOutFrames: 10 });
    expect(clampFades(30, 25, 10, 'in')).toEqual({ fadeInFrames: 25, fadeOutFrames: 5 });
    expect(clampFades(30, 25, 10, 'out')).toEqual({ fadeInFrames: 20, fadeOutFrames: 10 });
    expect(clampFades(30, -4, 99, 'out')).toEqual({ fadeInFrames: 0, fadeOutFrames: 30 });
  });
});

describe('adding text from the presets', () => {
  it('each preset adds a valid clip at the playhead, inside the safe zone, as one snapshot', () => {
    for (const id of TEXT_PRESET_IDS) {
      const s = project();
      const r = addTextPreset(s, id, 90);
      expect(r.ok).toBe(true); if (!r.ok) continue;
      expect(errors(r.snapshot)).toEqual([]);
      expect(validateSnapshot(r.snapshot).ok).toBe(true);
      const clip = r.snapshot.tracks.flatMap((t) => t.clips).find((c) => c.id === r.clipId)!;
      expect(clip.startFrame).toBe(90);
      expect(clip.text?.binding).toBe(TEXT_PRESETS[id].binding);
      expect(safeZoneEdges('9:16', clip.box!)).toEqual([]);
      expect(boxLines('9:16', clip.box!, clip.textStyle!.size)).toBe(TEXT_PRESETS[id].lines);
    }
  });

  it('uses a free text track, else makes a new one; near the end it moves earlier to fit', () => {
    const s = emptySnapshot({ aspect: '1:1', seconds: 10 });
    const a = addTextPreset(s, 'title', 0); if (!a.ok) throw new Error('add failed');
    const b = addTextPreset(a.snapshot, 'subtitle', 0); if (!b.ok) throw new Error('add failed');
    expect(b.trackId).not.toBe(a.trackId); // overlaps the title → second track
    const c = addTextPreset(b.snapshot, 'caption', s.durationFrames - 1); if (!c.ok) throw new Error('add failed');
    const clip = c.snapshot.tracks.flatMap((t) => t.clips).find((x) => x.id === c.clipId)!;
    expect(clip.startFrame + clip.durationFrames).toBe(s.durationFrames);
    expect(c.trackId).toBe(a.trackId); // the first track is free after 4 s
    expect(spanAt(s, -5, 100)).toEqual({ startFrame: 0, durationFrames: s.durationFrames });
  });

  it('a work-name text shows the work title in the preview state, and hides when the title is empty', () => {
    const s = project(); const r = addTextPreset(s, 'title', 0); if (!r.ok) throw new Error('add failed');
    const ov = evaluate(r.snapshot, 10)!.overlays.find((o) => o.clipId === r.clipId);
    expect(ov?.text).toBe('Steampunk Elephant');
    const empty = evaluate({ ...r.snapshot, work: { ...r.snapshot.work, title: null } }, 10)!;
    expect(empty.overlays.some((o) => o.clipId === r.clipId)).toBe(false);
  });

  it('the colour list includes the template colours', () => {
    const hex = TEXT_EDIT_CONFIG.colours.map((c) => c.hex);
    expect(hex).toContain('#ffffff'); expect(hex).toContain('#161616');
  });
});

describe('audio clips', () => {
  const withMusic = () => { const s = project(); const r = addAudioAsset(s, 'song'); if (!r.ok) throw new Error('add failed'); return r; };

  it('adds a project audio file across the whole video and registers the asset', () => {
    const r = withMusic();
    expect(r.snapshot.assets).toContainEqual({ id: 'song', kind: 'audio' });
    expect(validateSnapshot(r.snapshot).ok).toBe(true);
    const c = r.snapshot.tracks.flatMap((t) => t.clips).find((x) => x.id === r.clipId)!;
    expect([c.startFrame, c.durationFrames, c.assetId]).toEqual([0, r.snapshot.durationFrames, 'song']);
    // a second file goes on a new track (the first is full), the asset of a model is refused
    const again = addAudioAsset(r.snapshot, 'song-2'); expect(again.ok && again.trackId !== r.trackId).toBe(true);
    expect(addAudioAsset(r.snapshot, 'm').ok).toBe(false);
  });

  it('moves the start point in the file without moving the clip', () => {
    const r = withMusic(); const s = setSourceIn(r.snapshot, r.clipId!, 360);
    if (!s.ok) throw new Error('trim failed');
    const c = s.snapshot.tracks.flatMap((t) => t.clips).find((x) => x.id === r.clipId)!;
    expect([c.inFrame, c.outFrame - c.inFrame, c.startFrame]).toEqual([360, c.durationFrames, 0]);
    expect(validateSnapshot(s.snapshot).ok).toBe(true);
    expect(setSourceIn(s.snapshot, 'nope', 1).ok).toBe(false);
  });

  it('"No sound" removes the clips, the empty track and the unused asset', () => {
    const r = withMusic(); const n = removeAllAudio(r.snapshot); if (!n.ok) throw new Error('remove failed');
    expect(n.snapshot.tracks.some((t) => t.type === 'audio')).toBe(false);
    expect(n.snapshot.assets.some((a) => a.kind === 'audio')).toBe(false);
    expect(audioMix(n.snapshot)).toEqual([]);
    expect(validateSnapshot(n.snapshot).ok).toBe(true);
  });

  const item = { clipId: 'c', assetId: 'a', startS: 2, offsetS: 12, durationS: 10, gain: 0.8, fadeInS: 1, fadeOutS: 2, loop: true };
  it('export schedule (from 0): starts at the clip, fades in, holds, fades out to 0 at the end', () => {
    const p = audioSchedule(item, 0, 48)!;
    expect([p.when, p.offset, p.duration, p.loop]).toEqual([2, 12, 10, true]);
    expect(p.gains).toEqual([{ at: 2, value: 0, ramp: false }, { at: 3, value: 0.8, ramp: true }, { at: 10, value: 0.8, ramp: false }, { at: 12, value: 0, ramp: true }]);
  });

  it('preview schedule from the middle: starts now, at the right place in the file and the right level', () => {
    const p = audioSchedule(item, 2.5, 48)!;
    expect(p.when).toBe(0); close(p.offset, 12.5); close(p.duration, 9.5);
    close(p.gains[0]!.value, 0.4); // half way through the fade-in
    expect(p.gains[1]).toEqual({ at: 0.5, value: 0.8, ramp: true });
    const late = audioSchedule(item, 11, 48)!; // inside the fade-out
    close(late.gains[0]!.value, 0.4); expect(late.gains.at(-1)).toEqual({ at: 1, value: 0, ramp: true });
    expect(audioSchedule(item, 12, 48)).toBeNull();
  });

  it('repeats a short file to fill the clip (offset folds into the file) and every level matches clipGainAt', () => {
    const p = audioSchedule(item, 8, 5)!; // 12 + 6 = 18 s into a 5 s file = 3 s
    close(p.offset, 3); expect(p.loop).toBe(true);
    expect(audioSchedule(item, 0)!.loop).toBe(false); // unknown length: no repeat
    for (const t of [0, 0.5, 1, 5, 8, 9, 10]) expect(clipGainAt(item, t)).toBeGreaterThanOrEqual(0);
    close(clipGainAt(item, 9), 0.4);
  });

  it('repeat off: plays the file once from the start point, then stops — the fade-out moves to where the file ends', () => {
    const once = { ...item, loop: false };
    // 12 s into a 15 s file: 3 s of sound in a 10 s clip
    expect(audibleSeconds(once, 15)).toBe(3);
    expect(audibleSeconds(item, 15)).toBe(10); // repeat on: the whole clip
    expect(audibleSeconds(once, Infinity)).toBe(10); // unknown length: the whole clip
    const p = audioSchedule(once, 0, 15)!;
    expect([p.when, p.offset, p.duration, p.loop]).toEqual([2, 12, 3, false]);
    expect(p.gains).toEqual([{ at: 2, value: 0, ramp: false }, { at: 3, value: 0.8, ramp: true }, { at: 3, value: 0.8, ramp: false }, { at: 5, value: 0, ramp: true }]);
    // from the middle of the one play-through: no folding into the file
    const mid = audioSchedule(once, 4, 15)!;
    expect(mid.when).toBe(0); close(mid.offset, 14); close(mid.duration, 1);
    // after the file has ended there is nothing left to play, even though the clip goes on
    expect(audioSchedule(once, 5.5, 15)).toBeNull();
    // the start point is past the end of the file: silent
    expect(audioSchedule({ ...once, offsetS: 20 }, 0, 15)).toBeNull();
    // a file long enough for the clip plays the same with repeat on or off
    const long = audioSchedule(once, 0, 60)!; const on = audioSchedule(item, 0, 60)!;
    expect([long.when, long.offset, long.duration, long.gains]).toEqual([on.when, on.offset, on.duration, on.gains]);
  });

  it('repeat is on unless a clip says otherwise: saved projects keep repeating, the switch is saved and validated', () => {
    const r = withMusic();
    const c = r.snapshot.tracks.flatMap((t) => t.clips).find((x) => x.id === r.clipId)!;
    expect(c.loop).toBeUndefined();
    expect(audioMix(r.snapshot)[0]!.loop).toBe(true);
    const off = updateClip(r.snapshot, r.clipId!, { loop: false }); if (!off.ok) throw new Error('update failed');
    expect(audioMix(off.snapshot)[0]!.loop).toBe(false);
    expect(validateSnapshot(off.snapshot).ok).toBe(true);
    // preview and export share the schedule: a 4 s file under a 20 s clip stops after 4 s with repeat off
    expect(projectAudioSchedule(off.snapshot, 0, () => 4)[0]!.duration).toBe(4);
    close(projectAudioSchedule(r.snapshot, 0, () => 4)[0]!.duration, r.snapshot.durationFrames / r.snapshot.fps);
    const bad = JSON.parse(JSON.stringify(off.snapshot)); bad.tracks.find((t: { type: string }) => t.type === 'audio').clips[0].loop = 'yes';
    const v = validateSnapshot(bad); expect(v.ok).toBe(false);
    if (!v.ok) expect(v.issues.some((i) => i.path.endsWith('.loop'))).toBe(true);
  });

  it('“Add” puts the music at the playhead and runs it to the end (from the start when the playhead is in the last second)', () => {
    const s = project(); const fps = s.fps; const end = s.durationFrames;
    expect(audioSpanAt(s, 90)).toEqual({ startFrame: 90, durationFrames: end - 90 });
    expect(audioSpanAt(s, end - Math.floor(fps / 2))).toEqual({ startFrame: 0, durationFrames: end });
    expect(audioSpanAt(s, -5)).toEqual({ startFrame: 0, durationFrames: end });
    const r = addAudioAsset(s, 'song', 90); if (!r.ok) throw new Error('add failed');
    const c = r.snapshot.tracks.flatMap((t) => t.clips).find((x) => x.id === r.clipId)!;
    expect([c.startFrame, c.durationFrames, c.inFrame, c.audioGain]).toEqual([90, end - 90, 0, 0.8]);
    expect(c.fadeOutFrames).toBe(fps); // 1 s fade-out (AUDIO_EDIT_CONFIG)
    expect(validateSnapshot(r.snapshot).ok).toBe(true);
  });

  it('the project schedule skips muted clips and matches audioMix', () => {
    const r = withMusic();
    expect(projectAudioSchedule(r.snapshot, 0, () => 30).map((x) => x.clipId)).toEqual([r.clipId]);
    const muted = { ...r.snapshot, tracks: r.snapshot.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => ({ ...c, muted: true })) })) };
    expect(projectAudioSchedule(muted, 0, () => 30)).toEqual([]);
  });
});

// Media Lab v2 내보내기 확인 (ML-025 · MLX01 · MLX02 · MLM04) — DB 없이
import { describe, expect, it } from 'vitest';
import { MEDIA_ASPECTS } from '../src/lib/media-config';
import { EXPORT_LIMITS, SNS_SAFE_ZONES, fillCopy, outsideEdges, runExportChecks, type CheckItem, type ExportCapability, type ExportCheckInput } from '../src/lib/media-export';

const chrome: ExportCapability = { mp4: { max: '1080p' }, webm: true, still: true, mobile: false, audio: { mp4: true, webm: true }, reasons: [] };
const base = (over: Partial<ExportCheckInput> = {}): ExportCheckInput => ({
  aspect: '9:16', durationFrames: 600, fps: 30,
  requested: { format: 'mp4', quality: '1080p', fps: 30 },
  assets: [
    { id: 'm1', kind: 'model', status: 'ready', name: 'Steampunk Elephant' },
    { id: 'p1', kind: 'image', status: 'ready', name: 'beach-01.jpg' },
    { id: 'p2', kind: 'image', status: 'ready', name: 'beach-02.jpg' },
    { id: 'p3', kind: 'image', status: 'ready', name: 'beach-03.jpg' },
    { id: 'a1', kind: 'audio', status: 'ready', name: 'loop.mp3' },
  ],
  text: [{ id: 't1', label: 'Title', box: { x: 0.1, y: 0.4, width: 0.6, height: 0.08 } }],
  model: { version: 4, lockedVersion: 4, newerVersionExists: false },
  audio: { present: true, rightsConfirmed: true },
  capability: chrome,
  ...over,
});
const text = (x: CheckItem) => fillCopy(x.title, x.params);
const detail = (x: CheckItem) => (x.detail ? fillCopy(x.detail, x.params) : '');
const byCheck = (items: CheckItem[], c: CheckItem['check']) => items.filter((x) => x.check === c);

describe('export checks', () => {
  it('everything fine (MLX01): all ok, in the design order, can start', () => {
    const r = runExportChecks(base());
    expect(r.canStart).toBe(true);
    expect(r.blocker).toBeNull();
    expect(r.items.map((x) => x.id)).toEqual(['files', 'safe_zone', 'browser', 'model_version', 'music_rights']);
    expect(r.items.every((x) => x.state === 'ok')).toBe(true);
    expect(r.items.map(text)).toEqual(['All files are here', 'Text stays inside the safe zone', 'Your browser can make this video', 'Model version v4 is locked for this video', 'I own this music or have permission to use it.']);
    expect(detail(r.items[0]!)).toBe('1 model · 3 photos · 1 music file');
    expect(r.items[0]!.counts).toEqual({ model: 1, image: 3, audio: 1 });
    expect(detail(r.items[2]!)).toBe('MP4 (H.264), 1080 × 1920, 30 fps');
    expect(r.estimate?.basis).toBe('estimate');
  });

  it('needs attention (MLX02): missing photo blocks and is named; safe zone and 1080p only warn', () => {
    const r = runExportChecks(base({
      assets: [...base().assets.filter((a) => a.id !== 'p2'), { id: 'p2', kind: 'image', status: 'missing', name: 'beach-02.jpg' }],
      text: [{ id: 't1', label: 'Title', box: { x: 0.08, y: 0.86, width: 0.6, height: 0.08 } }],
      capability: { ...chrome, mp4: { max: '720p' }, reasons: ['no_avc_1080p'] },
    }));
    expect(r.canStart).toBe(false);
    const [miss] = byCheck(r.items, 'files');
    expect(miss).toMatchObject({ id: 'files:p2', state: 'error', action: { kind: 'replace_asset', label: 'Replace', targetId: 'p2' } });
    expect(text(miss!)).toBe('A photo is missing');
    expect(detail(miss!)).toBe('beach-02.jpg was removed from Media. Replace it or delete the clip.');
    expect(r.blocker && fillCopy(r.blocker.text, r.blocker.params)).toBe('Fix the missing photo first.');
    const [zone] = byCheck(r.items, 'safe_zone');
    expect(zone).toMatchObject({ state: 'warn', action: { kind: 'fix_text', label: 'Fix', targetId: 't1' } });
    expect(text(zone!)).toBe('Title is outside the safe zone');
    expect(detail(zone!)).toBe('Some apps cover the lower part of a vertical video.');
    const [browser] = byCheck(r.items, 'browser');
    expect(browser).toMatchObject({ state: 'warn', title: 'This browser can’t make 1080p', action: { kind: 'set_quality', value: '720p' } });
    expect(detail(browser!)).toBe('It can make 720p MP4. For 1080p, try Chrome or Edge on a computer.');
  });

  it('warnings alone never block', () => {
    const r = runExportChecks(base({ text: [{ id: 't1', box: { x: 0.9, y: 0.95, width: 0.3, height: 0.1 } }], capability: { ...chrome, mp4: { max: 'none' }, reasons: ['no_webcodecs'] } }));
    expect(r.items.some((x) => x.state === 'warn')).toBe(true);
    expect(r.items.some((x) => x.state === 'error')).toBe(false);
    expect(r.canStart).toBe(true);
  });

  it('every asset problem is an error naming the file', () => {
    const r = runExportChecks(base({ assets: [
      { id: 'm1', kind: 'model', status: 'processing', name: 'Elephant' },
      { id: 'a1', kind: 'audio', status: 'missing', name: 'loop.mp3' },
      { id: 'v1', kind: 'video', status: 'expired', name: 'clip.mp4' },
      { id: 'p1', kind: 'image', status: 'failed', name: 'bad.png' },
    ] }));
    const files = byCheck(r.items, 'files');
    expect(files.map((x) => [x.id, x.state])).toEqual([['files:m1', 'error'], ['files:a1', 'error'], ['files:v1', 'error'], ['files:p1', 'error']]);
    expect(files.map(text)).toEqual(['The 3D model is still converting', 'The music file is missing', 'clip.mp4 is no longer available', 'We couldn’t read bad.png']);
    expect(fillCopy(r.blocker!.text, r.blocker!.params)).toBe('Wait for the 3D model to finish converting.');
    expect(r.canStart).toBe(false);
  });

  it('asset names never leak links or tokens into the copy', () => {
    const r = runExportChecks(base({ assets: [{ id: 'p1', kind: 'image', status: 'missing', name: 'https://cdn.example.com/u/beach-02.jpg?X-Amz-Signature=abcDEF1234567890abcdef1234567890&token=lefa_secretsecret' }] }));
    const s = detail(byCheck(r.items, 'files')[0]!);
    expect(s).toBe('beach-02.jpg was removed from Media. Replace it or delete the clip.');
    expect(s).not.toMatch(/https?:|Signature|token|lefa_/);
  });

  it('music: required only when audio is present, error until confirmed, ignored for stills', () => {
    const off = runExportChecks(base({ audio: { present: true, rightsConfirmed: false } }));
    const [m] = byCheck(off.items, 'music_rights');
    expect(m).toMatchObject({ state: 'error', title: 'Confirm the music before exporting', action: { kind: 'confirm_rights' } });
    expect(off.canStart).toBe(false);
    expect(fillCopy(off.blocker!.text)).toBe('Confirm the music first.');
    expect(byCheck(runExportChecks(base({ audio: { present: false, rightsConfirmed: false } })).items, 'music_rights')).toEqual([]);
    const still = runExportChecks(base({ requested: { format: 'png', quality: '1080p', fps: 30 }, audio: { present: true, rightsConfirmed: false } }));
    expect(byCheck(still.items, 'music_rights')).toEqual([]);
    expect(still.canStart).toBe(true);
    expect(still.estimate).toBeNull();
    expect(detail(byCheck(still.items, 'browser')[0]!)).toBe('PNG, 1080 × 1920');
  });

  it('music needs a browser that can encode it into the box it will make — refused up front with a way out', () => {
    const noMusic: ExportCapability = { ...chrome, audio: { mp4: false, webm: false } };
    // Safari before 26: video yes, music no → error with “save a still image”; without music the same browser is fine
    const safari = byCheck(runExportChecks(base({ capability: { ...noMusic, webm: false } })).items, 'browser')[0]!;
    expect([safari.state, safari.title, safari.action?.kind, safari.action?.value]).toEqual(['error', 'This browser can’t add music to videos', 'set_format', 'png']);
    expect(safari.detail).toBe('Take the music out in the editor, save a still image, or use Chrome or Edge on a computer.');
    expect(byCheck(runExportChecks(base({ capability: { ...noMusic, webm: false }, audio: { present: false, rightsConfirmed: false } })).items, 'browser')[0]!.state).toBe('ok');
    const blocked = runExportChecks(base({ capability: noMusic }));
    expect(blocked.canStart).toBe(false);
    expect(fillCopy(blocked.blocker!.text)).toBe('Take the music out or save a still image first.');
    // a phone or tablet says “this device”
    expect(text(byCheck(runExportChecks(base({ capability: { ...noMusic, mobile: true, mp4: { max: '720p' } } })).items, 'browser')[0]!)).toBe('This device can’t add music to videos');
    // music only in WebM: MP4 is refused with “Make WebM”, WebM goes through
    const webmOnly: ExportCapability = { ...chrome, audio: { mp4: false, webm: true } };
    const mp4 = byCheck(runExportChecks(base({ capability: webmOnly })).items, 'browser')[0]!;
    expect([mp4.state, mp4.title, mp4.action?.label, mp4.action?.value]).toEqual(['error', 'This browser can’t add music to an MP4', 'Make WebM', 'webm']);
    expect(byCheck(runExportChecks(base({ capability: webmOnly, requested: { format: 'webm', quality: '1080p', fps: 30 } })).items, 'browser')[0]!.state).toBe('ok');
    // WebM picked but not possible: the export falls back to MP4 — so MP4 music is what counts
    const fallback = runExportChecks(base({ capability: { ...chrome, webm: false, audio: { mp4: false, webm: false } }, requested: { format: 'webm', quality: '1080p', fps: 30 } }));
    expect(byCheck(fallback.items, 'browser')[0]!.state).toBe('error');
    // MP4 not possible here: the export makes WebM — WebM music is enough
    expect(byCheck(runExportChecks(base({ capability: { ...webmOnly, mp4: { max: 'none' } } })).items, 'browser')[0]!.state).toBe('warn');
    // stills never need music encoding
    expect(byCheck(runExportChecks(base({ capability: noMusic, requested: { format: 'png', quality: '1080p', fps: 30 } })).items, 'browser')[0]!.state).toBe('ok');
  });

  it('model version: locked is ok; a newer version is information, not a warning', () => {
    const r = runExportChecks(base({ model: { version: 5, lockedVersion: 4, newerVersionExists: true } }));
    const [m] = byCheck(r.items, 'model_version');
    expect(m!.state).toBe('ok');
    expect(text(m!)).toBe('Model version v4 is locked for this video');
    expect(detail(m!)).toBe('The work has a newer model: v5. This video keeps v4 until you switch.');
    expect(fillCopy(m!.action!.label, m!.params)).toBe('Switch to v5…');
    expect(text(byCheck(runExportChecks(base({ model: { version: 5, lockedVersion: null, newerVersionExists: false } })).items, 'model_version')[0]!)).toBe('Model version v5 will be locked for this video');
    // 사진 · 영상만인 프로젝트
    expect(byCheck(runExportChecks(base({ model: null, assets: [] })).items, 'model_version')).toEqual([]);
  });

  it('browser: phone copy, MP4 → WebM fallback warns, nothing at all blocks with a still option', () => {
    const phone = byCheck(runExportChecks(base({ capability: { ...chrome, mp4: { max: '720p' }, mobile: true, reasons: ['mobile'] } })).items, 'browser')[0]!;
    expect([phone.state, phone.title, phone.detail]).toEqual(['warn', 'This device can make up to 720p', 'For 1080p, use Chrome or Edge on a computer.']);
    const webm = byCheck(runExportChecks(base({ capability: { ...chrome, mp4: { max: 'none' }, reasons: ['no_avc'] } })).items, 'browser')[0]!;
    expect([webm.state, webm.title, webm.action?.value]).toEqual(['warn', 'This browser can’t make MP4 here', 'webm']);
    const none = runExportChecks(base({ capability: { ...chrome, mp4: { max: 'none' }, webm: false, reasons: ['no_webcodecs', 'no_webm'] } }));
    const b = byCheck(none.items, 'browser')[0]!;
    expect([b.state, b.title, b.action?.kind, b.action?.value]).toEqual(['error', 'This browser can’t make videos', 'set_format', 'png']);
    expect(none.canStart).toBe(false);
    // 720p를 골랐으면 720p까지 되는 브라우저는 ok
    expect(byCheck(runExportChecks(base({ requested: { format: 'mp4', quality: '720p', fps: 24 }, capability: { ...chrome, mp4: { max: '720p' } } })).items, 'browser')[0]).toMatchObject({ state: 'ok', params: { width: '720', height: '1280', fps: 24 } });
    // 아직 모른다 → 경고만
    expect(byCheck(runExportChecks(base({ capability: null })).items, 'browser')[0]!.state).toBe('warn');
    // WebGL2가 없으면 3D가 있는 프로젝트는 막는다
    const gl = runExportChecks(base({ capability: { mp4: { max: 'none' }, webm: false, still: true, mobile: false, audio: { mp4: false, webm: false }, reasons: ['no_webgl2'] } }));
    expect(byCheck(gl.items, 'browser')[0]!.state).toBe('error');
    expect(fillCopy(gl.blocker!.text)).toBe('Turn on 3D graphics first.');
  });

  it('length and size limits use the exported placeholder constants', () => {
    expect(EXPORT_LIMITS.placeholder).toBe(true);
    const long = runExportChecks(base({ durationFrames: (EXPORT_LIMITS.maxSeconds + 15) * 30 }));
    const [len] = byCheck(long.items, 'length');
    expect(len!.state).toBe('error');
    expect(detail(len!)).toBe(`Videos can be up to ${EXPORT_LIMITS.maxSeconds} seconds. This one is ${EXPORT_LIMITS.maxSeconds + 15} seconds. Shorten a scene to export it.`);
    expect(long.canStart).toBe(false);
    expect(byCheck(runExportChecks(base({ durationFrames: EXPORT_LIMITS.maxSeconds * 30 })).items, 'length')).toEqual([]);
    expect(byCheck(runExportChecks(base({ durationFrames: 10 })).items, 'length')[0]).toMatchObject({ state: 'error', title: 'This video is too short' });
    // 길이를 프로젝트 fps로 세고 출력 fps로 바꾼다: 24fps 프로젝트 480프레임 = 20초
    expect(runExportChecks(base({ durationFrames: 480, fps: 24 })).estimate).toMatchObject({ frames: 600, seconds: 20 });
    // 크기 경고: 어림이 warnAboveMB를 넘으면 경고 (어림이라 그것만으로는 막지 않는다)
    const big = runExportChecks(base({ durationFrames: EXPORT_LIMITS.maxSeconds * 30 }));
    expect(big.estimate!.sizeMB).toBeGreaterThan(EXPORT_LIMITS.warnAboveMB);
    expect(byCheck(big.items, 'size')[0]).toMatchObject({ state: 'warn', action: { kind: 'set_quality', value: '720p' } });
    expect(big.canStart).toBe(true);
    expect(runExportChecks(base()).estimate!.sizeMB).toBeLessThanOrEqual(EXPORT_LIMITS.warnAboveMB);
    expect(byCheck(runExportChecks(base()).items, 'size')).toEqual([]);
  });

  it('monthly limit reached: blocks with the plain-English limit copy', () => {
    const r = runExportChecks(base({ quota: { reached: true, limit: 3 } }));
    const [l] = byCheck(r.items, 'limit');
    expect(text(l!)).toBe('You’ve used all 3 videos this month');
    expect(detail(l!)).toBe('Images and editing still work. The limit resets on the first of the month. Founding Creators get more.');
    expect(r.canStart).toBe(false);
    const img = byCheck(runExportChecks(base({ requested: { format: 'jpg', quality: '1080p', fps: 30 }, quota: { reached: true, limit: null } })).items, 'limit')[0]!;
    expect(text(img)).toBe('You’ve used all your images this month');
    expect(byCheck(runExportChecks(base({ quota: { reached: false, limit: 3 } })).items, 'limit')).toEqual([]);
  });
});

describe('SNS safe zones', () => {
  it('every aspect has a zone; vertical is stricter at the bottom and right', () => {
    expect(SNS_SAFE_ZONES.placeholder).toBe(true);
    for (const a of MEDIA_ASPECTS) {
      const z = SNS_SAFE_ZONES[a];
      for (const v of [z.top, z.right, z.bottom, z.left]) expect(v > 0 && v < 0.5).toBe(true);
    }
    expect(SNS_SAFE_ZONES['9:16'].bottom).toBeGreaterThan(SNS_SAFE_ZONES['1:1'].bottom);
    expect(SNS_SAFE_ZONES['9:16'].right).toBeGreaterThan(SNS_SAFE_ZONES['16:9'].right);
  });

  it('the same low caption is outside on 9:16 but inside on 1:1 and 16:9', () => {
    const caption = { x: 0.1, y: 0.78, width: 0.5, height: 0.08 };
    expect(outsideEdges(caption, '9:16')).toEqual(['bottom']);
    expect(outsideEdges(caption, '1:1')).toEqual([]);
    expect(outsideEdges(caption, '16:9')).toEqual([]);
    expect(outsideEdges({ x: 0.1, y: 0.9, width: 0.5, height: 0.08 }, '4:5')).toEqual(['bottom']); // 4:5 아래 여백은 장면 안전영역과 같은 64px (4.7%)
    expect(outsideEdges({ x: 0.5, y: 0.5, width: 0.45, height: 0.05 }, '9:16')).toEqual(['right']);
    expect(outsideEdges({ x: 0.2, y: 0.02, width: 0.5, height: 0.05 }, '9:16')).toEqual(['top']);
    expect(outsideEdges({ x: 0, y: 0.4, width: 0.5, height: 0.05 }, '16:9')).toEqual(['left']);
  });

  it('only text laid out for this aspect is checked; non-vertical copy says edges', () => {
    const t = [{ id: 'a', aspect: '16:9' as const, label: 'CTA', box: { x: 0, y: 0, width: 1, height: 1 } }, { id: 'b', aspect: '9:16' as const, box: { x: 0.1, y: 0.4, width: 0.5, height: 0.05 } }];
    expect(runExportChecks(base({ text: t })).items.find((x) => x.check === 'safe_zone')).toMatchObject({ id: 'safe_zone', state: 'ok' });
    const wide = runExportChecks(base({ aspect: '16:9', text: t })).items.filter((x) => x.check === 'safe_zone');
    expect(wide.map((x) => [x.id, fillCopy(x.title, x.params), x.detail])).toEqual([['safe_zone:a', 'CTA is outside the safe zone', 'Some apps crop the edges of the picture.']]);
  });
});

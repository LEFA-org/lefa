// 이 브라우저가 무엇을 만들 수 있는지 (ML-026 · MLX02 · MLM04) — 가짜 전역으로
import { describe, expect, it } from 'vitest';
import { DEVICE_720P_NOTE, LOW_MEMORY_GB, decideCapability, isMobile, maxQualityNote, probeCapability, type CapabilityEnv } from '../src/lib/media-export';

type Cfg = { codec: string; width: number; height: number };
/** 가짜 VideoEncoder: ok(코덱, 크기)가 참인 것만 된다 */
const encoder = (ok: (c: Cfg) => boolean): NonNullable<CapabilityEnv['VideoEncoder']> => ({ isConfigSupported: async (c) => ({ supported: ok(c) }) });
/** 가짜 AudioEncoder: ok(코덱 문자열)가 참인 것만 된다 */
const audioEncoder = (ok: (codec: string) => boolean): NonNullable<CapabilityEnv['AudioEncoder']> => ({ isConfigSupported: async (c) => ({ supported: ok(c.codec) }) });
const recorder = (webm: boolean) => ({ isTypeSupported: (t: string) => webm && t.startsWith('video/webm') });

const CHROME_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const SAFARI_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

const chrome: CapabilityEnv = {
  VideoEncoder: encoder(() => true), MediaRecorder: recorder(true), canvasCaptureStream: true, webgl2: () => true,
  navigator: { userAgent: CHROME_UA, deviceMemory: 8, maxTouchPoints: 0, userAgentData: { mobile: false } }, mp4Mux: async () => true,
  AudioEncoder: audioEncoder(() => true),
};
// Safari: WebCodecs H.264는 되고 VP9 · VP8 인코딩은 없다. MediaRecorder WebM 없음 (MP4만)
const safari: CapabilityEnv = {
  VideoEncoder: encoder((c) => c.codec.startsWith('avc1')), MediaRecorder: recorder(false), canvasCaptureStream: true, webgl2: () => true,
  navigator: { userAgent: SAFARI_UA, maxTouchPoints: 0 },
};
// 휴대폰: H.264는 720p까지만, 메모리 4GB
const phone: CapabilityEnv = {
  VideoEncoder: encoder((c) => c.codec.startsWith('avc1') && Math.min(c.width, c.height) <= 720), MediaRecorder: recorder(true), canvasCaptureStream: true, webgl2: () => true,
  navigator: { userAgent: ANDROID_UA, deviceMemory: 4, maxTouchPoints: 5, userAgentData: { mobile: true } },
};
// 오래된 Firefox 같은 곳: WebCodecs 없음, MediaRecorder WebM만
const noWebCodecs: CapabilityEnv = { MediaRecorder: recorder(true), canvasCaptureStream: true, webgl2: () => true, navigator: { userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:115.0) Gecko/20100101 Firefox/115.0' } };

const detect = async (env: CapabilityEnv) => decideCapability(await probeCapability(env));

describe('browser capability', () => {
  it('Chrome-like desktop: 1080p MP4, WebM, still', async () => {
    expect(await detect(chrome)).toEqual({ mp4: { max: '1080p' }, webm: true, still: true, mobile: false, audio: { mp4: true, webm: true }, reasons: [] });
  });

  it('Safari-like desktop: 1080p MP4 but no WebM', async () => {
    const c = await detect(safari);
    expect(c.mp4.max).toBe('1080p');
    expect(c.webm).toBe(false);
    expect(c.reasons).toEqual(['no_webm']);
  });

  it('phone-like: 720p MP4 only, marked mobile', async () => {
    const c = await detect(phone);
    expect(c).toMatchObject({ mp4: { max: '720p' }, mobile: true, still: true });
    expect(c.reasons).toContain('no_avc_1080p');
    // 1080p를 인코딩할 수 있는 휴대폰도 720p로 (MLM04 "This device can make up to 720p")
    const strong = await detect({ ...phone, VideoEncoder: encoder(() => true) });
    expect(strong.mp4.max).toBe('720p');
    expect(strong.reasons).toContain('mobile');
  });

  it('no WebCodecs: no video — MediaRecorder alone is not offered (the v2 export encodes with WebCodecs only)', async () => {
    const c = await detect(noWebCodecs);
    expect(c).toMatchObject({ mp4: { max: 'none' }, webm: false, still: true });
    expect(c.reasons).toEqual(['no_webcodecs', 'no_webm']);
    const nothing = await detect({ ...noWebCodecs, MediaRecorder: undefined });
    expect(nothing).toMatchObject({ mp4: { max: 'none' }, webm: false, still: true });
    expect(nothing.reasons).toEqual(['no_webcodecs', 'no_webm']);
  });

  it('low device memory caps 1080p to 720p', async () => {
    const c = await detect({ ...chrome, navigator: { ...chrome.navigator, deviceMemory: LOW_MEMORY_GB / 2 } });
    expect(c.mp4.max).toBe('720p');
    expect(c.reasons).toContain('low_memory');
    expect((await detect({ ...chrome, navigator: { userAgent: CHROME_UA } })).mp4.max).toBe('1080p'); // 모르면 막지 않는다
  });

  it('no WebGL2: no video at all, still stays true', async () => {
    const c = await detect({ ...chrome, webgl2: () => false });
    expect(c).toMatchObject({ mp4: { max: 'none' }, webm: false, still: true });
    expect(c.reasons).toContain('no_webgl2');
  });

  it('MP4 mux missing or probes that throw count as "can’t"', async () => {
    expect((await detect({ ...chrome, mp4Mux: async () => false })).reasons).toContain('no_mp4_mux');
    expect((await detect({ ...chrome, mp4Mux: async () => { throw new Error('chunk failed'); } })).mp4.max).toBe('none');
    const throwing: CapabilityEnv = { ...chrome, VideoEncoder: { isConfigSupported: async () => { throw new TypeError('bad config'); } }, webgl2: () => { throw new Error('no'); } };
    expect(await detect(throwing)).toMatchObject({ mp4: { max: 'none' }, webm: false });
  });

  it('an injected canEncode (mediabunny on the web) wins over the raw VideoEncoder probe', async () => {
    const seen: string[] = [];
    const c = await detect({ ...chrome, canEncode: async (codec, s) => { seen.push(`${codec}@${s.width}x${s.height}`); return codec === 'avc' && s.width <= 720; } });
    expect(c.mp4.max).toBe('720p');
    expect(seen).toContain('avc@1080x1920');
    expect(seen).toContain('avc@720x1280');
  });

  it('mobile detection: UA-CH, phone UAs and iPadOS posing as a Mac', () => {
    expect(isMobile({ userAgentData: { mobile: true } })).toBe(true);
    expect(isMobile({ userAgent: IPHONE_UA })).toBe(true);
    expect(isMobile({ userAgent: ANDROID_UA })).toBe(true);
    expect(isMobile({ userAgent: SAFARI_UA, maxTouchPoints: 5 })).toBe(true);
    expect(isMobile({ userAgent: SAFARI_UA, maxTouchPoints: 0 })).toBe(false);
    expect(isMobile({ userAgent: CHROME_UA, userAgentData: { mobile: false } })).toBe(false);
    expect(isMobile(undefined)).toBe(false);
  });

  it('says up front when videos stop at 720p: “this device” for phones, tablets and low memory, “this browser” otherwise', async () => {
    const ipad = await detect({ ...phone, navigator: { userAgent: SAFARI_UA, maxTouchPoints: 5 }, VideoEncoder: encoder(() => true) });
    expect(ipad.mobile).toBe(true);
    expect(maxQualityNote(ipad)).toBe('This device can make videos up to 720p.');
    expect(maxQualityNote(await detect(phone))).toBe(DEVICE_720P_NOTE);
    expect(maxQualityNote(await detect({ ...chrome, navigator: { ...chrome.navigator, deviceMemory: LOW_MEMORY_GB / 2 } }))).toBe(DEVICE_720P_NOTE);
    expect(maxQualityNote(await detect({ ...chrome, canEncode: async (codec, s) => codec === 'avc' && s.width <= 720 }))).toBe('This browser can make videos up to 720p.');
    // 1080p가 되거나 영상이 아예 안 되면 미리 말하지 않는다 (확인 목록이 말한다)
    expect(maxQualityNote(await detect(chrome))).toBeNull();
    expect(maxQualityNote(await detect(noWebCodecs))).toBeNull();
    // 어떤 문구도 "phone"이라고 하지 않는다 (iPad도 들어간다)
    for (const s of [maxQualityNote(ipad), DEVICE_720P_NOTE]) expect(s).not.toMatch(/phone/i);
  });

  describe('music (O8: the export needs AudioEncoder for AAC/Opus — checked up front, not mid-export)', () => {
    it('Safari before 26 (no AudioEncoder): video yes, music no', async () => {
      const c = await detect(safari);
      expect(c.mp4.max).toBe('1080p');
      expect(c.audio).toEqual({ mp4: false, webm: false });
      expect(c.reasons).toEqual(['no_webm']); // music is its own field, not a reason that changes the video wording
    });

    it('Safari 26 (AudioEncoder with AAC): music in MP4; no WebM video, so no WebM music either', async () => {
      const c = await detect({ ...safari, AudioEncoder: audioEncoder((codec) => codec.startsWith('mp4a')) });
      expect(c.audio).toEqual({ mp4: true, webm: false });
    });

    it('Opus alone is enough for both boxes; Vorbis alone only for WebM', async () => {
      expect((await detect({ ...chrome, AudioEncoder: audioEncoder((c) => c === 'opus') })).audio).toEqual({ mp4: true, webm: true });
      expect((await detect({ ...chrome, AudioEncoder: audioEncoder((c) => c === 'vorbis') })).audio).toEqual({ mp4: false, webm: true });
    });

    it('no video means no music; probes that throw count as “can’t”; an injected canEncodeAudio (mediabunny) wins', async () => {
      expect((await detect({ ...chrome, webgl2: () => false })).audio).toEqual({ mp4: false, webm: false });
      expect((await detect(noWebCodecs)).audio).toEqual({ mp4: false, webm: false });
      expect((await detect({ ...chrome, AudioEncoder: { isConfigSupported: async () => { throw new TypeError('bad'); } } })).audio).toEqual({ mp4: false, webm: false });
      const seen: string[] = [];
      const c = await detect({ ...chrome, canEncodeAudio: async (codec) => { seen.push(codec); return codec === 'aac'; } });
      expect(c.audio).toEqual({ mp4: true, webm: false });
      expect(seen.sort()).toEqual(['aac', 'opus', 'opus', 'vorbis']);
    });
  });
});

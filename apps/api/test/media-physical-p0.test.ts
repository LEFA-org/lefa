// 실물 창작자 P0 단위 테스트 (순수): 사진 풀 크기 계산 · 한꺼번에 들고 있는 그림 수 한도 · HEIC 이유 · MOV 받기 · HEVC 코덱 이름
import { describe, expect, it } from 'vitest';
import { BitmapCache, maxMediaZoom, photoDecodeSize } from '../src/lib/media-export/photo-decode';
import { HEIC_REFUSED, HEVC_NOTICE, VIDEO_UNREADABLE, groupRefusals, isHevcCodec, phoneFormatRefusal } from '../src/lib/media-physical-config';
import { CATALOGS } from '../../web/src/i18n';
import { UPLOAD_ACCEPT, UPLOAD_RULES, uploadKindOf } from '../src/lib/media-project-config';

describe('photoDecodeSize', () => {
  const portrait = { width: 1080, height: 1920 };
  it('shrinks a 12 MP photo (4000×3000) to 1.5× the output long side', () => {
    // 세로 출력(1080×1920)을 채우는 데는 0.64배(1920 / 3000)면 되지만 긴 변 규칙 1.5 × 1920 / 4000 = 0.72배가 더 커서 그것을 쓴다
    expect(photoDecodeSize({ width: 4000, height: 3000 }, portrait)).toEqual({ width: 2880, height: 2160 });
  });
  it('keeps the long side at 1.5× the output long side when the photo matches the output aspect', () => {
    expect(photoDecodeSize({ width: 3000, height: 4000 }, portrait)).toEqual({ width: 2160, height: 2880 });
    expect(photoDecodeSize({ width: 6000, height: 4000 }, { width: 1920, height: 1080 })).toEqual({ width: 2880, height: 1920 });
  });
  it('never decodes smaller than the picture drawn at the strongest zoom (no upscaling when drawn)', () => {
    // 16:9 사진(3840×2160)을 세로 1080×1920에 채우고 1.08배 확대: 그려지는 높이 = 1920 × 1.08 = 2073.6 → 풀 높이가 그보다 작으면 늘려 그리게 된다
    const to = photoDecodeSize({ width: 3840, height: 2160 }, portrait, 1.08)!;
    expect(to.height).toBeGreaterThanOrEqual(Math.round(1920 * 1.08) - 1);
    expect(to.width / to.height).toBeCloseTo(3840 / 2160, 2);
  });
  it('returns null when the photo is already small enough (decode as is, never enlarge)', () => {
    expect(photoDecodeSize({ width: 1600, height: 1200 }, portrait)).toBeNull();
    expect(photoDecodeSize({ width: 800, height: 600 }, { width: 1080, height: 1080 })).toBeNull();
  });
  it('ignores bad sizes and zoom below 1', () => {
    expect(photoDecodeSize({ width: 0, height: 100 }, portrait)).toBeNull();
    expect(photoDecodeSize({ width: 4000, height: 3000 }, { width: 0, height: 0 })).toBeNull();
    expect(photoDecodeSize({ width: 4000, height: 3000 }, portrait, 0.5)).toEqual(photoDecodeSize({ width: 4000, height: 3000 }, portrait, 1));
  });
  it('a thumbnail asks for far fewer pixels than the export', () => {
    const t = photoDecodeSize({ width: 4000, height: 3000 }, { width: 160, height: 90 })!;
    expect(t.width * t.height).toBeLessThan(0.01 * 4000 * 3000);
  });
  it('40 photos of 12 MP: pixels after decode, with and without the cap', () => {
    const to = photoDecodeSize({ width: 4000, height: 3000 }, portrait)!;
    const each = to.width * to.height * 4;
    expect(each).toBeLessThan(4000 * 3000 * 4 * 0.6);
    expect(each * 40).toBeLessThan(4000 * 3000 * 4 * 40 * 0.6); // 줄여 풀기만으로도 절반 아래
    expect(each * 6).toBeLessThan(160 * 1024 * 1024); // 한도 6장 × 약 25 MB
  });
});

describe('maxMediaZoom', () => {
  it('is the largest zoom any scene uses, at least 1', () => {
    expect(maxMediaZoom([])).toBe(1);
    expect(maxMediaZoom([{ mediaMotion: null }, { mediaMotion: { zoomFrom: 1, zoomTo: 1.08 } }, { mediaMotion: { zoomFrom: 1.5, zoomTo: 0.8 } }])).toBe(1.5);
    expect(maxMediaZoom([{ mediaMotion: { zoomFrom: 0.8, zoomTo: 0.9 } }])).toBe(1);
  });
});

describe('BitmapCache', () => {
  const make = (max: number) => {
    const closed: string[] = []; const loads: string[] = [];
    const cache = new BitmapCache<string>(async (id) => { loads.push(id); return `bmp:${id}`; }, (v) => { closed.push(v); }, max);
    return { cache, closed, loads };
  };
  it('holds at most max bitmaps and closes the least recently used first', async () => {
    const { cache, closed } = make(3);
    for (const id of ['a', 'b', 'c', 'd', 'e']) await cache.get(id);
    expect(cache.size).toBe(3); expect(cache.peak).toBe(3);
    expect(closed).toEqual(['bmp:a', 'bmp:b']);
  });
  it('a hit refreshes the entry so a recently used photo is kept', async () => {
    const { cache, closed, loads } = make(2);
    await cache.get('a'); await cache.get('b'); await cache.get('a'); await cache.get('c');
    expect(closed).toEqual(['bmp:b']);
    expect(loads).toEqual(['a', 'b', 'c']);
    await cache.get('b'); // 닫힌 것은 다시 푼다
    expect(loads).toEqual(['a', 'b', 'c', 'b']);
  });
  it('decodes a photo once when asked twice at the same time, and 40 sequential photos never exceed the cap', async () => {
    const { cache, loads } = make(6);
    const [x, y] = await Promise.all([cache.get('p'), cache.get('p')]);
    expect(x).toBe(y); expect(loads).toEqual(['p']);
    for (let i = 0; i < 40; i++) await cache.get(`photo-${i}`);
    expect(cache.peak).toBeLessThanOrEqual(6); expect(cache.size).toBe(6); expect(cache.decodes).toBe(41);
  });
  it('closes everything on clear, including one still being decoded', async () => {
    const closed: string[] = []; let release!: () => void;
    const cache = new BitmapCache<string>((id) => new Promise((res) => { release = () => res(`bmp:${id}`); }), (v) => { closed.push(v); }, 2);
    const slow = cache.get('slow'); cache.clear(); release(); await slow;
    expect(closed).toEqual(['bmp:slow']); expect(cache.size).toBe(0);
    const { cache: c2, closed: cl2 } = make(3); await c2.get('a'); await c2.get('b'); c2.clear();
    expect(cl2.sort()).toEqual(['bmp:a', 'bmp:b']);
  });
  it('a failed decode is not cached and can be tried again', async () => {
    let n = 0; const cache = new BitmapCache<string>(async () => { if (n++ === 0) throw new Error('bad'); return 'ok'; }, () => {}, 2);
    await expect(cache.get('x')).rejects.toThrow('bad');
    await expect(cache.get('x')).resolves.toBe('ok');
  });
});

describe('HEIC / MOV / HEVC wording and checks', () => {
  const f = (name: string, type: string, size = 1000) => ({ name, type, size });
  it('uploadKindOf names the reason for HEIC instead of the generic “isn’t a photo”', () => {
    expect(uploadKindOf(f('IMG_0001.HEIC', 'image/heic'))).toEqual({ ok: false, error: HEIC_REFUSED, params: { name: 'IMG_0001.HEIC' } });
    expect(uploadKindOf(f('a.heif', ''))).toMatchObject({ ok: false, error: HEIC_REFUSED });
    expect(uploadKindOf(f('renamed.jpg', 'image/heic'))).toMatchObject({ ok: false, error: HEIC_REFUSED });
  });
  it('takes an iPhone MOV as a video like an MP4 (the server checks the file head), within the same size limit', () => {
    expect(uploadKindOf(f('IMG_0002.MOV', 'video/quicktime'))).toEqual({ ok: true, kind: 'video' });
    expect(uploadKindOf(f('clip.mov', 'video/quicktime'), ['image', 'video'])).toEqual({ ok: true, kind: 'video' });
    expect(phoneFormatRefusal(f('IMG_0002.MOV', 'video/quicktime'))).toBeNull();
    expect(uploadKindOf(f('big.mov', 'video/quicktime', UPLOAD_RULES.video.maxMB * 1024 * 1024 + 1))).toEqual({ ok: false, error: '{name} is larger than {mb} MB.', params: { name: 'big.mov', mb: UPLOAD_RULES.video.maxMB } });
    expect(uploadKindOf(f('notes.mov', 'text/plain'))).toMatchObject({ ok: false, error: '{name} doesn’t look like the kind of file its name says.' });
  });
  it('a logo spot only talks about photos, a music spot says nothing about HEIC, and plain files still pass', () => {
    expect(uploadKindOf(f('clip.mov', 'video/quicktime'), 'image')).toMatchObject({ ok: false, error: '{name} isn’t a JPEG, PNG, WebP or GIF image.' });
    expect(uploadKindOf(f('a.heic', 'image/heic'), 'audio')).toMatchObject({ ok: false, error: '{name} isn’t an MP3, M4A, WAV or OGG music file.' });
    expect(uploadKindOf(f('a.jpg', 'image/jpeg'))).toEqual({ ok: true, kind: 'image' });
    expect(uploadKindOf(f('a.mp4', 'video/mp4'))).toEqual({ ok: true, kind: 'video' });
    expect(phoneFormatRefusal(f('weekend.heicnotes.txt', 'text/plain'))).toBeNull();
  });
  it('keeps HEIC out of the file picker’s accept list (iOS Safari converts to JPEG only when HEIC is not accepted), and lists MOV', () => {
    expect(UPLOAD_ACCEPT.image).not.toMatch(/hei[cf]/i); expect(UPLOAD_ACCEPT.video).toContain('.mov'); expect(UPLOAD_ACCEPT.video).toContain('video/quicktime');
  });
  it('knows the HEVC codec names and nothing else', () => {
    for (const c of ['hvc1', 'hev1', 'HVC1', 'V_MPEGH/ISO/HEVC']) expect(isHevcCodec(c), c).toBe(true);
    for (const c of ['avc1', 'av01', 'vp09', 'V_VP8', '', null, undefined]) expect(isHevcCodec(c), String(c)).toBe(false);
  });
  it('the notice names the file and the fix', () => {
    expect(HEVC_NOTICE).toContain('{name}'); expect(HEVC_NOTICE).toContain('Most Compatible');
    expect(HEIC_REFUSED).toContain('Most Compatible');
  });
});

describe('HEIC / HEVC / unreadable video lines have Korean and Japanese', () => {
  it('each line is translated, keeps {name}, and the Korean has no “(으)로” placeholder', () => {
    for (const lang of ['ko', 'ja'] as const) for (const key of [HEIC_REFUSED, HEVC_NOTICE, VIDEO_UNREADABLE]) {
      const v = CATALOGS[lang][key]; expect(v, `${lang}: ${key}`).toBeTruthy();
      expect(v).toContain('{name}'); expect(v).not.toContain('(으)로');
    }
  });
});

describe('groupRefusals', () => {
  it('one line per reason: names are gathered (first 3 and “(+n)”), other params are left alone', () => {
    const heic = (n: string) => ({ error: HEIC_REFUSED, params: { name: n } });
    const other = { error: '{name} isn’t a photo (JPEG, PNG, WebP, GIF) or a video (MP4, MOV, WebM).', params: { name: 'm.txt' } };
    expect(groupRefusals([heic('a.heic'), other, heic('b.heic')])).toEqual([{ error: HEIC_REFUSED, params: { name: 'a.heic, b.heic' } }, other]);
    expect(groupRefusals(Array.from({ length: 40 }, (_, i) => heic(`IMG_${i}.HEIC`)))).toEqual([{ error: HEIC_REFUSED, params: { name: 'IMG_0.HEIC, IMG_1.HEIC, IMG_2.HEIC (+37)' } }]);
    const big = { error: '{name} is larger than {mb} MB.', params: { name: 'x.jpg', mb: 20 } };
    expect(groupRefusals([big, big])).toEqual([big, big]);
    expect(groupRefusals([])).toEqual([]);
  });
});

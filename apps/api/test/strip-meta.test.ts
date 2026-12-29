import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { imageSize } from '../src/lib/image';
import { stripImageMetadata } from '../src/lib/strip-meta';

const photo = readFileSync(new URL('../../worker/seed/photos/00.jpg', import.meta.url));
/** EXIF(Orientation + GPS IFD) · XMP · COM 조각을 SOI 바로 뒤에 끼운 JPEG */
function withMetadata(orientation: number | null): Buffer {
  const t = Buffer.alloc(8 + 2 + 2 * 12 + 4 + 2 + 12 + 4); // TIFF: IFD0(Orientation?, GPS 포인터) → GPS IFD(위도 참조 'N')
  t.write('MM', 0, 'latin1'); t.writeUInt16BE(42, 2); t.writeUInt32BE(8, 4);
  const entries = orientation ? 2 : 1; t.writeUInt16BE(entries, 8); let e = 10;
  if (orientation) { t.writeUInt16BE(0x0112, e); t.writeUInt16BE(3, e + 2); t.writeUInt32BE(1, e + 4); t.writeUInt16BE(orientation, e + 8); e += 12; }
  const gps = 8 + 2 + entries * 12 + 4;
  t.writeUInt16BE(0x8825, e); t.writeUInt16BE(4, e + 2); t.writeUInt32BE(1, e + 4); t.writeUInt32BE(gps, e + 8); e += 12; t.writeUInt32BE(0, e);
  t.writeUInt16BE(1, gps); t.writeUInt16BE(0x0001, gps + 2); t.writeUInt16BE(2, gps + 4); t.writeUInt32BE(2, gps + 6); t.write('N\0', gps + 10, 'latin1');
  const seg = (m: number, d: Buffer) => { const h = Buffer.from([0xff, m, 0, 0]); h.writeUInt16BE(d.length + 2, 2); return Buffer.concat([h, d]); };
  const exif = seg(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), t]));
  const xmp = seg(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta><exif:GPSLatitude>37,33.5N</exif:GPSLatitude></x:xmpmeta>', 'latin1'));
  const com = seg(0xfe, Buffer.from('shot at home', 'latin1'));
  return Buffer.concat([photo.subarray(0, 2), exif, xmp, com, photo.subarray(2)]);
}
const sosTail = (b: Buffer) => b.subarray(b.indexOf(Buffer.from([0xff, 0xda])));

describe('stripImageMetadata', () => {
  it('drops GPS, XMP and comments from a JPEG but keeps the rotation and the picture', () => {
    const dirty = withMetadata(6);
    const clean = stripImageMetadata(dirty, 'image/jpeg')!;
    expect(clean.length).toBeLessThan(dirty.length);
    expect(clean.includes(Buffer.from([0x88, 0x25]))).toBe(false); // GPS IFD 포인터
    expect(clean.includes(Buffer.from('GPSLatitude'))).toBe(false);
    expect(clean.includes(Buffer.from('shot at home'))).toBe(false);
    expect(clean.includes(Buffer.from([0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06]))).toBe(true); // Orientation = 6
    expect(sosTail(clean).equals(sosTail(dirty))).toBe(true);
    expect(imageSize(clean)).toEqual(imageSize(photo));
  });
  it('leaves no EXIF at all when the photo is upright', () => {
    const clean = stripImageMetadata(withMetadata(null), 'image/jpeg')!;
    expect(clean.includes(Buffer.from('Exif\0\0', 'latin1'))).toBe(false);
    expect(imageSize(clean)).toEqual(imageSize(photo));
  });
  // 모션 포토(MP4) · 보조 이미지(MPF)는 첫 EOI 뒤에 붙는다 — 거기에도 위치가 있다
  it('cuts a JPEG at its first EOI and drops the MPF index, but keeps the ICC profile', () => {
    const app2 = (body: string) => { const d = Buffer.from(body, 'latin1'); const h = Buffer.from([0xff, 0xe2, 0, 0]); h.writeUInt16BE(d.length + 2, 2); return Buffer.concat([h, d]); };
    const clean0 = stripImageMetadata(photo, 'image/jpeg')!;
    const dirty = Buffer.concat([photo.subarray(0, 2), app2('ICC_PROFILE\0\x01\x01profile'), app2('MPF\0MM\0*index'), photo.subarray(2), withMetadata(6), Buffer.from('ftypmp42 GPSLatitude +37.5')]);
    const clean = stripImageMetadata(dirty, 'image/jpeg')!;
    expect(clean.includes(Buffer.from('GPSLatitude'))).toBe(false);
    expect(clean.includes(Buffer.from('ftypmp42'))).toBe(false);
    expect(clean.includes(Buffer.from('MPF\0', 'latin1'))).toBe(false);
    expect(clean.includes(Buffer.from('ICC_PROFILE'))).toBe(true);
    expect(clean.subarray(-2)).toEqual(Buffer.from([0xff, 0xd9]));
    expect(sosTail(clean).equals(sosTail(clean0))).toBe(true);
  });
  // 여러 번 훑는(progressive) JPEG: 훑기 사이의 표 · 조각을 지나 진짜 EOI까지
  it('walks every scan of a progressive JPEG and drops metadata between scans', () => {
    const seg = (m: number, d: number[] | Buffer) => { const b = Buffer.from(d); const h = Buffer.from([0xff, m, 0, 0]); h.writeUInt16BE(b.length + 2, 2); return Buffer.concat([h, b]); };
    const scan = (data: number[]) => Buffer.concat([seg(0xda, [1, 1, 0, 0, 0x3f, 0]), Buffer.from(data)]);
    const head = Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xc2, [8, 0, 1, 0, 1, 1, 1, 0x11, 0])]);
    const eoi = Buffer.from([0xff, 0xd9]);
    const jpg = Buffer.concat([head, scan([1, 0xff, 0, 2, 0xff, 0xd0, 3]), seg(0xc4, [0, 0]), seg(0xfe, Buffer.from('GPS between scans')), scan([4, 5]), eoi, Buffer.from('GPS after')]);
    expect(stripImageMetadata(jpg, 'image/jpeg')).toEqual(Buffer.concat([head, scan([1, 0xff, 0, 2, 0xff, 0xd0, 3]), seg(0xc4, [0, 0]), scan([4, 5]), eoi]));
  });
  it('refuses a file whose structure it can’t read instead of keeping the original', () => {
    const dirty = withMetadata(6);
    expect(stripImageMetadata(dirty.subarray(0, dirty.length - 2), 'image/jpeg')).toBeNull(); // EOI가 없다
    expect(stripImageMetadata(dirty.subarray(0, 40), 'image/jpeg')).toBeNull(); // 조각이 잘렸다
    expect(stripImageMetadata(Buffer.from([0xff, 0xd8, 0x00, 0x01, 0x02, 0x03]), 'image/jpeg')).toBeNull();
    expect(stripImageMetadata(Buffer.from('not a png at all'), 'image/png')).toBeNull();
    expect(stripImageMetadata(Buffer.from('RIFF\xff\xff\0\0WEBPEXIF\xff\xff\0\0GPS', 'latin1'), 'image/webp')).toBeNull();
  });
  it('drops text and EXIF chunks from a PNG', () => {
    const chunk = (type: string, data: Buffer) => { const h = Buffer.alloc(8); h.writeUInt32BE(data.length, 0); h.write(type, 4, 'latin1'); return Buffer.concat([h, data, Buffer.alloc(4)]); };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(3, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 8; ihdr[9] = 2;
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('tEXt', Buffer.from('Location\0Seoul')), chunk('eXIf', Buffer.from('MM')), chunk('IDAT', Buffer.from([1, 2, 3])), chunk('IEND', Buffer.alloc(0))]);
    const clean = stripImageMetadata(png, 'image/png')!;
    expect(clean.includes(Buffer.from('Seoul'))).toBe(false);
    expect(clean.includes(Buffer.from('eXIf'))).toBe(false);
    expect(clean.includes(Buffer.from('IDAT'))).toBe(true);
    expect(imageSize(clean)).toMatchObject({ width: 3, height: 2 });
  });
  it('drops EXIF and XMP chunks from a WebP and clears their flags', () => {
    const ch = (tag: string, data: Buffer) => { const h = Buffer.alloc(8); h.write(tag, 0, 'latin1'); h.writeUInt32LE(data.length, 4); return Buffer.concat([h, data, data.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]); };
    const vp8x = Buffer.alloc(10); vp8x[0] = 0x0c; vp8x.writeUIntLE(99, 4, 3); vp8x.writeUIntLE(49, 7, 3);
    const body = Buffer.concat([ch('VP8X', vp8x), ch('VP8L', Buffer.from([0x2f, 1, 2, 3, 4])), ch('EXIF', Buffer.from('GPS here')), ch('XMP ', Buffer.from('<xmp/>'))]);
    const head = Buffer.alloc(12); head.write('RIFF', 0, 'latin1'); head.writeUInt32LE(body.length + 4, 4); head.write('WEBP', 8, 'latin1');
    const clean = stripImageMetadata(Buffer.concat([head, body]), 'image/webp')!;
    expect(clean.includes(Buffer.from('GPS here'))).toBe(false);
    expect(clean.includes(Buffer.from('XMP '))).toBe(false);
    expect(clean.readUInt32LE(4)).toBe(clean.length - 8);
    expect(clean[20]! & 0x0c).toBe(0);
    expect(imageSize(clean)).toMatchObject({ width: 100, height: 50 });
  });
});

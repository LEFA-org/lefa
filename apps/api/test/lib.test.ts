import { describe, expect, it } from 'vitest';
import { imageSize } from '../src/lib/image';
import { pinsFor } from '../src/lib/pins';
import { safeNext } from '../src/lib/redirect';
import { compact, profileHref, timeAgo, toneFor } from '../src/lib/view';
import type { CommentData } from '../src/lib/queries/comments';

describe('imageSize', () => {
  it('reads PNG and GIF headers', () => {
    const png = Buffer.alloc(32); png.writeUInt32BE(0x89504e47, 0); png.writeUInt32BE(640, 16); png.writeUInt32BE(480, 20);
    expect(imageSize(png)).toMatchObject({ width: 640, height: 480, mime: 'image/png' });
    const gif = Buffer.from('GIF89a\x20\x00\x10\x00', 'latin1');
    expect(imageSize(Buffer.concat([gif, Buffer.alloc(4)]))).toMatchObject({ width: 32, height: 16, ext: 'gif' });
  });
  it('reads a JPEG start-of-frame', () => {
    // SOI · APP0(길이 4) · SOF0(높이 300, 너비 400)
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x2c, 0x01, 0x90, 0x03]);
    expect(imageSize(jpg)).toMatchObject({ width: 400, height: 300, mime: 'image/jpeg' });
  });
  it('rejects things that are not images, whatever they are called', () => {
    expect(imageSize(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(imageSize(Buffer.from('#!/bin/sh\necho hi'))).toBeNull();
  });
});

describe('safeNext', () => {
  it('only allows same-site paths', () => {
    expect(safeNext('/posts/1?pin=2')).toBe('/posts/1?pin=2');
    for (const bad of ['//evil.com', '/\\evil.com', 'https://evil.com', 'javascript:alert(1)', null, 3]) expect(safeNext(bad)).toBe('/explore');
  });
});

describe('view helpers', () => {
  const now = Date.parse('2026-11-28T12:00:00Z');
  it('formats relative times', () => {
    expect(timeAgo('2026-11-28T11:59:30Z', now)).toBe('now');
    expect(timeAgo('2026-11-28T11:15:00Z', now)).toBe('45m');
    expect(timeAgo('2026-11-28T07:00:00Z', now)).toBe('5h');
    expect(timeAgo('2026-11-25T12:00:00Z', now)).toBe('3d');
    expect(timeAgo('2026-10-01T12:00:00Z', now)).toBe('Oct 1');
    expect(timeAgo('2025-10-01T12:00:00Z', now)).toBe('Oct 1, 2025');
  });
  it('compacts counts', () => { expect([compact(999), compact(1200), compact(1000), compact(25400)]).toEqual(['999', '1.2k', '1k', '25k']); });
  it('gives every user a stable avatar tone and a profile link', () => {
    expect(toneFor('abc')).toBe(toneFor('abc'));
    expect(profileHref({ handle: 'mira', id: 'x' })).toBe('/@mira');
    expect(profileHref({ handle: null, id: 'x' })).toBe('/u/~x');
  });
});

describe('pinsFor', () => {
  const c = (id: string, rev: string | null, n: number, replies: CommentData[] = []): CommentData => ({
    id, body: `c${id}`, createdAt: '', editedAt: null, mine: false, replies, likes: 0, liked: false, hidden: null,
    author: { id: 'u', handle: 'u', displayName: 'U', avatarUrl: null, tone: 'brand' },
    annotation: rev ? { number: n, status: 'open', revisionId: rev, partId: '7', otherPartId: null, anchorKind: 'part', localPoint: [0, 0, 0], localNormal: null, camera: { position: [0, 0, 1], target: [0, 0, 0], fov: 40 }, pose: null, rebase: null, revisionNumber: 1, part: null, originPostId: null } : null,
  });
  it('keeps pins of this version only, in number order, including replies', () => {
    const pins = pinsFor([c('a', 'r2', 3), c('b', 'r1', 1), c('c', null, 0, [c('d', 'r2', 2)])], 'r2');
    expect(pins.map((p) => p.number)).toEqual([2, 3]);
  });
});

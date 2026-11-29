// 외부 가져오기: 자동 묶기 규칙 · Instagram 압축 읽기 (가짜 압축)
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { fixText, instagramPosts, openZip } from '../src/lib/import/archive';
import { firstLine, hashtags, suggestGroups } from '../src/lib/import/group';

// 1×1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const day = (n: number) => new Date(Date.UTC(2026, 10, n));

describe('smart grouping', () => {
  it('groups posts that share distinctive tags and makes the latest one the cover', () => {
    const g = suggestGroups([
      { id: 'a', caption: 'Castle WIP — the keep is up #medievalcastle #lego #moc #castlemoc', takenAt: day(10) },
      { id: 'b', caption: 'Japanese street corner #japanesestreet #lego #moc', takenAt: day(18) },
      { id: 'c', caption: 'Medieval Castle finished!\nFull view. #medievalcastle #castlemoc #lego', takenAt: day(24) },
    ]);
    expect(g).toHaveLength(2);
    const castle = g.find((x) => x.items.length === 2)!;
    expect(castle.items).toEqual([{ id: 'a', role: 'build_log' }, { id: 'c', role: 'cover' }]);
    expect(castle.title).toBe('Medieval Castle finished!');
    expect(castle.category).toBe('Castle');
    expect(castle.tags).toEqual(['medievalcastle', 'castlemoc']);
  });

  it('keeps posts apart when only generic tags match or they are months apart', () => {
    expect(suggestGroups([{ id: 'a', caption: '#lego #moc #afol', takenAt: day(1) }, { id: 'b', caption: '#lego #moc #afol', takenAt: day(2) }])).toHaveLength(2);
    expect(suggestGroups([{ id: 'a', caption: 'Rocket #spacerocket #nasa', takenAt: new Date('2025-01-01') }, { id: 'b', caption: 'Rocket #spacerocket #nasa', takenAt: new Date('2026-01-01') }])).toHaveLength(2);
  });

  it('groups by folder for uploaded photos', () => {
    const g = suggestGroups([{ id: 'a', caption: 'IMG_1', takenAt: null, folder: 'Space Explorer' }, { id: 'b', caption: 'IMG_2', takenAt: null, folder: 'Space Explorer' }, { id: 'c', caption: 'IMG_3', takenAt: null, folder: 'Train' }]);
    expect(g.map((x) => [x.title, x.items.length])).toEqual([['Space Explorer', 2], ['Train', 1]]);
  });

  it('reads captions', () => {
    expect(hashtags('Hi #Castle_MOC and #한옥')).toEqual(['castle_moc', '한옥']);
    expect(firstLine('#lego\n  My build @friend \nmore')).toBe('My build');
  });
});

describe('instagram archive', () => {
  it('fixes Instagram’s mojibake', () => expect(fixText(Buffer.from('성 🏰', 'utf8').toString('latin1'))).toBe('성 🏰'));

  it('reads posts, captions and media paths from a JSON export', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lefa-ig-'));
    const posts = [
      { media: [{ uri: 'media/posts/202611/a.jpg', creation_timestamp: 1795000000, title: Buffer.from('첫 성 #castle', 'utf8').toString('latin1') }] },
      { title: 'Two photos', creation_timestamp: 1795100000, media: [{ uri: 'media/posts/202611/b.jpg' }, { uri: 'media/posts/202611/c.jpg' }] },
    ];
    const zip = zipSync({
      'instagram-me-2026-11-29/your_instagram_activity/media/posts_1.json': strToU8(JSON.stringify(posts)),
      'instagram-me-2026-11-29/personal_information/personal_information/personal_information.json': strToU8(JSON.stringify({ profile_user: [{ string_map_data: { Username: { value: 'brickfox' } } }] })),
      'instagram-me-2026-11-29/media/posts/202611/a.jpg': PNG, 'instagram-me-2026-11-29/media/posts/202611/b.jpg': PNG, 'instagram-me-2026-11-29/media/posts/202611/c.jpg': PNG,
    });
    const path = join(dir, 'a.zip'); writeFileSync(path, zip);
    const z = await openZip(path);
    const r = await instagramPosts(z); z.close();
    expect(r.username).toBe('brickfox');
    expect(r.posts.map((p) => [p.caption, p.media.length])).toEqual([['첫 성 #castle', 1], ['Two photos', 2]]);
    expect(r.posts[0]!.externalId).toBe('ig:1795000000:a.jpg');
  });

  it('explains an HTML export', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lefa-ig-'));
    const path = join(dir, 'b.zip'); writeFileSync(path, zipSync({ 'your_instagram_activity/content/posts_1.html': strToU8('<html/>') }));
    const z = await openZip(path);
    await expect(instagramPosts(z)).rejects.toThrow(/HTML format/); z.close();
  });
});

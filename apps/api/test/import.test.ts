// 외부 가져오기: 자동 묶기 규칙 · Instagram 압축 읽기 (가짜 압축)
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { fixText, openZip } from '../src/lib/import/archive';
import { stripHashtags } from '../src/lib/import/group';
import { files as filesProvider, instagram, instagramCandidates } from '../src/lib/import/providers';
import { firstLine, hashtags, MAX_GROUP_PHOTOS, MAX_GROUP_SPAN_DAYS, suggestGroups } from '../src/lib/import/group';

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

  it('never builds a group bigger than a project can hold, or one that chains posts over years', () => {
    // 같은 고유 태그를 단 게시물 20개 (10장씩, 3주마다) — 한 줄로 이어 붙으면 200장 · 1년이 넘는 묶음이 된다
    const posts = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, caption: `Veloster N build part ${i} #velosterbuild #velostern`, takenAt: new Date(Date.UTC(2022, 0, 1 + i * 21)), photos: 10 }));
    const g = suggestGroups(posts);
    expect(g.length).toBeGreaterThan(1);
    const photos = (x: (typeof g)[number]) => x.items.reduce((n, it) => n + posts.find((p) => p.id === it.id)!.photos, 0);
    for (const x of g) {
      expect(photos(x)).toBeLessThanOrEqual(MAX_GROUP_PHOTOS);
      const ts = x.items.map((it) => posts.find((p) => p.id === it.id)!.takenAt.getTime());
      expect(Math.max(...ts) - Math.min(...ts)).toBeLessThanOrEqual(MAX_GROUP_SPAN_DAYS * 86400_000);
    }
    expect(g.flatMap((x) => x.items).length).toBe(20); // 빠지는 게시물은 없다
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
    const r = await instagramCandidates(z); z.close();
    expect(r.username).toBe('brickfox');
    expect(r.posts.map((p) => [p.caption, p.files.length])).toEqual([['첫 성 #castle', 1], ['Two photos', 2]]);
    expect(r.posts[0]!.externalId).toBe('ig:1795000000:a.jpg');
  });

  it('says why no posts were found: an export without posts, a posts file with nothing in it, a damaged posts file, or not an Instagram file at all', async () => {
    const run = async (files: Record<string, Uint8Array>) => {
      const path = join(mkdtempSync(join(tmpdir(), 'lefa-ig-')), 'w.zip'); writeFileSync(path, zipSync(files));
      const z = await openZip(path);
      try { await instagramCandidates(z); return ''; } catch (e) { return (e as Error).message; } finally { z.close(); }
    };
    // 내려받을 때 콘텐츠를 빼서 게시물이 없는 내보내기 (활동 · 팔로워 · 좋아요만, your_posts에는 아바타 그림뿐)
    const noContent = await run({ 'your_instagram_activity/likes/liked_posts.json': strToU8('[]'), 'your_instagram_activity/posts/media/your_posts/1.png': PNG, 'connections/followers_and_following/followers_1.json': strToU8('[]') });
    expect(noContent).toMatch(/Instagram export, but it has no posts/); expect(noContent).toMatch(/include Content/); expect(noContent).toMatch(/JSON/);
    // 게시물 파일은 있는데 사진이 하나도 안 적혀 있다
    expect(await run({ 'your_instagram_activity/content/posts_1.json': strToU8('[]') })).toMatch(/posts file is in this archive, but it doesn’t list any photos/);
    // 게시물 파일이 깨졌다 — 파일 이름과 다음 할 일
    const broken = await run({ 'your_instagram_activity/content/posts_1.json': strToU8('{"media": [') });
    expect(broken).toMatch(/posts_1\.json couldn’t be read as JSON/); expect(broken).toMatch(/Download your information again/);
    // 인스타그램 파일이 아니다
    expect(await run({ 'holiday/a.jpg': PNG })).toMatch(/doesn’t look like an Instagram export/);
  });

  it('explains an HTML export', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lefa-ig-'));
    const path = join(dir, 'b.zip'); writeFileSync(path, zipSync({ 'your_instagram_activity/content/posts_1.html': strToU8('<html/>') }));
    const z = await openZip(path);
    await expect(instagramCandidates(z)).rejects.toThrow(/HTML format/); z.close();
  });
});

// 06-03 · 06-04: provider마다 같은 모양(Candidate)으로 읽고, Instagram 내보내기의 여러 형식을 읽는다
describe('import providers', () => {
  const open = async (files: Record<string, Uint8Array>) => { const p = join(mkdtempSync(join(tmpdir(), 'lefa-prov-')), 'x.zip'); writeFileSync(p, zipSync(files)); return openZip(p); };
  const all = async (it: AsyncGenerator<unknown>) => { const out = []; for await (const x of it) out.push(x); return out; };
  const shape = (c: Record<string, unknown>) => Object.keys(c).sort();
  const KEYS = ['caption', 'externalId', 'files', 'folder', 'sourceUrl', 'takenAt'];

  it('reads the 2024 layout, reels and the { media } wrapper, once per post', async () => {
    const post = { title: 'Castle', creation_timestamp: 1795000000, media: [{ uri: 'media/posts/202611/a.jpg' }] };
    const z = await open({
      'ig/your_instagram_activity/content/posts_1.json': strToU8(JSON.stringify({ media: [post] })),
      'ig/your_instagram_activity/content/posts_2.json': strToU8(JSON.stringify([post])), // 같은 게시물이 또 — 하나만
      'ig/your_instagram_activity/content/reels.json': strToU8(JSON.stringify({ ig_reels_media: [{ media: [{ uri: 'media/reels/202611/r.mp4', creation_timestamp: 1795200000, title: 'Speed build' }] }] })),
    });
    const { total, items } = await instagram.open(z); const list = await all(items) as Record<string, unknown>[]; z.close();
    expect(total).toBe(2);
    expect(list.map((c) => [c.caption, c.externalId])).toEqual([['Castle', 'ig:1795000000:a.jpg'], ['Speed build', 'ig:1795200000:r.mp4']]);
    for (const c of list) expect(shape(c)).toEqual(KEYS);
  });

  it('reads the old media.json export', async () => {
    const z = await open({ 'me/media.json': strToU8(JSON.stringify({ photos: [{ path: 'photos/201905/x.jpg', caption: 'Old MOC', taken_at: '2019-05-01T10:00:00+00:00' }] })) });
    const { posts } = await instagramCandidates(z); z.close();
    expect(posts).toEqual([{ externalId: `ig:${Date.UTC(2019, 4, 1, 10) / 1000}:x.jpg`, caption: 'Old MOC', takenAt: new Date('2019-05-01T10:00:00Z'), folder: null, sourceUrl: null, files: [{ name: 'photos/201905/x.jpg' }] }]);
  });

  it('gives photo archives the same shape, keyed by content and grouped by folder', async () => {
    const z = await open({ 'Trip-2026/Castle/one.png': PNG, 'Castle/two.png': PNG, '__MACOSX/._one.png': PNG, 'notes.txt': strToU8('x') });
    const { total, items } = await filesProvider.open(z); const list = await all(items) as Record<string, unknown>[]; z.close();
    expect(total).toBe(2);
    expect(list.map((c) => [c.caption, c.folder])).toEqual([['two', 'Castle'], ['one', 'Castle']]);
    expect(list[0]!.externalId).toBe(list[1]!.externalId); // 같은 바이트 = 같은 사진
    for (const c of list) expect(shape(c)).toEqual(KEYS);
  });
});

describe('stripHashtags', () => {
  it('removes #tags from the text, keeps the rest tidy', () => {
    expect(stripHashtags('Finished castle #medieval #moc')).toBe('Finished castle');
    expect(stripHashtags('Built a #castle today, so happy!')).toBe('Built a today, so happy!');
    expect(stripHashtags('Walls going up\n\n#lego #moc #한글태그\n\nmore')).toBe('Walls going up\n\nmore');
    expect(stripHashtags('#lego#moc')).toBe('');
    expect(stripHashtags('성 완성 #레고 #moc')).toBe('성 완성');
  });
  it('leaves things that are not hashtags', () => {
    expect(stripHashtags('Set #5 of the series, written in C#')).toBe('Set #5 of the series, written in C#');
    expect(stripHashtags('Tom&Jerry&#x27; no')).toBe('Tom&Jerry&#x27; no');
  });
});

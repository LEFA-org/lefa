// 02-07 · 내 데이터 내보내기: zip에 데이터 · 원본이 들고, 나만 7일 동안 받는다 (lefa_test DB)
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { receiptNo } from '../src/lib/user-feedback-config';

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('downloading your data', () => {
  let app: typeof import('../src/server')['default']; let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let ex: typeof import('../src/lib/data-export'); let storage: typeof import('../src/lib/storage');
  const users: Record<string, { id: string; cookie: string }> = {};
  const get = (path: string, who: string) => app.request(`http://lefa.local${path}`, { headers: { cookie: `lefa_session=${users[who]!.cookie}` } });

  beforeAll(async () => {
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'lefa-export-'));
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db')); app = (await import('../src/server')).default;
    ex = await import('../src/lib/data-export'); storage = await import('../src/lib/storage');
    for (const k of ['ana', 'ben']) {
      const [u] = await db.insert(t.users).values({ email: `export-${k}-${Date.now()}@t.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: k, handle: `${k}_${Date.now() % 100000}` });
      const cookie = randomBytes(24).toString('base64url');
      await db.insert(t.sessions).values({ id: createHash('sha256').update(cookie).digest('hex'), userId: u!.id, expiresAt: new Date(Date.now() + 3600_000) });
      users[k] = { id: u!.id, cookie };
    }
  });

  it('includes collections, support talk, reports, appeals, feedback, the Founding application and notifications — without other people’s details', async () => {
    const stamp = Date.now();
    const person = async (name: string) => {
      const [u] = await db.insert(t.users).values({ email: `export-${name}-${stamp}@secret.local`, passwordHash: 'x' }).returning();
      await db.insert(t.profiles).values({ userId: u!.id, displayName: `Name ${name} ${stamp}`, handle: `x${name}${stamp % 100000}` });
      return u!.id;
    };
    const me = await person('me'); const other = await person('other'); const staff = await person('staff');
    const [theirs] = await db.insert(t.projects).values({ ownerId: other, title: `Their castle ${stamp}`, slug: `tc-${stamp}`, status: 'published', permissions: t.DEFAULT_PERMISSIONS }).returning();
    const [col] = await db.insert(t.collections).values({ ownerId: me, name: 'To build', description: 'soon', visibility: 'public' }).returning();
    await db.insert(t.collectionItems).values({ collectionId: col!.id, projectId: theirs!.id });
    await db.insert(t.collections).values({ ownerId: other, name: `Their list ${stamp}` });
    const [req] = await db.insert(t.supportRequests).values({ userId: me, topic: 'bug', subject: 'It broke', status: 'waiting' }).returning();
    await db.insert(t.supportMessages).values([{ requestId: req!.id, authorId: me, body: 'It broke when I saved' }, { requestId: req!.id, authorId: staff, staff: true, body: 'Fixed now', createdAt: new Date(Date.now() + 1000) }]);
    await db.insert(t.reports).values([{ reporterId: me, targetKind: 'project', targetId: theirs!.id, reason: 'spam', note: 'my note', status: 'actioned', resolvedBy: staff, assigneeId: staff, resolvedAt: new Date() },
      { reporterId: other, targetKind: 'user', targetId: me, reason: 'harassment', note: `their note about me ${stamp}` }]);
    await db.insert(t.appeals).values({ userId: me, targetKind: 'post', targetId: theirs!.id, decisionAt: new Date(), body: 'please bring it back', decidedBy: staff });
    const shotKey = `media/${me}/shot.png`; await storage.put(shotKey, Buffer.from('png-bytes'));
    const [shot] = await db.insert(t.media).values({ ownerId: me, kind: 'image', storageKey: shotKey, mime: 'image/png', bytes: 9 }).returning();
    const [fb] = await db.insert(t.feedbacks).values({ userId: me, type: 'feature', category: 'studio', title: 'Dark brick', description: 'Add a dark brick', expected: 'A dark brick', steps: 'Open parts', priority: 'high' }).returning();
    await db.insert(t.feedbackAttachments).values({ feedbackId: fb!.id, uploaderId: me, filePath: shotKey, fileName: 'shot.png', mimeType: 'image/png', fileSize: 9 });
    await db.insert(t.feedbackComments).values([{ feedbackId: fb!.id, authorId: staff, staff: true, content: 'On the list' }, { feedbackId: fb!.id, authorId: staff, staff: true, isInternal: true, content: `internal only ${stamp}` }]);
    await db.insert(t.creatorApplications).values({ userId: me, round: 1, status: 'rejected', builds: ['Castle'], message: 'pick me', reason: 'internal_code', messageToApplicant: 'Next time', decidedBy: staff });
    await db.insert(t.notifications).values([
      { userId: me, kind: 'comment', actorId: other, targetKind: 'project', targetId: theirs!.id, data: { excerpt: `what they wrote ${stamp}` } },
      { userId: me, kind: 'moderation', data: { moderation: { action: 'hidden', kind: 'post', title: 'My post', reason: 'Spam or advertising', message: 'Please remove the ad' } } },
    ]);

    const content = { tagline: 'Small castles', philosophy: '', interests: ['castle'], startPoint: null, featuredIds: [], sections: [{ id: 'works' as const, hidden: false }] };
    await db.insert(t.portfolios).values([{ userId: me, draft: content }, { userId: other, draft: { ...content, tagline: `their tagline ${stamp}` } }]);
    const [mySeries] = await db.insert(t.series).values({ ownerId: me, title: 'Kingdom', coverMediaId: shot!.id, characters: [{ name: 'Knight', description: 'brave' }] }).returning();
    await db.insert(t.seriesWorks).values({ seriesId: mySeries!.id, projectId: theirs!.id, position: 0, note: 'first' });
    const [show] = await db.insert(t.exhibitions).values({ ownerId: me, title: 'Brick fair', startsOn: '2026-05-01', photoMediaIds: [shot!.id], links: [{ label: 'Site', url: 'https://example.com' }] }).returning();
    await db.insert(t.exhibits).values({ exhibitionId: show!.id, projectId: theirs!.id, position: 0, labelText: 'on loan' });
    await db.insert(t.series).values({ ownerId: other, title: `Their series ${stamp}` });
    await db.insert(t.shortLinks).values({ slug: `s${String(stamp).slice(-8)}`, targetKind: 'series', targetId: mySeries!.id, ownerId: me });
    const [mine] = await db.insert(t.projects).values({ ownerId: me, title: 'My story work', slug: `ms-${stamp}`, permissions: t.DEFAULT_PERMISSIONS }).returning();
    const story = { blocks: [{ id: 'b1', type: 'scene' as const, hidden: false, data: { mediaId: shot!.id } }] };
    await db.insert(t.workStories).values({ workId: mine!.id, draft: story, version: 3, published: story, publishedMediaIds: [shot!.id] });
    await db.insert(t.comments).values({ authorId: me, targetKind: 'project', targetId: theirs!.id, body: 'nice scene', storyBlockId: 'b9', pointId: 'p1' });
    const made = await ex.requestExport(me);
    await ex.buildExport(made.id);
    const files = unzipSync(await storage.read(`exports/${me}/${made.id}.zip`));
    const raw = strFromU8(files['lefa-data.json']!);
    const data = JSON.parse(raw);
    expect(data.portfolio.draft).toMatchObject({ tagline: 'Small castles', interests: ['castle'] });
    expect(data.series).toEqual([expect.objectContaining({ title: 'Kingdom', cover: expect.any(String), characters: [{ name: 'Knight', description: 'brave' }], works: [{ project_id: theirs!.id, note: 'first' }] })]);
    expect(data.exhibitions).toEqual([expect.objectContaining({ title: 'Brick fair', starts_on: '2026-05-01', ends_on: null, photos: [data.series[0].cover], exhibits: [{ project_id: theirs!.id, label_text: 'on loan' }] })]);
    expect(strFromU8(files[data.series[0].cover]!)).toBe('png-bytes');
    expect(data.shortLinks).toEqual([expect.objectContaining({ target_kind: 'series', target_id: mySeries!.id, work_id: null })]);
    expect(raw).not.toContain(`their tagline ${stamp}`);
    expect(raw).not.toContain(`Their series ${stamp}`);
    expect(data.workStories).toEqual([expect.objectContaining({ work_id: mine!.id, version: 3, draft: story, published: story, published_files: [{ media_id: shot!.id, file: data.series[0].cover }] })]);
    expect(data.comments).toEqual([expect.objectContaining({ body: 'nice scene', story_block_id: 'b9', point_id: 'p1' })]);
    expect(data.collections).toEqual([expect.objectContaining({ name: 'To build', description: 'soon', visibility: 'public', items: [{ project_id: theirs!.id, added_at: expect.any(String) }] })]);
    expect(data.supportRequests).toEqual([expect.objectContaining({ topic: 'bug', subject: 'It broke', status: 'waiting',
      messages: [expect.objectContaining({ from: 'you', body: 'It broke when I saved' }), expect.objectContaining({ from: 'lefa', body: 'Fixed now' })] })]);
    expect(data.reports).toEqual([expect.objectContaining({ target_kind: 'project', target_id: theirs!.id, reason: 'spam', note: 'my note', status: 'actioned' })]);
    expect(data.appeals).toEqual([expect.objectContaining({ body: 'please bring it back', status: 'open' })]);
    expect(data.feedback).toEqual([expect.objectContaining({ receipt: receiptNo(fb!.id), title: 'Dark brick', description: 'Add a dark brick', expected: 'A dark brick', actual: '', steps: 'Open parts', comments: [expect.objectContaining({ from: 'lefa', body: 'On the list' })], attachments: [expect.stringMatching(/^feedback\//)] })]);
    expect(data.feedback[0].priority).toBeUndefined();
    expect(JSON.stringify(data)).not.toContain(`internal only ${stamp}`);
    expect(strFromU8(files[data.feedback[0].attachments[0]]!)).toBe('png-bytes');
    expect(data.foundingApplications).toEqual([expect.objectContaining({ round: 1, status: 'rejected', message: 'pick me', message_to_applicant: 'Next time' })]);
    expect(data.notifications.map((n: { kind: string }) => n.kind).sort()).toEqual(['comment', 'moderation']);
    expect(data.notifications.find((n: { kind: string }) => n.kind === 'moderation').data.moderation).toMatchObject({ message: 'Please remove the ad' });
    // 남의 것: 이름 · 메일 · 운영자 id · 남이 쓴 글 · 남의 컬렉션 · 내부 코드
    for (const secret of [`Name other ${stamp}`, `Name staff ${stamp}`, '@secret.local', staff, `what they wrote ${stamp}`, `their note about me ${stamp}`, `Their list ${stamp}`, `Their castle ${stamp}`, 'internal_code'])
      expect(raw.replace(`export-me-${stamp}@secret.local`, ''), secret).not.toContain(secret);
  });

  it('packs the data and the original files, and only the owner can download it', async () => {
    const ana = users.ana!.id;
    const [p] = await db.insert(t.projects).values({ ownerId: ana, title: 'Moon Base', slug: `mb-${Date.now()}`, status: 'published', permissions: t.DEFAULT_PERMISSIONS, showcase: { edges: 'bold' }, productionMethod: 'hybrid', topics: ['technique'], designDiffNote: 'Chain trunk' }).returning();
    await storage.put(`sources/${p!.id}/x/base.ldr`, Buffer.from('0 FILE base.ldr\n'));
    await db.insert(t.revisions).values({ projectId: p!.id, number: 1, sourceFileKey: `sources/${p!.id}/x/base.ldr`, sourceFileName: 'base.ldr', source: 'web_upload', status: 'ready' });
    const photoKey = `media/${ana}/p.jpg`; await storage.put(photoKey, Buffer.from('jpeg-bytes'));
    const [m] = await db.insert(t.media).values({ ownerId: ana, kind: 'image', storageKey: photoKey, mime: 'image/jpeg', bytes: 10 }).returning();
    await db.insert(t.projectMedia).values({ projectId: p!.id, mediaId: m!.id, position: 0 });
    await db.insert(t.follows).values({ followerId: ana, followeeId: users.ben!.id });
    // 영상 엔딩의 짧은 주소 (ML-106): 내 것만
    const [benP] = await db.insert(t.projects).values({ ownerId: users.ben!.id, title: 'Not Ana’s', slug: `na-${Date.now()}`, status: 'published', permissions: t.DEFAULT_PERMISSIONS }).returning();
    const { newSlug } = await import('../src/lib/short-links'); const slug = newSlug(7);
    await db.insert(t.shortLinks).values([{ slug, workId: p!.id, ownerId: ana }, { slug: newSlug(7), workId: benP!.id, ownerId: users.ben!.id }]);

    const first = await ex.requestExport(ana);
    expect(first.status).toBe('preparing');
    expect((await ex.requestExport(ana)).id).toBe(first.id); // 만드는 중이면 하나만
    await ex.buildExport(first.id);
    const ready = (await ex.latestExport(ana))!;
    expect(ready).toMatchObject({ id: first.id, status: 'ready' });

    const files = unzipSync(await storage.read(`exports/${ana}/${first.id}.zip`));
    const data = JSON.parse(strFromU8(files['lefa-data.json']!));
    expect(data.projects[0]).toMatchObject({ title: 'Moon Base', showcase: { edges: 'bold' }, versions: [{ number: 1 }] }); // 3D 전시 설정(방문자용 테두리 포함)
    expect(data.projects[0]).toMatchObject({ production_method: 'hybrid', topics: ['technique'], design_diff_note: 'Chain trunk' });
    expect(data.following[0].display_name).toBe('ben');
    expect(strFromU8(files[data.projects[0].versions[0].file]!)).toBe('0 FILE base.ldr\n');
    expect(strFromU8(files[data.projects[0].photos[0]]!)).toBe('jpeg-bytes');
    expect(data.shortLinks).toEqual([{ slug, target_kind: 'project', target_id: null, work_id: p!.id, work_title: 'Moon Base', created_at: expect.any(String) }]);
    expect(strFromU8(files['README.txt']!)).toContain('shortLinks');

    const mine = await get(`/api/account/exports/${first.id}`, 'ana');
    expect(mine.status).toBe(200);
    expect(mine.headers.get('content-disposition')).toMatch(/attachment; filename="lefa-data-\d{4}-\d{2}-\d{2}\.zip"/);
    expect((await get(`/api/account/exports/${first.id}`, 'ben')).status).toBe(404);

    // 7일이 지나면 받을 수 없고 정리 작업이 지운다
    await db.update(t.dataExports).set({ expiresAt: new Date(Date.now() - 1000) }).where(o.eq(t.dataExports.id, first.id));
    expect((await get(`/api/account/exports/${first.id}`, 'ana')).status).toBe(404);
    expect(await ex.sweepExports()).toBeGreaterThanOrEqual(1);
    expect(await storage.exists(`exports/${ana}/${first.id}.zip`)).toBeNull();
  });

  it('includes Media Lab projects: settings, the scene snapshot, the file list (music files too) and what was exported (only mine)', async () => {
    const ben = users.ben!.id; const ana = users.ana!.id;
    const snapshot = { version: 1, scenes: [{ id: 's1', name: 'Orbit' }] };
    const stillRetouch = { version: 1, scenes: [{ id: 's1', name: 'Still' }], retouch: { preset: 'warm', amount: 0.6, brightness: 0.02, contrast: 0, saturation: 0.08, warmth: 0.4, fade: 0, vignette: 0.12 } };
    const [mp] = await db.insert(t.mediaProjects).values({ ownerId: ben, title: 'Desk reel', template: 'cinematic_reveal', aspect: '4:5', durationS: 20, sourceKind: 'photos', mode: 'quick', snapshot }).returning();
    await db.insert(t.mediaProjectAssets).values([
      { projectId: mp!.id, kind: 'image', name: 'desk.jpg', bytes: 2048, status: 'ready', position: 0 },
      { projectId: mp!.id, kind: 'video', name: 'spin.mp4', bytes: 9_000_000, status: 'failed', position: 1 },
      { projectId: mp!.id, kind: 'audio', name: 'theme.mp3', bytes: 3_100_000, status: 'ready', position: 2 },
    ]);
    await db.insert(t.mediaJobs).values({ userId: ben, mediaProjectId: mp!.id, kind: 'video', format: 'mp4', aspect: '4:5', status: 'ready', tokenHash: `h-${Date.now()}`, width: 1080, height: 1350, bytes: 4_200_000, finishedAt: new Date() });
    await db.insert(t.mediaProjects).values({ ownerId: ana, title: 'Not Ben’s', sourceKind: 'photos' });
    await db.insert(t.mediaProjects).values({ ownerId: ben, title: 'Desk still', kind: 'image', template: 'blank', aspect: '4:5', durationS: 3, sourceKind: 'photos', mode: 'quick', snapshot: stillRetouch }); // 이미지 프로젝트 (0065) — 보정(Retouch)이 든 스냅샷
    // Media Lab에서 한 일 (0059): 종류 · 날 · 보충 · 기기 묶음만 — 익명 키 · 유입처는 넣지 않는다
    await db.insert(t.analyticsEvents).values([
      { kind: 'media_project_created', ownerId: ben, day: '2026-12-02', detail: 'photos', targetKind: 'media_project', targetId: mp!.id, source: 'direct' },
      { kind: 'render_failed', ownerId: ben, day: '2026-12-03', detail: 'unsupported_codec', client: 'phone-safari', visitor: `dx-${Date.now()}` },
      { kind: 'work_view', ownerId: ben, day: '2026-12-03', visitor: `dx-view-${Date.now()}` }, // 남이 내 작품을 본 것 — Media Lab 활동이 아니다
      { kind: 'media_opened', ownerId: ana, day: '2026-12-03' },
    ]);

    const e = await ex.requestExport(ben);
    await ex.buildExport(e.id);
    const files = unzipSync(await storage.read(`exports/${ben}/${e.id}.zip`));
    const data = JSON.parse(strFromU8(files['lefa-data.json']!));
    expect(data.mediaProjects).toHaveLength(2);
    // kind: 이미지 · 영상 프로젝트를 가른다 (기본 video)
    expect(data.mediaProjects.map((m: { title: string; kind: string }) => [m.title, m.kind])).toEqual([['Desk reel', 'video'], ['Desk still', 'image']]);
    expect(data.mediaProjects[1]).toMatchObject({ kind: 'image', duration_s: 3, aspect: '4:5', snapshot: stillRetouch }); // 보정 값도 그대로 내려받는다
    expect(data.mediaProjects[0]).toMatchObject({
      title: 'Desk reel', kind: 'video', template: 'cinematic_reveal', aspect: '4:5', mode: 'quick', duration_s: 20, source_kind: 'photos', snapshot,
      files: [{ name: 'desk.jpg', kind: 'image', bytes: 2048, status: 'ready' }, { name: 'spin.mp4', kind: 'video', bytes: 9_000_000, status: 'failed' }, { name: 'theme.mp3', kind: 'audio', bytes: 3_100_000, status: 'ready' }],
      exports: [{ kind: 'video', format: 'mp4', aspect: '4:5', status: 'ready', width: 1080, height: 1350, bytes: 4_200_000 }],
    });
    expect(strFromU8(files['README.txt']!)).toContain('Media Lab projects');
    expect(strFromU8(files['README.txt']!)).toContain('kind says whether it is an image or a video project');
    expect(data.mediaLabActivity).toEqual([
      { kind: 'media_project_created', day: '2026-12-02', detail: 'photos', client: null },
      { kind: 'render_failed', day: '2026-12-03', detail: 'unsupported_codec', client: 'phone-safari' },
    ]);
    expect(strFromU8(files['README.txt']!)).toContain('mediaLabActivity');
  });

  it('adds my files no project or post uses any more (an original after a crop) under other-files/, with where each derived picture came from (Studio IA v2)', async () => {
    const [u] = await db.insert(t.users).values({ email: `export-crop-${Date.now()}@t.local`, passwordHash: 'x' }).returning();
    await db.insert(t.profiles).values({ userId: u!.id, displayName: 'cara' });
    const cara = u!.id; const other = users.ana!.id;
    const [p] = await db.insert(t.projects).values({ ownerId: cara, title: 'Tram', slug: `tr-${Date.now()}`, status: 'draft', permissions: t.DEFAULT_PERMISSIONS }).returning();
    const keys = { o: `media/${cara}/orig.jpg`, d: `media/${cara}/crop.jpg`, x: `media/${other}/theirs.jpg` };
    for (const [k, v] of Object.entries(keys)) await storage.put(v, Buffer.from(`${k}-bytes`));
    const [orig] = await db.insert(t.media).values({ ownerId: cara, kind: 'image', storageKey: keys.o, mime: 'image/jpeg', bytes: 7 }).returning();
    const derivation = { kind: 'crop' as const, crop: { x: 0, y: 0, w: 0.5, h: 0.5 }, rotate: 90 as const };
    const [crop] = await db.insert(t.media).values({ ownerId: cara, kind: 'image', storageKey: keys.d, mime: 'image/jpeg', bytes: 7, sourceMediaId: orig!.id, derivation }).returning();
    await db.insert(t.media).values({ ownerId: other, kind: 'image', storageKey: keys.x, mime: 'image/jpeg', bytes: 7 }); // 남의 파일은 넣지 않는다
    await db.insert(t.projectMedia).values({ projectId: p!.id, mediaId: crop!.id, position: 0 });
    await db.insert(t.mediaProjects).values({ ownerId: cara, title: 'Tram promo', sourceKind: 'work', workId: p!.id, entry: { intent: 'promo', origin: 'showcase' } });

    const e = await ex.requestExport(cara);
    await ex.buildExport(e.id);
    const files = unzipSync(await storage.read(`exports/${cara}/${e.id}.zip`));
    const data = JSON.parse(strFromU8(files['lefa-data.json']!));
    const photoPath = data.projects[0].photos[0];
    expect(strFromU8(files[photoPath]!)).toBe('d-bytes');
    expect(data.otherFiles).toEqual([{ file: `other-files/${orig!.id}.jpg`, kind: 'image', created_at: expect.any(String) }]);
    expect(strFromU8(files[`other-files/${orig!.id}.jpg`]!)).toBe('o-bytes');
    expect(data.derivedMedia).toEqual([{ file: photoPath, source_file: `other-files/${orig!.id}.jpg`, derivation }]);
    expect(Object.values(files).map((f) => strFromU8(f))).not.toContain('x-bytes');
    expect(data.mediaProjects[0].entry).toEqual({ intent: 'promo', origin: 'showcase' });
    expect(strFromU8(files['README.txt']!)).toContain('other-files/');
  });
});

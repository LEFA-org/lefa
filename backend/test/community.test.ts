import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { addImage, guest, makeApp, newCreation, png, publish, signup, sql, upload, type Client } from './helpers.js';

// PRD S1 §11 gates.
let app: FastifyInstance;
let a: Client, b: Client, mod: Client;
let work: { id: string; slug: string };

beforeAll(async () => {
  app = await makeApp();
  a = await signup(app, ['creator']);
  b = await signup(app);
  mod = await signup(app, ['moderator']);
});
afterAll(async () => { await app.close(); });

const uniqueWord = `brickhaus${Date.now().toString(36)}`;

describe('gallery + publish (COM-01, COM-02)', () => {
  it('A uploads three images, reorders them and publishes; cover follows the first image', async () => {
    work = await newCreation(a, `${uniqueWord} 등대`);
    expect((await a.req('POST', `/api/v1/creations/${work.id}/publish`, {})).statusCode).toBe(422); // no cover yet
    const m1 = await addImage(a, work.id, { caption: 'front' });
    const m2 = await addImage(a, work.id, { caption: 'side' });
    const m3 = await addImage(a, work.id, { caption: 'back' });
    const reordered = await a.req('PUT', `/api/v1/creations/${work.id}/media/order`, { mediaIds: [m3.id, m1.id, m2.id] });
    expect(reordered.json().items.map((m: any) => m.caption)).toEqual(['back', 'front', 'side']);
    expect((await a.req('PUT', `/api/v1/creations/${work.id}/media/order`, { mediaIds: [m1.id] })).statusCode).toBe(422);
    await a.req('PATCH', `/api/v1/creations/${work.id}`, { tags: ['등대', 'Harbor Scene', '#등대'], tagline: '바닷가 등대 MOC' });
    const pub = await a.req('POST', `/api/v1/creations/${work.id}/publish`, { visibility: 'public' });
    expect(pub.statusCode).toBe(200);
    expect(pub.json().coverAssetId).toBe(m3.assetId);
    expect(pub.json().tags).toEqual(['Harbor Scene', '등대']);
    const detail = (await guest(app).req('GET', `/api/v1/creations/${work.slug}`)).json();
    expect(detail.media.map((m: any) => m.caption)).toEqual(['back', 'front', 'side']);
    // Last image of a published work cannot be removed.
    const one = await newCreation(a, 'single');
    const only = await addImage(a, one.id);
    await a.req('POST', `/api/v1/creations/${one.id}/publish`, {});
    expect((await a.req('DELETE', `/api/v1/creations/${one.id}/media/${only.id}`)).statusCode).toBe(422);
  });

  it('gallery images are served to guests through the creation, with short public caching', async () => {
    const detail = (await guest(app).req('GET', `/api/v1/creations/${work.slug}`)).json();
    const res = await guest(app).req('GET', detail.media[0].thumbUrl);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/webp');
    expect(res.headers['cache-control']).toBe('public, max-age=60, must-revalidate');
  });

  it('rejects images that cannot be decoded', async () => {
    const fake = Buffer.concat([png().subarray(0, 16), Buffer.alloc(64, 7)]);
    const up = await upload(a, fake, { filename: 'x.png', mime: 'image/png', purpose: 'gallery' });
    expect(up.put!.statusCode).toBe(422);
  });
});

describe('search, save, like, comment (COM-03..06)', () => {
  it('B finds the work by title, tag and creator', async () => {
    const byTitle = (await guest(app).req('GET', `/api/v1/explore?q=${uniqueWord}`)).json();
    expect(byTitle.items.map((i: any) => i.id)).toContain(work.id);
    const byTag = (await guest(app).req('GET', `/api/v1/explore?tag=${encodeURIComponent('harbor scene')}`)).json();
    expect(byTag.items.map((i: any) => i.id)).toContain(work.id);
    const byCreator = (await b.req('GET', `/api/v1/search?q=${a.handle.toUpperCase()}`)).json();
    expect(byCreator.creators.map((c: any) => c.handle)).toContain(a.handle);
    expect(byCreator.creations.map((c: any) => c.id)).toContain(work.id);
    const byKoreanTag = (await b.req('GET', `/api/v1/search?q=${encodeURIComponent('등대')}`)).json();
    expect(byKoreanTag.tags.map((t: any) => t.slug)).toContain('등대');
  });

  it('likes and saves are separate and idempotent', async () => {
    await b.req('POST', `/api/v1/creations/${work.id}/likes`, {});
    const second = await b.req('POST', `/api/v1/creations/${work.id}/likes`, {});
    expect(second.json()).toEqual({ liked: true, likeCount: 1 });
    await b.req('POST', '/api/v1/me/saved', { creationId: work.id });
    await b.req('POST', '/api/v1/me/saved', { creationId: work.id });
    expect((await b.req('GET', '/api/v1/me/saved')).json().items).toHaveLength(1);
    const d = (await b.req('GET', `/api/v1/creations/${work.slug}`)).json();
    expect(d.viewer).toMatchObject({ liked: true, saved: true });
    await b.req('DELETE', `/api/v1/creations/${work.id}/likes`);
    expect((await b.req('DELETE', `/api/v1/creations/${work.id}/likes`)).json()).toEqual({ liked: false, likeCount: 0 });
    expect((await guest(app).req('POST', `/api/v1/creations/${work.id}/likes`, {})).statusCode).toBe(401);
  });

  it('B comments, A replies, both get notified; guards stop personal data, spam and foreign edits', async () => {
    const c1 = await b.req('POST', `/api/v1/creations/${work.id}/comments`, { body: '등대 불빛 표현 어떻게 하셨나요?' });
    expect(c1.statusCode).toBe(201);
    const reply = await a.req('POST', `/api/v1/creations/${work.id}/comments`, { body: '투명 1x1 라운드 플레이트예요.', parentId: c1.json().id });
    expect(reply.statusCode).toBe(201);
    expect((await b.req('POST', `/api/v1/creations/${work.id}/comments`, { body: '대댓글의 대댓글', parentId: reply.json().id })).statusCode).toBe(422);

    const list = (await guest(app).req('GET', `/api/v1/creations/${work.id}/comments`)).json();
    expect(list.items[0].replies[0].body).toContain('라운드');
    expect(JSON.stringify(list)).not.toContain('@test.local'); // no emails

    const aNotes = (await a.req('GET', '/api/v1/me/notifications')).json().items.map((n: any) => n.kind);
    const bNotes = (await b.req('GET', '/api/v1/me/notifications')).json().items.map((n: any) => n.kind);
    expect(aNotes).toContain('comment');
    expect(bNotes).toContain('reply');

    expect((await b.req('POST', `/api/v1/creations/${work.id}/comments`, { body: '연락주세요 010-1234-5678' })).json().error.code).toBe('personal_info');
    expect((await b.req('POST', `/api/v1/creations/${work.id}/comments`, { body: '등대 불빛 표현 어떻게 하셨나요?' })).statusCode).toBe(409);
    expect((await a.req('PATCH', `/api/v1/comments/${c1.json().id}`, { body: 'hijack' })).statusCode).toBe(404);
    const other = await signup(app);
    expect((await other.req('DELETE', `/api/v1/comments/${c1.json().id}`)).statusCode).toBe(404);
  });

  it('creation owner can hide and restore a comment; author can delete their own', async () => {
    const c = (await b.req('POST', `/api/v1/creations/${work.id}/comments`, { body: '숨길 댓글입니다' })).json();
    expect((await a.req('DELETE', `/api/v1/comments/${c.id}`)).json().state).toBe('hidden');
    const publicView = (await guest(app).req('GET', `/api/v1/creations/${work.id}/comments`)).json();
    expect(JSON.stringify(publicView)).not.toContain('숨길 댓글');
    expect((await a.req('POST', `/api/v1/comments/${c.id}/restore`, {})).json().state).toBe('visible');
    expect((await b.req('DELETE', `/api/v1/comments/${c.id}`)).json().state).toBe('deleted');
  });

  it('rate-limits bursts of comments', async () => {
    const spammer = await signup(app);
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await spammer.req('POST', `/api/v1/creations/${work.id}/comments`, { body: `멋져요 ${i}` })).statusCode);
    expect(codes.filter((c) => c === 429).length).toBeGreaterThan(0);
  });
});

describe('follow + build log (COM-07, COM-08)', () => {
  it('B follows A and is notified (in-app) when A publishes; prefs can turn it off', async () => {
    expect((await b.req('POST', `/api/v1/creators/${a.handle}/follow`, {})).json().following).toBe(true);
    expect((await a.req('GET', '/api/v1/me/notifications')).json().items.map((n: any) => n.kind)).toContain('new_follower');
    const next = await newCreation(a, '두 번째 작품');
    await publish(a, next.id);
    const notes = (await b.req('GET', '/api/v1/me/notifications')).json();
    expect(notes.items.find((n: any) => n.kind === 'new_creation' && n.creation.slug === next.slug)).toBeTruthy();
    await b.req('PATCH', '/api/v1/me/notification-prefs', { follow_uploads: false });
    const third = await newCreation(a, '세 번째 작품');
    await publish(a, third.id);
    expect((await b.req('GET', '/api/v1/me/notifications')).json().items.find((n: any) => n.creation?.slug === third.slug)).toBeUndefined();
    expect((await b.req('GET', `/api/v1/explore?sort=following`)).json().items.length).toBeGreaterThanOrEqual(3);
    expect((await guest(app).req('GET', '/api/v1/explore?sort=following')).statusCode).toBe(401);
  });

  it('creator profile shows public works and build logs, never private drafts or email', async () => {
    const draft = await newCreation(a, '비공개 초안 작품');
    await a.req('POST', `/api/v1/creations/${work.id}/build-log`, { title: '1일차: 기초', body: '기초 판 완성', happenedAt: '2026-10-01' });
    const p = (await guest(app).req('GET', `/api/v1/creators/${a.handle}`)).json();
    expect(p.creations.map((c: any) => c.id)).toContain(work.id);
    expect(p.creations.map((c: any) => c.id)).not.toContain(draft.id);
    expect(p.buildLogs[0].title).toBe('1일차: 기초');
    expect(p.counts.followers).toBe(1);
    expect(JSON.stringify(p)).not.toContain('@test.local');
    expect((await b.req('POST', `/api/v1/creations/${work.id}/build-log`, { title: 'x' })).statusCode).toBe(404);
  });

  it('profile links must be safe https URLs', async () => {
    expect((await a.req('PATCH', '/api/v1/me/profile/extras', { links: [{ label: 'x', url: 'javascript:alert(1)' }] })).statusCode).toBe(400);
    expect((await a.req('PATCH', '/api/v1/me/profile/extras', { links: [{ label: 'x', url: 'https://user:pw@evil.example' }] })).statusCode).toBe(400);
    expect((await a.req('PATCH', '/api/v1/me/profile/extras', { links: [{ label: '블로그', url: 'https://blog.example.com' }], pinnedCreationId: work.id })).statusCode).toBe(200);
  });
});

describe('hidden content is blocked everywhere (S1 §11)', () => {
  it('archived works leave search/feed and direct URLs for others, but stay with the owner', async () => {
    const c = await newCreation(a, `${uniqueWord} archived`);
    const m = await addImage(a, c.id);
    await a.req('POST', `/api/v1/creations/${c.id}/publish`, {});
    expect((await a.req('POST', `/api/v1/creations/${c.id}/archive`, {})).json().lifecycleStatus).toBe('archived');
    expect((await guest(app).req('GET', `/api/v1/explore?q=${uniqueWord}%20archived`)).json().items).toHaveLength(0);
    expect((await guest(app).req('GET', `/api/v1/creations/${c.slug}`)).statusCode).toBe(404);
    expect((await guest(app).req('GET', m.url)).statusCode).toBe(404);
    expect((await a.req('GET', `/api/v1/creations/${c.slug}`)).statusCode).toBe(200);
    expect((await a.req('GET', m.url)).headers['cache-control']).toBe('private, no-store');
  });

  it('a moderation hold removes the work and its photos from search, media URLs and direct access at once', async () => {
    const detail = (await guest(app).req('GET', `/api/v1/creations/${work.slug}`)).json();
    const photo = detail.media[0].url;
    const filed = await b.req('POST', '/api/v1/reports', { objectType: 'creation', objectId: work.id, reason: 'copyright', details: '제 작품 사진을 그대로 가져왔습니다. 원본 링크 첨부.' });
    const caseId = filed.json().id;
    await mod.req('PATCH', `/api/v1/admin/reviews/cases/${caseId}`, { status: 'in_review' });
    await mod.req('PATCH', `/api/v1/admin/reviews/cases/${caseId}`, { status: 'temporary_action', note: '임시 비공개' });
    expect((await guest(app).req('GET', `/api/v1/creations/${work.slug}`)).statusCode).toBe(404);
    expect((await guest(app).req('GET', photo)).statusCode).toBe(404);
    expect((await b.req('GET', `/api/v1/explore?q=${uniqueWord}`)).json().items.map((i: any) => i.id)).not.toContain(work.id);
    expect((await b.req('GET', '/api/v1/me/saved')).json().items).toHaveLength(0);
    expect((await b.req('GET', `/api/v1/creators/${a.handle}`)).json().creations.map((c: any) => c.id)).not.toContain(work.id);
    // Restore brings everything back.
    await mod.req('PATCH', `/api/v1/admin/reviews/cases/${caseId}`, { status: 'resolved_restored', note: '소명 확인' });
    expect((await guest(app).req('GET', photo)).statusCode).toBe(200);
  });

  it('comment reports are handled in the queue with an audit trail', async () => {
    const c = (await b.req('POST', `/api/v1/creations/${work.id}/comments`, { body: '광고성 링크 도배 댓글' })).json();
    const reporter = await signup(app);
    const filed = await reporter.req('POST', '/api/v1/reports', { objectType: 'comment', objectId: c.id, reason: 'spam', details: '같은 광고 댓글이 반복됩니다.' });
    const caseId = filed.json().id;
    await mod.req('PATCH', `/api/v1/admin/reviews/cases/${caseId}`, { status: 'in_review' });
    await mod.req('PATCH', `/api/v1/admin/reviews/cases/${caseId}`, { status: 'temporary_action', note: '보류' });
    const held = (await guest(app).req('GET', `/api/v1/creations/${work.id}/comments`)).json();
    expect(JSON.stringify(held)).not.toContain('광고성 링크');
    expect((await b.req('GET', '/api/v1/studio/cases')).json().items.map((x: any) => x.id)).toContain(caseId);
    await mod.req('PATCH', `/api/v1/admin/reviews/cases/${caseId}`, { status: 'resolved_removed', note: '스팸 정책 위반' });
    const { rows } = await sql.query('SELECT state FROM comments WHERE id = $1', [c.id]);
    expect(rows[0].state).toBe('removed');
    const detail = (await mod.req('GET', `/api/v1/admin/reviews/cases/${caseId}`)).json();
    expect(detail.target.kind).toBe('comment');
    expect(detail.history.map((h: any) => h.action)).toEqual(expect.arrayContaining(['report.created', 'moderation.temporary_action', 'moderation.resolved_removed']));
  });
});

describe('explore + Magazine Lite (COM-04, COM-09)', () => {
  it('cursor pagination walks the feed without duplicates', async () => {
    const first = (await guest(app).req('GET', '/api/v1/explore?limit=2')).json();
    expect(first.items).toHaveLength(2);
    const second = (await guest(app).req('GET', `/api/v1/explore?limit=2&cursor=${first.nextCursor}`)).json();
    const ids = [...first.items, ...second.items].map((i: any) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect((await guest(app).req('GET', '/api/v1/explore?cursor=garbage')).statusCode).toBe(400);
  });

  it('only staff curate: featured feed and editorial articles with cleared hero images', async () => {
    expect((await a.req('PATCH', `/api/v1/admin/creations/${work.id}/feature`, { featured: true })).statusCode).toBe(403);
    expect((await mod.req('PATCH', `/api/v1/admin/creations/${work.id}/feature`, { featured: true })).statusCode).toBe(200);
    expect((await guest(app).req('GET', '/api/v1/explore?sort=featured')).json().items.map((i: any) => i.id)).toContain(work.id);

    const foreign = await upload(b, png(), { filename: 'h.png', mime: 'image/png', purpose: 'editorial' });
    const bad = await mod.req('POST', '/api/v1/admin/editorial', { slug: 'bad-hero', title: 'x', heroAssetId: foreign.assetId, creations: [] });
    expect(bad.json().error.code).toBe('hero_not_cleared');

    const cover = (await guest(app).req('GET', `/api/v1/creations/${work.slug}`)).json().creation.coverAssetId;
    const art = await mod.req('POST', '/api/v1/admin/editorial', {
      slug: `harbor-week-${Date.now().toString(36)}`, title: '이번 주의 항구 MOC', summary: '바닷가 작품 모음',
      body: '## 소개\n<script>alert(1)</script> 본문', heroAssetId: cover, creations: [{ creationId: work.id, note: '불빛 디테일' }],
    });
    expect(art.statusCode).toBe(201);
    expect((await guest(app).req('GET', `/api/v1/editorial/${art.json().slug}`)).statusCode).toBe(404); // draft
    await mod.req('PATCH', `/api/v1/admin/editorial/${art.json().id}`, { state: 'published' });
    const pub = (await guest(app).req('GET', `/api/v1/editorial/${art.json().slug}`)).json();
    expect(pub.creations[0].note).toBe('불빛 디테일');
    expect((await guest(app).req('GET', `/api/v1/creations/${work.slug}`)).json().editorial[0].slug).toBe(art.json().slug);
    expect((await guest(app).req('GET', pub.article.heroUrl)).statusCode).toBe(200);
    expect((await a.req('POST', '/api/v1/admin/editorial', { slug: 'nope', title: 'x' })).statusCode).toBe(403);
  });
});

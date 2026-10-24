import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { makePdf } from '../src/dev/pdf-writer.js';
import {
  approveRights, guest, makeApp, newCreation, ORIGIN, png, publish, seedCatalog, signup, sql, upload, uploadInstructions, type Client,
} from './helpers.js';

// PRD S4 §10 UAT. The release has an 8-page PDF followed by one image page → 9 global pages.
let app: FastifyInstance;
let owner: Client, mod: Client, builder: Client, other: Client;
let creationId: string, slug: string, v10: string;

const EIGHT = makePdf(Array.from({ length: 8 }, (_, i) => ({ title: `Step ${i + 1}` })));

async function release(version: string, pdf = EIGHT, changelog = '') {
  const rel = (await owner.req('POST', `/api/v1/creations/${creationId}/releases`, { version, changelog })).json();
  await owner.req('POST', `/api/v1/releases/${rel.id}/assets`, { assetId: await uploadInstructions(owner, pdf), kind: 'instructions' });
  const img = await upload(owner, png(), { filename: 'last-step.png', mime: 'image/png', purpose: 'instructions' });
  await owner.req('POST', `/api/v1/releases/${rel.id}/assets`, { assetId: img.assetId, kind: 'instructions' });
  await owner.req('PUT', `/api/v1/releases/${rel.id}/bom`, { rows: [{ partId: '3001', colorId: 4, quantity: version === '1.0' ? 2 : 3 }] });
  expect((await owner.req('POST', `/api/v1/releases/${rel.id}/submit-review`, {})).statusCode).toBe(200);
  expect((await mod.req('PATCH', `/api/v1/admin/reviews/releases/${rel.id}`, { status: 'published', note: 'ok' })).statusCode).toBe(200);
  return rel.id as string;
}

/** A second login of the same account = another device. */
async function secondDevice(c: Client): Promise<Client> {
  const email = (await sql.query('SELECT email FROM users WHERE id = $1', [c.userId])).rows[0].email;
  const res = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { origin: ORIGIN, 'content-type': 'application/json' }, payload: JSON.stringify({ email, password: 'correct-horse-battery' }) });
  const cookie = String(res.headers['set-cookie']).split(';')[0]!;
  return {
    ...c, cookie,
    req: (method, url, body, headers = {}) => app.inject({
      method: method as any, url,
      headers: { origin: ORIGIN, cookie, ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
      payload: body === undefined ? undefined : JSON.stringify(body),
    }),
  };
}

beforeAll(async () => {
  app = await makeApp();
  owner = await signup(app, ['creator']);
  mod = await signup(app, ['moderator']);
  builder = await signup(app);
  other = await signup(app);
  await seedCatalog();
  const c = await newCreation(owner, '조립 경험');
  creationId = c.id; slug = c.slug;
  await publish(owner, c.id);
  await approveRights(owner, mod, c.id, { photo_display: true, model_publish: true, instructions_distribution: true, paid_sale: false, physical_kit: false });
  v10 = await release('1.0');
});
afterAll(async () => { await app.close(); });

const start = (c: Client, releaseId = v10) => c.req('POST', '/api/v1/build-sessions', { releaseId });

describe('sessions are pinned and resumable across devices (EXP-01, EXP-03)', () => {
  let sessionId: string;
  it('phone reaches page 7 → PC continues from page 7', async () => {
    const s = await start(builder);
    expect(s.statusCode).toBe(201);
    sessionId = s.json().session.id;
    expect((await start(builder)).statusCode).toBe(200);   // one open session per release
    const phone = builder;
    let rev = 0;
    for (const page of [2, 3, 4, 5, 6, 7]) {
      const r = (await phone.req('PATCH', `/api/v1/build-sessions/${sessionId}/progress`, { revision: rev, page, check: [`p${page - 1}`] })).json();
      expect(r.conflict).toBeNull();
      rev = r.session.revision;
    }
    const pc = await secondDevice(builder);
    const d = (await pc.req('GET', `/api/v1/build-sessions/${sessionId}`)).json();
    expect(d.session).toMatchObject({ lastPage: 7, status: 'in_progress' });
    expect(d.progress.done).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
    expect(d.pages.total).toBe(9);
    expect(d.pages.files.map((f: any) => [f.format, f.firstPage, f.pageCount])).toEqual([['pdf', 1, 8], ['image', 9, 1]]);
    expect(d.stepGraph).toBeNull();   // PDF-only: no 3D steps offered
  });

  it('a stale device does not overwrite the position; page checks still merge', async () => {
    const pc = await secondDevice(builder);
    const cur = (await pc.req('GET', `/api/v1/build-sessions/${sessionId}`)).json().session;
    const ahead = (await builder.req('PATCH', `/api/v1/build-sessions/${sessionId}/progress`, { revision: cur.revision, page: 8 })).json();
    expect(ahead.session.lastPage).toBe(8);
    const stale = (await pc.req('PATCH', `/api/v1/build-sessions/${sessionId}/progress`, { revision: cur.revision, page: 3, check: ['p7'] })).json();
    expect(stale.conflict).toEqual({ page: 8, revision: ahead.session.revision });
    expect(stale.session.lastPage).toBe(8);
    expect(stale.progress.done).toContain('p7');
    expect((await builder.req('PATCH', `/api/v1/build-sessions/${sessionId}/progress`, { revision: 0, page: 99 })).statusCode).toBe(422);
  });

  it('sessions, notes and bookmarks are private', async () => {
    const note = await builder.req('POST', `/api/v1/build-sessions/${sessionId}/notes`, { page: 4, content: '빨간 2x4 두 개 헷갈림' });
    expect(note.statusCode).toBe(201);
    await builder.req('POST', `/api/v1/build-sessions/${sessionId}/notes`, { page: 4, kind: 'bookmark' });
    await builder.req('POST', `/api/v1/build-sessions/${sessionId}/notes`, { page: 4, kind: 'bookmark' });   // idempotent
    const d = (await builder.req('GET', `/api/v1/build-sessions/${sessionId}`)).json();
    expect(d.notes.map((n: any) => n.kind).sort()).toEqual(['bookmark', 'note']);
    for (const c of [other, mod]) expect((await c.req('GET', `/api/v1/build-sessions/${sessionId}`)).statusCode).toBe(404);
    expect((await other.req('PATCH', `/api/v1/build-sessions/${sessionId}/progress`, { revision: 0, page: 1 })).statusCode).toBe(404);
  });

  it('v1.1 published: v1.0 progress and files stay; notice + explicit upgrade only', async () => {
    const v11 = await release('1.1', makePdf(Array.from({ length: 5 }, (_, i) => ({ title: `New ${i + 1}` }))), '3단계 부품 수량 수정');
    const d = (await builder.req('GET', `/api/v1/build-sessions/${sessionId}`)).json();
    expect(d.release.version).toBe('1.0');
    expect(d.session.lastPage).toBe(8);
    expect(d.access.ok).toBe(true);
    const file = await builder.req('GET', d.pages.files[0].fileUrl);
    expect(file.statusCode).toBe(200);
    expect(d.updates[0]).toMatchObject({ version: '1.1', severity: 'important', reason: '3단계 부품 수량 수정' });
    expect(d.updates[0].diff.bom.changed[0]).toMatchObject({ partId: '3001', from: 2, to: 3 });
    const alerts = (await builder.req('GET', '/api/v1/me/notifications')).json().items;
    expect(alerts.find((n: any) => n.kind === 'release_update')).toMatchObject({ refId: sessionId });

    const up = await builder.req('POST', `/api/v1/build-sessions/${sessionId}/upgrade`, { releaseId: v11 });
    expect(up.statusCode).toBe(201);
    expect(up.json().session.lastPage).toBe(6);   // capped to the new page count
    const old = (await builder.req('GET', `/api/v1/build-sessions/${sessionId}`)).json();
    expect(old.session).toMatchObject({ supersededBy: up.json().session.id, status: 'paused', lastPage: 8 });
    expect(old.notes).toHaveLength(2);
    expect(old.progress.done).toContain('p7');
    expect((await builder.req('POST', `/api/v1/build-sessions/${sessionId}/upgrade`, { releaseId: v11 })).statusCode).toBe(409);
    await expect(sql.query('UPDATE build_sessions SET release_id = $2 WHERE id = $1', [sessionId, v11])).rejects.toThrow(/stays on its release/);
  });
});

describe('issue reports (EXP-04)', () => {
  let issueId: string;
  it('carry release, file and page from the server; the creator is notified', async () => {
    const s = (await start(other)).json().session;
    const r = await other.req('POST', `/api/v1/build-sessions/${s.id}/issues`, {
      page: 9, category: 'instruction_error', description: '마지막 그림에서 부품 색이 설명과 달라요.', blocking: true,
    });
    expect(r.statusCode).toBe(201);
    const issue = r.json();
    issueId = issue.id;
    expect(issue).toMatchObject({ page: 9, filePage: 1, release: { id: v10, version: '1.0' }, viewerRole: 'reporter' });
    expect(issue.file.filename).toBe('last-step.png');
    const row = (await sql.query('SELECT release_id, instruction_asset_id, page FROM build_issues WHERE id = $1', [issueId])).rows[0];
    expect(row.release_id && row.instruction_asset_id && row.page).toBeTruthy();
    expect((await other.req('GET', `/api/v1/build-sessions/${s.id}`)).json().session.blocked).toBe(true);
    const n = (await owner.req('GET', '/api/v1/me/notifications')).json().items.find((x: any) => x.kind === 'build_issue');
    expect(n).toMatchObject({ refId: issueId, actor: { handle: other.handle } });
  });

  it('creator answers, reporter controls visibility, staff hides — with an event trail and audit', async () => {
    expect((await builder.req('GET', `/api/v1/build-issues/${issueId}`)).statusCode).toBe(404);
    const asOwner = (await owner.req('GET', `/api/v1/build-issues/${issueId}`)).json();
    expect(asOwner.issue).toMatchObject({ viewerRole: 'creator', reporter: { handle: other.handle } });
    expect((await other.req('PATCH', `/api/v1/build-issues/${issueId}`, { status: 'resolved' })).statusCode).toBe(403);
    expect((await owner.req('PATCH', `/api/v1/build-issues/${issueId}`, { visibility: 'public' })).statusCode).toBe(403);
    const answered = (await owner.req('PATCH', `/api/v1/build-issues/${issueId}`, { status: 'resolved', response: 'v1.1에서 그림을 고쳤어요.' })).json();
    expect(answered.issue.status).toBe('resolved');
    expect((await other.req('GET', '/api/v1/me/notifications')).json().items.some((x: any) => x.kind === 'issue_update' && x.refId === issueId)).toBe(true);

    let summary = (await guest(app).req('GET', `/api/v1/creations/${creationId}/issues/summary`)).json();
    expect(summary.resolved).toHaveLength(0);   // reporter has not allowed public display
    await other.req('PATCH', `/api/v1/build-issues/${issueId}`, { visibility: 'public' });
    summary = (await guest(app).req('GET', `/api/v1/creations/${creationId}/issues/summary`)).json();
    expect(summary.resolved[0]).toMatchObject({ page: 9, version: '1.0', creatorResponse: 'v1.1에서 그림을 고쳤어요.' });
    expect(JSON.stringify(summary)).not.toContain(other.handle);

    expect((await owner.req('PATCH', `/api/v1/admin/build-issues/${issueId}`, { hidden: true, note: '스팸' })).statusCode).toBe(403);
    const hidden = (await mod.req('PATCH', `/api/v1/admin/build-issues/${issueId}`, { hidden: true, note: '개인 정보 포함' })).json();
    expect(hidden.events.map((e: any) => e.state)).toEqual(['open', 'resolved', 'visibility:public', 'hidden']);
    expect((await guest(app).req('GET', `/api/v1/creations/${creationId}/issues/summary`)).json().resolved).toHaveLength(0);
    const audits = (await sql.query("SELECT action FROM audit_events WHERE object_id = $1 ORDER BY id", [issueId])).rows.map((r) => r.action);
    expect(audits).toEqual(['build_issue.created', 'build_issue.updated', 'build_issue.updated', 'build_issue.staff_action']);
    await expect(sql.query("UPDATE build_issues SET description = 'changed it' WHERE id = $1", [issueId])).rejects.toThrow(/cannot be rewritten/);
  });

  it('escalation reaches the ops queue once; public descriptions refuse contact details', async () => {
    const s = (await other.req('GET', '/api/v1/build-sessions')).json().items[0];
    const iss = (await other.req('POST', `/api/v1/build-sessions/${s.id}/issues`, { page: 2, category: 'missing_part', description: '봉투에 2x4 빨강이 하나 모자라요.' })).json();
    expect((await other.req('POST', `/api/v1/build-issues/${iss.id}/escalate`, { note: '답이 없어요' })).statusCode).toBe(200);
    expect((await other.req('POST', `/api/v1/build-issues/${iss.id}/escalate`, {})).statusCode).toBe(409);
    expect((await mod.req('GET', '/api/v1/admin/build-issues?filter=escalated')).json().items.some((i: any) => i.id === iss.id)).toBe(true);
    const leak = await other.req('POST', `/api/v1/build-sessions/${s.id}/issues`, { page: 2, category: 'other', description: '연락 주세요 010-1234-5678', visibility: 'public' });
    expect(leak.statusCode).toBe(422);
  });
});

describe('completion and reviews (EXP-07)', () => {
  it('a completed build can be reviewed publicly or privately and links back to the creation', async () => {
    const s = (await start(builder)).json().session;   // new session on v1.0 (old one was superseded)
    expect((await builder.req('POST', `/api/v1/build-sessions/${s.id}/review`, { accuracy: 5, difficulty: 2 })).statusCode).toBe(422);
    await builder.req('POST', `/api/v1/build-sessions/${s.id}/complete`, {});
    const photo = await upload(builder, png(), { filename: 'done.png', mime: 'image/png', purpose: 'build_review' });
    const r = await builder.req('POST', `/api/v1/build-sessions/${s.id}/review`, { accuracy: 4, difficulty: 2, buildMinutes: 45, comment: '아이랑 같이 만들었어요', mediaAssetId: photo.assetId });
    expect(r.statusCode).toBe(201);
    expect((await builder.req('PATCH', `/api/v1/build-sessions/${s.id}/progress`, { revision: 0, page: 2 })).statusCode).toBe(409);
    const list = (await guest(app).req('GET', `/api/v1/creations/${slug}`)).json();
    const reviews = (await guest(app).req('GET', `/api/v1/creations/${list.creation.id}/reviews`)).json();
    expect(reviews.summary).toMatchObject({ count: 1, accuracy: 4 });
    expect(reviews.items[0]).toMatchObject({ comment: '아이랑 같이 만들었어요', version: '1.0', author: { handle: builder.handle } });
    expect((await guest(app).req('GET', reviews.items[0].photoUrl)).statusCode).toBe(200);
    expect((await owner.req('GET', '/api/v1/me/notifications')).json().items.some((n: any) => n.kind === 'build_review')).toBe(true);

    await builder.req('PATCH', `/api/v1/build-sessions/${s.id}/review`, { visibility: 'private' });
    expect((await guest(app).req('GET', `/api/v1/creations/${creationId}/reviews`)).json().items).toHaveLength(0);
    expect((await guest(app).req('GET', reviews.items[0].photoUrl)).statusCode).toBe(404);
  });

  it('a public review can be reported and held by moderation', async () => {
    const s = (await start(other)).json().session;
    await other.req('POST', `/api/v1/build-sessions/${s.id}/complete`, {});
    const rev = (await other.req('POST', `/api/v1/build-sessions/${s.id}/review`, { accuracy: 1, difficulty: 5, comment: '광고성 후기 예시입니다' })).json();
    const rep = await owner.req('POST', '/api/v1/reports', { objectType: 'build_review', objectId: rev.id, reason: 'spam', details: '광고 링크가 들어간 후기입니다.' });
    expect(rep.statusCode).toBe(201);
    await mod.req('PATCH', `/api/v1/admin/reviews/cases/${rep.json().id}`, { status: 'in_review' });
    await mod.req('PATCH', `/api/v1/admin/reviews/cases/${rep.json().id}`, { status: 'temporary_action', note: '검토 중 숨김' });
    expect((await guest(app).req('GET', `/api/v1/creations/${creationId}/reviews`)).json().items.some((r: any) => r.id === rev.id)).toBe(false);
    expect((await other.req('PATCH', `/api/v1/build-sessions/${s.id}/review`, { comment: '수정' })).statusCode).toBe(403);
  });
});

describe('FAQ and access (EXP-08, §8)', () => {
  it('creator FAQ is public; others cannot edit', async () => {
    const put = await owner.req('PUT', `/api/v1/creations/${creationId}/faqs`, { items: [{ question: '바퀴가 빠져요', answer: '3단계에서 끝까지 눌러 주세요.' }] });
    expect(put.json().items).toHaveLength(1);
    expect((await other.req('PUT', `/api/v1/creations/${creationId}/faqs`, { items: [] })).statusCode).toBe(404);
    expect((await guest(app).req('GET', `/api/v1/creations/${creationId}/faqs`)).json().items[0].question).toBe('바퀴가 빠져요');
  });

  it('a paused release keeps the session readable but files show a safe message', async () => {
    const s = (await start(builder, (await sql.query("SELECT id FROM creation_releases WHERE creation_id = $1 AND version = '1.1'", [creationId])).rows[0].id)).json().session;
    const v11 = (await builder.req('GET', `/api/v1/build-sessions/${s.id}`)).json().release.id;
    await owner.req('PATCH', `/api/v1/releases/${v11}`, { status: 'paused' });
    const d = (await builder.req('GET', `/api/v1/build-sessions/${s.id}`)).json();
    expect(d.access.ok).toBe(false);
    expect(d.access.reason).toContain('멈췄어요');
    expect(d.pages.files.every((f: any) => f.fileUrl === null)).toBe(true);
    expect((await start(other, v11)).statusCode).toBe(404);
  });
});

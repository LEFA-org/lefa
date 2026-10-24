import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { guest, makeApp, newCreation, publish, signup, type Client } from './helpers.js';

// UAT: "정책 페이지와 신고 접수/처리 추적이 실제 작동한다." + PRD §9 infringement flow.
let app: FastifyInstance;
let owner: Client, mod: Client, reporter: Client;
let creation: { id: string; slug: string };

beforeAll(async () => {
  app = await makeApp();
  owner = await signup(app, ['creator']);
  mod = await signup(app, ['moderator']);
  reporter = await signup(app);
  creation = await newCreation(owner, '신고 대상 작품');
  await publish(owner, creation.id);
});
afterAll(async () => { await app.close(); });

const details = '제 원본 디자인을 무단으로 복제한 작품입니다. 원본 링크: https://example.com/orig';

describe('report intake', () => {
  it('guest reports need an email and return a tracking code that works', async () => {
    const g = guest(app);
    expect((await g.req('POST', '/api/v1/reports', { objectType: 'creation', objectId: creation.id, reason: 'copyright', details })).statusCode).toBe(400);
    const res = await g.req('POST', '/api/v1/reports', { objectType: 'creation', objectId: creation.id, reason: 'copyright', details, reporterEmail: 'holder@example.com' });
    expect(res.statusCode).toBe(201);
    const { caseNumber, trackingCode } = res.json();
    expect(caseNumber).toMatch(/^R-\d{6}$/);
    const track = await g.req('GET', `/api/v1/reports/track?code=${trackingCode}`);
    expect(track.json()).toMatchObject({ caseNumber, status: 'open', statusLabel: '접수됨' });
    expect(track.json().decisionNote).toBeUndefined();
    expect((await g.req('GET', '/api/v1/reports/track?code=WRONGCODE123')).statusCode).toBe(404);
  });

  it('cannot report objects the reporter cannot see', async () => {
    const hidden = await newCreation(owner, 'hidden');
    const res = await reporter.req('POST', '/api/v1/reports', { objectType: 'creation', objectId: hidden.id, reason: 'spam', details });
    expect(res.statusCode).toBe(404);
  });

  it('members see their own reports', async () => {
    await reporter.req('POST', '/api/v1/reports', { objectType: 'creation', objectId: creation.id, reason: 'inappropriate', details });
    const mine = await reporter.req('GET', '/api/v1/reports/mine');
    expect(mine.json().items.length).toBeGreaterThan(0);
    expect((await owner.req('GET', '/api/v1/reports/mine')).json().items).toHaveLength(0);
  });
});

describe('infringement flow: 접수 → 검토 → 임시 조치 → 소명 → 판단 기록 → 복원', () => {
  it('runs end to end with content effects and history', async () => {
    const filed = await reporter.req('POST', '/api/v1/reports', { objectType: 'creation', objectId: creation.id, reason: 'copyright', details });
    const caseId = filed.json().id;

    // Queue: high priority first.
    const queue = await mod.req('GET', '/api/v1/admin/reviews?type=cases');
    expect(queue.json().items.find((i: any) => i.id === caseId).priority).toBe('high');

    // Non-staff cannot act on cases.
    expect((await owner.req('PATCH', `/api/v1/admin/reviews/cases/${caseId}`, { status: 'dismissed', note: 'x' })).statusCode).toBe(403);

    expect((await mod.req('PATCH', `/api/v1/admin/reviews/cases/${caseId}`, { status: 'temporary_action', note: 'x' })).statusCode).toBe(409);
    expect((await mod.req('PATCH', `/api/v1/admin/reviews/cases/${caseId}`, { status: 'in_review', escalatedTo: 'legal' })).statusCode).toBe(200);
    expect((await mod.req('PATCH', `/api/v1/admin/reviews/cases/${caseId}`, { status: 'temporary_action', note: '저작권 신고로 임시 비공개' })).statusCode).toBe(200);

    // Temporary action hides the work publicly and freezes the owner's edits.
    expect((await guest(app).req('GET', `/api/v1/creations/${creation.slug}`)).statusCode).toBe(404);
    expect((await owner.req('GET', `/api/v1/creations/${creation.slug}`)).json().creation.lifecycleStatus).toBe('restricted');
    expect((await owner.req('PATCH', `/api/v1/creations/${creation.id}`, { title: 'x' })).statusCode).toBe(403);

    // Respondent sees the case (without reporter identity) and submits a statement.
    const cases = (await owner.req('GET', '/api/v1/studio/cases')).json().items;
    const mine = cases.find((c: any) => c.id === caseId);
    expect(mine).toBeTruthy();
    expect(mine.reporterId).toBeUndefined();
    expect(mine.reporterEmail).toBeUndefined();
    expect((await reporter.req('POST', `/api/v1/studio/cases/${caseId}/statement`, { statement: '저는 당사자가 아닙니다만...' })).statusCode).toBe(404);
    expect((await owner.req('POST', `/api/v1/studio/cases/${caseId}/statement`, { statement: '2023년 제작 기록과 원본 파일을 첨부합니다.' })).statusCode).toBe(200);

    await mod.req('PATCH', `/api/v1/admin/reviews/cases/${caseId}`, { status: 'awaiting_response' });
    // Closing requires a decision record.
    const noNote = await app.inject({ method: 'PATCH', url: `/api/v1/admin/reviews/cases/${caseId}`, headers: { cookie: mod.cookie, 'content-type': 'application/json' }, payload: JSON.stringify({ status: 'resolved_restored', note: ' ' }) });
    expect(noNote.statusCode).toBe(422);
    const done = await mod.req('PATCH', `/api/v1/admin/reviews/cases/${caseId}`, { status: 'resolved_restored', note: '소명 자료로 독자 창작 확인. 복원.' });
    expect(done.json().resolvedAt).toBeTruthy();

    expect((await guest(app).req('GET', `/api/v1/creations/${creation.slug}`)).statusCode).toBe(200);
    expect((await reporter.req('GET', '/api/v1/reports/mine')).json().items.find((i: any) => i.id === caseId).statusLabel).toBe('처리 완료 (복원)');

    const detail = (await mod.req('GET', `/api/v1/admin/reviews/cases/${caseId}`)).json();
    expect(detail.case.trackingCodeHash).toBeUndefined();
    expect(detail.case.respondentStatement).toContain('2023년');
    const actions = detail.history.map((h: any) => h.action);
    expect(actions).toEqual(expect.arrayContaining([
      'report.created', 'case.updated', 'moderation.temporary_action', 'report.statement_submitted', 'moderation.resolved_restored',
    ]));
  });

  it('resolved_removed takes the work down permanently for the owner too', async () => {
    const c = await newCreation(owner, '삭제될 작품');
    await publish(owner, c.id);
    const id = (await reporter.req('POST', '/api/v1/reports', { objectType: 'creation', objectId: c.id, reason: 'safety', details })).json().id;
    await mod.req('PATCH', `/api/v1/admin/reviews/cases/${id}`, { status: 'in_review' });
    await mod.req('PATCH', `/api/v1/admin/reviews/cases/${id}`, { status: 'resolved_removed', note: '안전 정책 위반' });
    expect((await owner.req('GET', `/api/v1/creations/${c.id}`)).json().creation.lifecycleStatus).toBe('removed');
    expect((await owner.req('PATCH', `/api/v1/creations/${c.id}`, { lifecycleStatus: 'active' })).statusCode).toBe(403);
  });
});

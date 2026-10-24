import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { makeLdrModel } from '../src/dev/pdf-writer.js';
import { approveRights, guest, makeApp, png, seedCatalog, signup, sql, upload, uploadInstructions, type Client } from './helpers.js';

// PRD S7 §10 gates. Litor sends files with its own bearer token; the payload follows Litor's wire form
// (parts by designation, ordered steps, revision records).
let app: FastifyInstance;
let creator: Client, mod: Client, visitor: Client;
let token: string, connectionId: string;

const LAYERS = [
  { part: '3001.dat', color: 4, positions: [[0, 0], [80, 0]] as Array<[number, number]> },
  { part: '3003.dat', color: 14, positions: [[20, 0], [60, 0]] as Array<[number, number]> },
  { part: '3004.dat', color: 0, positions: [[40, 0]] as Array<[number, number]> },
];
const MODEL = makeLdrModel({ name: 'Litor Lighthouse', layers: LAYERS });
const MODEL_HASH = createHash('sha256').update(Buffer.from(MODEL, 'utf8')).digest('hex');
const BOM = [{ part: '3001.dat', color: 4, quantity: 2 }, { part: '3003.dat', color: 14, quantity: 2 }, { part: '3004.dat', color: 0, quantity: 1 }];
const graph = (over: Partial<{ model_hash: string; steps: unknown[]; instances: unknown[] }> = {}) => ({
  schema_version: '1.0', model_hash: MODEL_HASH,
  steps: [{ id: 10, name: '바닥' }, { id: 11, name: '벽' }, { id: 12, name: '지붕', note: '살짝 눌러 주세요' }],
  instances: [
    { id: 1, part: '3001.dat', color: 4, step: 10 }, { id: 2, part: '3001.dat', color: 4, step: 10 },
    { id: 3, part: '3003.dat', color: 14, step: 11 }, { id: 4, part: '3003.dat', color: 14, step: 11 },
    { id: 5, part: '3004.dat', color: 0, step: 12 },
  ],
  ...over,
});

/** Requests as the Litor desktop app: bearer token, no cookie, no Origin. */
const litor = (method: string, url: string, body?: unknown, headers: Record<string, string> = {}, bearer = token): Promise<LightMyRequestResponse> =>
  app.inject({
    method: method as any, url,
    headers: { authorization: `Bearer ${bearer}`, ...(body !== undefined && !Buffer.isBuffer(body) && { 'content-type': 'application/json' }), ...headers },
    payload: Buffer.isBuffer(body) ? body : body === undefined ? undefined : JSON.stringify(body),
  });

async function litorUpload(bytes: Buffer, filename: string, mime: string, purpose: string) {
  const pre = await litor('POST', '/api/v1/assets/presign', { filename, mime, byteSize: bytes.length, purpose });
  expect(pre.statusCode).toBe(201);
  const put = await litor('PUT', pre.json().upload.url, bytes, { 'content-type': mime });
  expect(put.statusCode).toBe(200);
  return pre.json().assetId as string;
}
const json = (v: unknown) => Buffer.from(JSON.stringify(v), 'utf8');

async function files(opts: { model?: string; bom?: unknown; graph?: unknown; delta?: unknown; renders?: number } = {}) {
  return {
    model_asset: await litorUpload(Buffer.from(opts.model ?? MODEL, 'utf8'), 'lighthouse.ldr', 'application/x-ldraw', 'model'),
    bom_asset: await litorUpload(json(opts.bom ?? BOM), 'bom.json', 'application/vnd.lefa+json', 'litor_bom'),
    render_assets: await Promise.all(Array.from({ length: opts.renders ?? 1 }, () => litorUpload(png(), 'render.png', 'image/png', 'gallery'))),
    ...(opts.graph !== null && { step_graph_asset: await litorUpload(json(opts.graph ?? graph()), 'steps.json', 'application/vnd.lefa+json', 'step_graph') }),
    ...(opts.delta !== undefined && { revision_delta_asset: await litorUpload(json(opts.delta), 'log.json', 'application/vnd.lefa+json', 'revision_delta') }),
  };
}

beforeAll(async () => {
  app = await makeApp();
  creator = await signup(app, ['creator']);
  mod = await signup(app, ['moderator']);
  visitor = await signup(app);
  await seedCatalog();
  const c = await creator.req('POST', '/api/v1/integrations/litor/connect', { deviceLabel: 'MacBook', grants: ['publish_drafts'], agree: true });
  expect(c.statusCode).toBe(201);
  token = c.json().token;
  connectionId = c.json().connection.id;
});
afterAll(async () => { await app.close(); });

describe('connection (ECO-01)', () => {
  it('is explicit, shown once, scoped to publishing endpoints', async () => {
    expect(token).toMatch(/^litor_/);
    const list = (await creator.req('GET', '/api/v1/integrations/litor/connections')).json().items;
    expect(list[0]).toMatchObject({ id: connectionId, tokenHint: token.slice(-4), deviceLabel: 'MacBook' });
    expect(JSON.stringify(list)).not.toContain(token);
    expect((await sql.query('SELECT token_hash FROM integration_connections WHERE id = $1', [connectionId])).rows[0].token_hash).not.toContain(token);
    expect((await litor('GET', '/api/v1/integrations/litor/me')).json()).toMatchObject({ handle: creator.handle, grants: ['publish_drafts'] });
    // The token reaches nothing else: not the user's library, not settings, not other creations.
    for (const url of ['/api/v1/me', '/api/v1/me/library', '/api/v1/studio/creations']) expect((await litor('GET', url)).statusCode).toBe(403);
    expect((await litor('POST', '/api/v1/integrations/litor/connect', { grants: ['publish_drafts'], agree: true })).statusCode).toBe(403);
    expect((await visitor.req('POST', '/api/v1/integrations/litor/connect', { grants: ['publish_drafts'], agree: true })).statusCode).toBe(403);   // creators only
  });
});

describe('publish → private draft (ECO-02, ECO-03, §10)', () => {
  let jobId: string, creationId: string, releaseId: string;

  it('a new work arrives as a private draft; nothing becomes public on the way', async () => {
    const r = await litor('POST', '/api/v1/integrations/litor/publish-jobs', {
      schema_version: '1.0', local_project_ref: 'proj-lighthouse', model_hash: MODEL_HASH, title: 'Litor 등대',
      manifest: { ...(await files({ delta: [{ revision: 1, note: '바닥 완성', stats: { added: 2 } }, { revision: 2, stats: { added: 3, moved: 1 } }] })),
        analysis: { tool: 'Litor ANALYZE', version: '0.2', warnings: [{ code: 'balance', message: '지붕 쪽이 무거워 보여요', step: 3 }] } },
      permissions: { visibility: 'private', publish_requested: true },
    });
    expect(r.statusCode).toBe(201);
    const job = r.json().job;
    jobId = job.id; creationId = job.creationId; releaseId = job.releaseId;
    expect(job.status).toBe('draft_created');
    expect(job.warnings.map((w: any) => w.code)).toEqual(expect.arrayContaining(['balance', 'publish_not_automatic']));
    expect(job.warnings.find((w: any) => w.code === 'balance')).toMatchObject({ source: 'litor', limit: expect.stringContaining('다시 계산하지') });
    const c = (await sql.query('SELECT lifecycle_status, visibility FROM creations WHERE id = $1', [creationId])).rows[0];
    expect(c).toEqual({ lifecycle_status: 'draft', visibility: 'private' });
    expect((await sql.query('SELECT status, version FROM creation_releases WHERE id = $1', [releaseId])).rows[0]).toEqual({ status: 'draft', version: '1.0' });
    expect((await guest(app).req('GET', `/api/v1/creations/${creationId}`)).statusCode).toBe(404);
    // BOM came from the model, the step graph was checked against the same release's model.
    const rel = (await creator.req('GET', `/api/v1/releases/${releaseId}`)).json();
    expect(rel.bom.summary.required).toBe(5);
    expect(rel.stepGraph).toMatchObject({ state: 'valid', stepCount: 3 });
    // Revision history is private until the creator chooses.
    const deltas = (await creator.req('GET', `/api/v1/creations/${creationId}/revision-deltas`)).json().items;
    expect(deltas[0]).toMatchObject({ revisions: 2, summary: { added: 5, moved: 1 }, publishedBuildLogId: null });
    expect((await creator.req('GET', `/api/v1/creations/${creationId}/build-log`)).json().items).toHaveLength(0);
    expect((await visitor.req('GET', `/api/v1/creations/${creationId}/revision-deltas`)).json().items).toHaveLength(0);
  });

  it('model hash or BOM mismatches are refused with the reason; nothing is left behind', async () => {
    const before = (await sql.query('SELECT count(*)::int AS n FROM creation_releases')).rows[0].n;
    let r = await litor('POST', '/api/v1/integrations/litor/publish-jobs', {
      schema_version: '1.0', local_project_ref: 'proj-x', model_hash: 'a'.repeat(64), title: '해시 틀림', manifest: await files(),
    });
    expect(r.statusCode).toBe(422);
    expect(r.json()).toMatchObject({ job: { status: 'failed', errorCode: 'model_hash_mismatch' }, error: { message: expect.stringContaining('해시') } });
    r = await litor('POST', '/api/v1/integrations/litor/publish-jobs', {
      schema_version: '1.0', local_project_ref: 'proj-x', model_hash: MODEL_HASH, title: '부품표 틀림',
      manifest: await files({ bom: [...BOM.slice(0, 2), { part: '3004.dat', color: 0, quantity: 3 }] }),
    });
    expect(r.json()).toMatchObject({ job: { errorCode: 'bom_mismatch' }, error: { details: { changed: [{ partId: '3004', from: 1, to: 3 }] } } });
    expect((await sql.query('SELECT count(*)::int AS n FROM creation_releases')).rows[0].n).toBe(before);
    expect((await sql.query("SELECT count(*)::int AS n FROM creations WHERE title IN ('해시 틀림', '부품표 틀림')")).rows[0].n).toBe(0);
    expect((await litor('POST', '/api/v1/integrations/litor/publish-jobs', { schema_version: '2.0' })).json().job.errorCode).toBe('manifest_invalid');
  });

  it('an inconsistent step graph is stored as invalid: the release stays PDF-only, with reasons', async () => {
    const wrong = graph({ instances: [
      { id: 1, part: '3001.dat', color: 4, step: 10 }, { id: 2, part: '3001.dat', color: 4, step: 11 },
      { id: 3, part: '3003.dat', color: 14, step: 11 }, { id: 4, part: '3003.dat', color: 14, step: 11 }, { id: 5, part: '3004.dat', color: 0, step: 12 },
    ] });
    const r = await litor('POST', '/api/v1/integrations/litor/publish-jobs', {
      schema_version: '1.0', creation_id: creationId, local_project_ref: 'proj-lighthouse', model_hash: MODEL_HASH, manifest: await files({ graph: wrong }),
    });
    expect(r.statusCode).toBe(201);
    expect(r.json().job.warnings[0]).toMatchObject({ code: 'step_graph_invalid', errors: [{ code: 'step_mismatch', step: 1 }, { code: 'step_mismatch', step: 2 }] });
    const rel = (await creator.req('GET', `/api/v1/releases/${r.json().job.releaseId}`)).json();
    expect(rel.release.version).toBe('1.1');
    expect(rel.stepGraph.state).toBe('invalid');
    expect((await creator.req('GET', `/api/v1/releases/${r.json().job.releaseId}/step-graph`)).statusCode).toBe(404);
    // Existing creation: renders are not pushed into a gallery automatically.
    expect(r.json().job.warnings.some((w: any) => w.code === 'renders_pending')).toBe(true);
    // Rollback = discard the draft; v1.0 is untouched.
    expect((await litor('POST', `/api/v1/integrations/litor/publish-jobs/${r.json().job.id}/discard`, {})).statusCode).toBe(403);
    expect((await creator.req('POST', `/api/v1/integrations/litor/publish-jobs/${r.json().job.id}/discard`, {})).json().job.status).toBe('discarded');
    expect((await sql.query('SELECT count(*)::int AS n FROM creation_releases WHERE creation_id = $1', [creationId])).rows[0].n).toBe(1);
  });

  it('removing the model from a draft also drops its snapshot and step graph', async () => {
    const r = await litor('POST', '/api/v1/integrations/litor/publish-jobs', {
      schema_version: '1.0', creation_id: creationId, local_project_ref: 'proj-lighthouse', model_hash: MODEL_HASH, manifest: await files(),
    });
    const rid = r.json().job.releaseId;
    const rel = (await creator.req('GET', `/api/v1/releases/${rid}`)).json();
    expect(rel.stepGraph.state).toBe('valid');
    expect((await creator.req('DELETE', `/api/v1/releases/${rid}/assets/${rel.model.id}`)).statusCode).toBe(200);
    expect((await creator.req('GET', `/api/v1/releases/${rid}`)).json().stepGraph).toBeNull();
    expect((await sql.query('SELECT count(*)::int AS n FROM model_snapshots WHERE release_id = $1', [rid])).rows[0].n).toBe(0);
    await creator.req('POST', `/api/v1/integrations/litor/publish-jobs/${r.json().job.id}/discard`, {});
  });

  it('the same release then builds exactly like any other: PDF, readiness, review, and 3D steps', async () => {
    await creator.req('PATCH', `/api/v1/creations/${creationId}`, { summary: '등대' });
    expect((await creator.req('POST', `/api/v1/creations/${creationId}/publish`, { visibility: 'public' })).statusCode).toBe(200);   // render is in the gallery
    await approveRights(creator, mod, creationId, { photo_display: true, model_publish: true, instructions_distribution: true, paid_sale: false, physical_kit: false });
    await creator.req('POST', `/api/v1/releases/${releaseId}/assets`, { assetId: await uploadInstructions(creator), kind: 'instructions' });
    expect((await creator.req('POST', `/api/v1/releases/${releaseId}/submit-review`, {})).statusCode).toBe(200);
    expect((await mod.req('PATCH', `/api/v1/admin/reviews/releases/${releaseId}`, { status: 'published', note: 'ok' })).statusCode).toBe(200);

    const steps = (await visitor.req('GET', `/api/v1/releases/${releaseId}/step-graph`)).json();
    expect(steps.steps.map((s: any) => [s.index, s.name, s.refs, s.parts.map((p: any) => `${p.partId}/${p.colorId}x${p.quantity}`)])).toEqual([
      [1, '바닥', 2, ['3001/4x2']], [2, '벽', 2, ['3003/14x2']], [3, '지붕', 1, ['3004/0x1']],
    ]);
    const s = (await visitor.req('POST', '/api/v1/build-sessions', { releaseId })).json().session;
    expect((await visitor.req('GET', `/api/v1/build-sessions/${s.id}`)).json().stepGraph).toMatchObject({ stepCount: 3 });
    await expect(sql.query('DELETE FROM step_graph_assets WHERE release_id = $1', [releaseId])).rejects.toThrow(/immutable/);
  });

  it('the creator can turn the private history into a build log entry, once', async () => {
    const delta = (await creator.req('GET', `/api/v1/creations/${creationId}/revision-deltas`)).json().items[0];
    const r = await creator.req('POST', `/api/v1/revision-deltas/${delta.id}/publish`, { title: 'Litor 제작 기록', body: '바닥부터 지붕까지' });
    expect(r.statusCode).toBe(201);
    expect((await guest(app).req('GET', `/api/v1/creations/${creationId}/build-log`)).json().items[0].body).toContain('Litor 기록 2개');
    expect((await creator.req('POST', `/api/v1/revision-deltas/${delta.id}/publish`, { title: 'x' })).statusCode).toBe(409);
  });

  it('after disconnecting, nothing more can be sent', async () => {
    await creator.req('POST', '/api/v1/integrations/litor/disconnect', { connectionId });
    expect((await litor('GET', '/api/v1/integrations/litor/me')).statusCode).toBe(401);
    expect((await litor('POST', '/api/v1/assets/presign', { filename: 'a.ldr', mime: 'application/x-ldraw', byteSize: 10, purpose: 'model' })).statusCode).toBe(401);
    const fresh = (await creator.req('POST', '/api/v1/integrations/litor/connect', { grants: ['publish_drafts'], agree: true })).json();
    token = fresh.token;
    expect((await litor('GET', '/api/v1/integrations/litor/me')).statusCode).toBe(200);
    void jobId;
  });
});

describe('PDF-only works stay PDF-only; analytics never expose individuals (§10, ECO-07)', () => {
  it('no step graph → no 3D steps anywhere', async () => {
    const { publishedBuild } = await import('./helpers.js');
    const b = await publishedBuild(creator, mod, 'PDF 전용');
    expect((await visitor.req('GET', `/api/v1/releases/${b.releaseId}`)).json().stepGraph).toBeNull();
    expect((await visitor.req('GET', `/api/v1/releases/${b.releaseId}/step-graph`)).statusCode).toBe(404);
    const s = (await visitor.req('POST', '/api/v1/build-sessions', { releaseId: b.releaseId })).json().session;
    expect((await visitor.req('GET', `/api/v1/build-sessions/${s.id}`)).json().stepGraph).toBeNull();
  });

  it('only the owner sees analytics, and groups under five are withheld', async () => {
    const { publishedBuild } = await import('./helpers.js');
    const b = await publishedBuild(creator, mod, '통계');
    const builders = await Promise.all(Array.from({ length: 6 }, () => signup(app)));
    for (const [i, u] of builders.entries()) {
      const s = (await u.req('POST', '/api/v1/build-sessions', { releaseId: b.releaseId })).json().session;
      await u.req('PATCH', `/api/v1/build-sessions/${s.id}/progress`, { revision: 0, page: 2 });
      if (i < 2) await u.req('POST', `/api/v1/build-sessions/${s.id}/complete`, {});
    }
    expect((await visitor.req('GET', `/api/v1/studio/creations/${b.creation.id}/analytics`)).statusCode).toBe(404);
    const a = (await creator.req('GET', `/api/v1/studio/creations/${b.creation.id}/analytics`)).json();
    expect(a.minGroup).toBe(5);
    expect(a.releases[0]).toMatchObject({ sessions: 6, started: 6, completed: null, completionRate: 33, medianMinutes: null });
    const text = JSON.stringify(a);
    for (const u of builders) { expect(text).not.toContain(u.userId); expect(text).not.toContain(u.handle); }
  });
});

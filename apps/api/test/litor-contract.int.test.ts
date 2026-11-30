// 07-19 · 07-10 계약 테스트: Litor API의 실제 응답을 모두 OpenAPI(docs/litor-openapi.json)로 검사하고, 스냅샷으로 contracts/litor/*.json에 남긴다.
// Litor 저장소의 crates/litor_lefa/tests/contract.rs가 이 파일들을 실제 Rust 클라이언트로 읽는다 (CI: litor-contract 작업).
// 응답이 바뀌면 이 테스트가 깨진다 — 의도한 변경이면 UPDATE_CONTRACT=1로 다시 쓰고, OpenAPI · docs/litor-api.md · Litor types.rs를 같이 고친다
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Ajv } from 'ajv';
import { beforeAll, describe, expect, it } from 'vitest';
import { OPENAPI } from '../src/routes/litor/openapi';
import { useFakePack } from './fake-pack';

const ROOT = join(import.meta.dirname, '../../..');
const DIR = join(ROOT, 'contracts/litor');
const DOC = join(ROOT, 'docs/litor-openapi.json');
const UPDATE = process.env.UPDATE_CONTRACT === '1';
const docText = () => `${JSON.stringify(OPENAPI, null, 2)}\n`;

describe('Litor OpenAPI document', () => {
  it('docs/litor-openapi.json is written from src/routes/litor/openapi.ts', () => {
    if (UPDATE) writeFileSync(DOC, docText());
    expect(existsSync(DOC) ? readFileSync(DOC, 'utf8') : '', 'run UPDATE_CONTRACT=1 pnpm --filter @lefa/api test litor-contract').toBe(docText());
  });
});

type Exchange = { name: string; request: { method: string; path: string; target: string; headers?: Record<string, string> }; response: { status: number; headers: Record<string, string>; body: unknown; bodyText?: string; bodyBase64?: string } };

// ── 스냅샷을 실행마다 같게: id는 처음 나온 순서대로, 시각 · 토큰 · ETag는 고정 값으로
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const TIME = /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(Z|[+-]\d{2}(?::?\d{2})?)/g;
function normalizer() {
  const ids = new Map<string, string>();
  const text = (s: string) => s
    .replace(UUID, (u) => { const k = u.toLowerCase(); if (!ids.has(k)) ids.set(k, `00000000-0000-4000-8000-${String(ids.size + 1).padStart(12, '0')}`); return ids.get(k)!; })
    .replace(TIME, (_m, zone: string) => `2026-01-01T00:00:00.000${zone === 'Z' ? 'Z' : '+00:00'}`)
    .replace(/lefa_[A-Za-z0-9_-]{4,}/g, (t) => `lefa_${'x'.repeat(t.length - 5)}`);
  const walk = (v: unknown): unknown => (typeof v === 'string' ? text(v) : Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v);
  return { text, walk };
}

const url = process.env.DATABASE_URL_TEST;
describe.skipIf(!url)('Litor API contract', () => {
  let app: typeof import('../src/server')['default'];
  let db: typeof import('../src/lib/db')['db']; let t: typeof import('@lefa/db'); let o: typeof import('drizzle-orm');
  let pipe: typeof import('@lefa/pipeline'); let tokens: typeof import('../src/lib/tokens');
  let owner = ''; let fan = ''; let token = '';
  const captured: Exchange[] = [];
  const ajv = new Ajv({ strict: false, allErrors: true });
  ajv.addFormat('uuid', /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  ajv.addFormat('date-time', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/);
  ajv.addFormat('binary', true);
  ajv.addSchema(OPENAPI, 'lefa');
  const problems: string[] = [];

  /** Litor처럼 부르고, 응답을 OpenAPI로 검사해 이름을 붙여 남긴다 */
  async function call(name: string, method: string, path: string, target: string, init: { body?: unknown; form?: FormData; as?: string | null; headers?: Record<string, string> } = {}) {
    const headers = new Headers(init.headers);
    const as = init.as === undefined ? token : init.as;
    if (as) headers.set('authorization', `Bearer ${as}`);
    let body: BodyInit | undefined;
    if (init.form) body = init.form;
    else if (init.body !== undefined) { body = typeof init.body === 'string' ? init.body : JSON.stringify(init.body); headers.set('content-type', 'application/json'); }
    const r = await app.request(`/api/litor/v1${target}`, { method, body, headers });
    const type = r.headers.get('content-type') ?? '';
    const raw = Buffer.from(await r.arrayBuffer());
    const json = type.includes('application/json') && raw.length ? JSON.parse(raw.toString('utf8')) : null;
    // 계약: 적힌 상태 코드여야 하고, 본문이 그 스키마에 맞아야 한다
    const op = (OPENAPI.paths as Record<string, Record<string, { responses: Record<string, { content?: { 'application/json': { schema: { $ref: string } } } }> }>>)[path]?.[method.toLowerCase()];
    const doc = op?.responses[String(r.status)];
    if (!doc) problems.push(`${name}: ${method} ${path} → ${r.status} is not in the OpenAPI document`);
    else if (doc.content) {
      const ok = ajv.validate({ $ref: `lefa${doc.content['application/json'].schema.$ref}` }, json);
      if (!ok) problems.push(`${name}: ${method} ${path} → ${r.status} doesn't match its schema: ${ajv.errorsText(ajv.errors)}\n${JSON.stringify(json)}`);
    } else if (raw.length && r.status !== 200) problems.push(`${name}: ${r.status} should have no body`);
    const keep: Record<string, string> = {};
    for (const h of ['content-type', 'etag', 'content-disposition']) { const v = r.headers.get(h); if (v) keep[h] = h === 'etag' ? '"etag"' : v.split(';')[0] === 'application/json' ? 'application/json' : v; }
    const n = normalizer();
    const ex: Exchange = {
      name, request: { method, path, target: n.text(`/api/litor/v1${target}`), ...(init.headers ? { headers: { ...init.headers, ...(init.headers['if-none-match'] ? { 'if-none-match': '"etag"' } : {}) } } : {}) },
      response: { status: r.status, headers: keep, body: n.walk(json), ...(json === null && raw.length ? (Buffer.from(raw.toString('utf8')).equals(raw) ? { bodyText: raw.toString('utf8') } : { bodyBase64: raw.toString('base64') }) : {}) },
    };
    captured.push(ex);
    return { status: r.status, json, headers: r.headers };
  }
  const png = (n: number) => new File([Buffer.concat([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64'), Buffer.from([n])])], `shot-${n}.png`, { type: 'image/png' });
  const model = (name: string) => new File([`0 FILE ${name}\n1 4 0 0 0 1 0 0 0 1 0 0 0 1 3001.dat\n`], name);
  const form = (fields: Record<string, string | File | File[]>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) for (const x of Array.isArray(v) ? v : [v]) f.append(k, x); return f; };
  const convert = async (revisionId: string, parts: unknown[], diff: Record<string, string[]> = {}, opts: { makeCurrent?: boolean; sync?: boolean } = {}) => {
    process.env.FAKE_PACK_MS = '0';
    process.env.FAKE_PACK_PARTS = JSON.stringify(parts);
    process.env.FAKE_PACK_DIFF = JSON.stringify({ added: [], removed: [], moved: [], recolored: [], replaced: [], ...diff });
    const r = await pipe.convertRevision(db, revisionId, opts);
    if (!r.ok) throw new Error(JSON.stringify(r.failure));
  };

  beforeAll(async () => {
    const storage = mkdtempSync(join(tmpdir(), 'lefa-contract-'));
    process.env.STORAGE_DIR = storage;
    useFakePack(storage);
    o = await import('drizzle-orm'); t = await import('@lefa/db'); ({ db } = await import('../src/lib/db'));
    pipe = await import('@lefa/pipeline'); tokens = await import('../src/lib/tokens');
    ({ default: app } = await import('../src/server'));
    const stamp = Date.now();
    // 핸들은 전체에서 하나 — 전에 돈 이 테스트의 것을 비운다 (스냅샷에 그대로 남게)
    await db.update(t.profiles).set({ handle: null }).where(o.sql`lower(${t.profiles.handle}) = 'ana-builds'`);
    const [u1, u2, u3] = await db.insert(t.users).values([{ email: `contract-owner-${stamp}@t.local`, passwordHash: 'x' }, { email: `contract-fan-${stamp}@t.local`, passwordHash: 'x' }, { email: `contract-new-${stamp}@t.local`, passwordHash: 'x' }]).returning();
    owner = u1!.id; fan = u2!.id;
    await db.insert(t.profiles).values([{ userId: owner, displayName: 'Ana', handle: 'ana-builds' }, { userId: fan, displayName: 'Ben' }, { userId: u3!.id, displayName: 'New member' }]);
    token = await tokens.createToken(owner, 'Litor on Ana’s Mac');
    const newcomer = await tokens.createToken(u3!.id, 'Litor on a new Mac');
    const stranger = await tokens.createToken(fan, 'Litor on Ben’s Mac');

    // ── 계정
    await call('me', 'GET', '/me', '/me');
    await call('me_no_handle', 'GET', '/me', '/me', { as: newcomer });
    const verifier = randomBytes(32).toString('base64url');
    const code = await tokens.createConnectCode(owner, 'Litor on Ana’s Mac', createHash('sha256').update(verifier).digest('base64url'));
    await call('exchange', 'POST', '/connect/exchange', '/connect/exchange', { as: null, body: { code, code_verifier: verifier } });
    await call('exchange_bad_code', 'POST', '/connect/exchange', '/connect/exchange', { as: null, body: { code, code_verifier: verifier } });

    // ── 프로젝트 · 버전
    const created = await call('project_create', 'POST', '/projects', '/projects', { body: { title: 'Castle' } });
    const P = created.json.project.id as string;
    await call('project_create_untitled', 'POST', '/projects', '/projects', { body: { title: '  ' } });
    await call('project_not_found', 'GET', '/projects/{id}', `/projects/${P}`, { as: stranger });
    const v1 = await call('revision_upload', 'POST', '/projects/{id}/revisions', `/projects/${P}/revisions`, { form: form({ file: model('castle.ldr'), current: 'true', label: 'First walls' }) });
    const PARTS1 = [{ id: '1', part: '3001', color: 4, x: 0 }, { id: '2', part: '3001', color: 1, x: 40 }, { id: '3', part: '3023', color: 14, x: 80 }];
    await convert(v1.json.revision.id, PARTS1, {}, { makeCurrent: true });
    const cam = { position: [0, 0, 100] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: 40 };
    const [c1, c2, c3, c4] = await db.insert(t.comments).values([
      { authorId: fan, targetKind: 'project', targetId: P, body: 'This wall leans a little' },
      { authorId: fan, targetKind: 'project', targetId: P, body: 'Window here?' },
      { authorId: fan, targetKind: 'project', targetId: P, body: 'Lovely shape from this side' },
      { authorId: fan, targetKind: 'project', targetId: P, body: 'Tile is loose' },
    ]).returning();
    await db.insert(t.annotations).values([
      { commentId: c1!.id, revisionId: v1.json.revision.id, number: 1, anchorKind: 'part', partId: 1n, localPoint: [1.5, 0, -2], localNormal: [0, 1, 0], camera: cam },
      { commentId: c2!.id, revisionId: v1.json.revision.id, number: 2, anchorKind: 'part', partId: 2n, localPoint: [4, 5, 6], camera: cam, pose: { poseId: 'open-gate' } },
      { commentId: c3!.id, revisionId: v1.json.revision.id, number: 3, anchorKind: 'surface', partId: null, localPoint: [10, 20, 30], camera: cam },
      { commentId: c4!.id, revisionId: v1.json.revision.id, number: 4, anchorKind: 'connection', partId: 3n, otherPartId: 1n, localPoint: [0, 3.2, 0], camera: cam },
    ]);
    await db.insert(t.comments).values({ authorId: owner, targetKind: 'project', targetId: P, parentId: c2!.id, body: 'Good idea' });
    // v2: Sync, 부품 2가 움직이고 3이 빠졌다
    const v2 = await call('revision_upload_sync', 'POST', '/projects/{id}/revisions', `/projects/${P}/revisions`, { form: form({ file: model('castle.ldr'), base: '1' }) });
    await convert(v2.json.revision.id, [PARTS1[0], { ...PARTS1[1], x: 48 }, { id: '18446744073709551615', part: '3001', color: 4, x: 120 }], { moved: ['2'], removed: ['3'] }, { sync: true });
    await call('revision_conflict', 'POST', '/projects/{id}/revisions', `/projects/${P}/revisions`, { form: form({ file: model('castle.ldr'), base: '1' }) });
    const v3 = await call('revision_upload_current', 'POST', '/projects/{id}/revisions', `/projects/${P}/revisions`, { form: form({ file: model('castle.ldr'), base: '2', force: 'true', label: 'Roof' }) });
    await call('publish_not_ready', 'PATCH', '/projects/{id}', `/projects/${P}`, { body: { publish: { revision: 3, visibility: 'public' } } });
    await call('revision_cancel', 'POST', '/projects/{id}/revisions/{number}/cancel', `/projects/${P}/revisions/3/cancel`);
    await call('revision_failed', 'GET', '/projects/{id}/revisions', `/projects/${P}/revisions?id=${v3.json.revision.id}`);
    await call('revision_retry', 'POST', '/projects/{id}/revisions/{number}/retry', `/projects/${P}/revisions/3/retry`);
    await call('revision_retry_waiting', 'POST', '/projects/{id}/revisions/{number}/retry', `/projects/${P}/revisions/3/retry`);
    await call('revision_cancel_converted', 'POST', '/projects/{id}/revisions/{number}/cancel', `/projects/${P}/revisions/2/cancel`);
    await call('revision_retry_converted', 'POST', '/projects/{id}/revisions/{number}/retry', `/projects/${P}/revisions/2/retry`);
    await (await import('../src/lib/conversions')).cancelConversion(P, 3); // 남은 작업이 다른 테스트에 남지 않게

    // ── 핀 영향 · 피드백
    await call('pin_impact', 'POST', '/projects/{id}/pin-impact', `/projects/${P}/pin-impact`, { body: { revision: 2 } });
    const mat = (x: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
    await call('pin_impact_local', 'POST', '/projects/{id}/pin-impact', `/projects/${P}/pin-impact`, { body: { parts: [{ id: '1', part: '3001', color: 15, transform: mat(0) }, { id: '2', part: '3001', color: 1, transform: mat(40) }] } });
    await call('pin_impact_bad', 'POST', '/projects/{id}/pin-impact', `/projects/${P}/pin-impact`, { body: {} });
    await call('feedback_before_publish', 'GET', '/projects/{id}/feedback', `/projects/${P}/feedback`);
    await call('publish', 'PATCH', '/projects/{id}', `/projects/${P}`, { body: { publish: { revision: 2, visibility: 'public', note: 'Taller gate' } } });
    const fb = await call('feedback', 'GET', '/projects/{id}/feedback', `/projects/${P}/feedback`);
    await call('feedback_unchanged', 'GET', '/projects/{id}/feedback', `/projects/${P}/feedback`, { headers: { 'if-none-match': fb.headers.get('etag')! } });
    await call('feedback_revision', 'GET', '/projects/{id}/feedback', `/projects/${P}/feedback?revision=2`);
    await call('feedback_bad_revision', 'GET', '/projects/{id}/feedback', `/projects/${P}/feedback?revision=abc`);
    await call('feedback_reply', 'POST', '/projects/{id}/feedback/{commentId}/replies', `/projects/${P}/feedback/${c1!.id}/replies`, { body: { body: 'Fixed in the next version' } });
    await call('feedback_reply_empty', 'POST', '/projects/{id}/feedback/{commentId}/replies', `/projects/${P}/feedback/${c1!.id}/replies`, { body: { body: '   ' } });
    await call('feedback_resolve', 'PATCH', '/projects/{id}/feedback/{commentId}', `/projects/${P}/feedback/${c1!.id}`, { body: { status: 'resolved' } });
    await call('feedback_reattach', 'PATCH', '/projects/{id}/feedback/{commentId}', `/projects/${P}/feedback/${c2!.id}`, { body: { partId: '18446744073709551615', localPoint: [0, 8, 0], localNormal: [0, 1, 0] } });
    await call('feedback_reattach_not_in_review', 'PATCH', '/projects/{id}/feedback/{commentId}', `/projects/${P}/feedback/${c1!.id}`, { body: { partId: '1' } });
    await call('feedback_comment_not_found', 'PATCH', '/projects/{id}/feedback/{commentId}', `/projects/${P}/feedback/${c1!.id.replace(/.$/, (d) => (d === '0' ? '1' : '0'))}`, { body: { status: 'resolved' } });

    // ── 사진 · 설명서 · 부품
    await call('media_gallery', 'POST', '/projects/{id}/media', `/projects/${P}/media`, { form: form({ to: 'gallery', files: [png(1), png(2)] }) });
    await call('media_post_draft', 'POST', '/projects/{id}/media', `/projects/${P}/media`, { form: form({ to: 'post_draft', files: [png(3)] }) });
    await call('media_bad_target', 'POST', '/projects/{id}/media', `/projects/${P}/media`, { form: form({ to: 'wall', files: [png(4)] }) });
    await call('instructions', 'PUT', '/projects/{id}/instructions', `/projects/${P}/instructions`, { form: form({ file: new File([Buffer.from('%PDF-1.4\nsteps\n%%EOF')], 'castle.pdf', { type: 'application/pdf' }) }) });
    await call('instructions_not_pdf', 'PUT', '/projects/{id}/instructions', `/projects/${P}/instructions`, { form: form({ file: new File(['hello'], 'castle.pdf') }) });
    await call('wanted', 'POST', '/projects/{id}/wanted', `/projects/${P}/wanted`, { body: { revision: 2, lines: [{ part: '3001', color: 4, qty: 2 }, { part: '3001.dat', color: 4, qty: 1 }] } });
    await call('wanted_unlinked', 'POST', '/wanted', '/wanted', { body: { name: 'Gate parts', lines: [{ part: '3023', color: 14, qty: 4 }] } });
    await call('wanted_bad_line', 'POST', '/wanted', '/wanted', { body: { lines: [{ part: '3001', color: -1, qty: 1 }] } });

    // ── 읽기 (위에서 바뀐 것이 다 보이는 상태로)
    await call('revision', 'GET', '/projects/{id}/revisions', `/projects/${P}/revisions?id=${v2.json.revision.id}`);
    await call('revisions', 'GET', '/projects/{id}/revisions', `/projects/${P}/revisions`);
    await call('revision_source', 'GET', '/projects/{id}/revisions/{number}/source', `/projects/${P}/revisions/1/source`);
    await call('revision_source_not_found', 'GET', '/projects/{id}/revisions/{number}/source', `/projects/${P}/revisions/9/source`);
    await call('project_rename', 'PATCH', '/projects/{id}', `/projects/${P}`, { body: { title: 'Castle on the hill' } });
    await call('project', 'GET', '/projects/{id}', `/projects/${P}`);
    await call('projects', 'GET', '/projects', '/projects');

    // ── 안전장치
    await call('too_large', 'POST', '/projects', '/projects', { body: { title: 'x'.repeat(1024 * 1024 + 10) } });
    // 실제 HTTP처럼 Content-Length를 보낸다 (app.request는 붙이지 않는다) — 같은 키로 크기가 다른 요청은 422
    const sized = (b: unknown) => ({ body: JSON.stringify(b), headers: { 'idempotency-key': 'contract-key-1', 'content-length': String(Buffer.byteLength(JSON.stringify(b))) } });
    await call('idempotent_first', 'POST', '/projects', '/projects', sized({ title: 'Tower' }));
    await call('idempotency_mismatch', 'POST', '/projects', '/projects', sized({ title: 'Another tower' }));
    const gone = await tokens.createToken(owner, 'Litor on an old Mac');
    await call('token_revoke', 'DELETE', '/token', '/token', { as: gone });
    await call('unauthorized', 'GET', '/me', '/me', { as: gone });
    await call('unauthorized_projects', 'GET', '/projects', '/projects', { as: null });
  });

  it('every answer is in the OpenAPI document and matches its schema', () => {
    expect(problems).toEqual([]);
  });

  it('every route in the document was called and answered with success', () => {
    const called = new Set(captured.filter((x) => x.response.status < 300).map((x) => `${x.request.method} ${x.request.path}`));
    const documented = Object.entries(OPENAPI.paths).flatMap(([path, ms]) => Object.keys(ms).map((m) => `${m.toUpperCase()} ${path}`));
    expect(documented.filter((d) => !called.has(d))).toEqual([]);
  });

  it('every error carries a code from the fixed list', () => {
    const errors = captured.filter((x) => x.response.status >= 400);
    expect(errors.filter((x) => typeof (x.response.body as { code?: unknown })?.code !== 'string').map((x) => x.name)).toEqual([]);
  });

  it('the answers match the snapshots in contracts/litor', () => {
    mkdirSync(DIR, { recursive: true });
    const names = new Set(captured.map((x) => x.name));
    expect(names.size, 'two exchanges share a name').toBe(captured.length);
    const changed: string[] = [];
    for (const ex of captured) {
      const file = join(DIR, `${ex.name}.json`);
      const text = `${JSON.stringify(ex, null, 2)}\n`;
      if (UPDATE || !existsSync(file)) writeFileSync(file, text);
      else if (readFileSync(file, 'utf8') !== text) changed.push(ex.name);
    }
    const stale = readdirSync(DIR).filter((f) => f.endsWith('.json') && !names.has(f.replace(/\.json$/, '')));
    expect({ changed, stale }, 'the Litor API answered differently than its snapshot. If that was meant, run UPDATE_CONTRACT=1 and update docs/litor-api.md, openapi.ts and Litor’s types.rs').toEqual({ changed: [], stale: [] });
  });
});

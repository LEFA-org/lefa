import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import pg from 'pg';
import sharp from 'sharp';
import { crc32, deflateSync } from 'node:zlib';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

process.env.NODE_ENV = 'test';
const TEST_DB = process.env.TEST_DATABASE_URL ?? 'postgres://lefa_owner@127.0.0.1:54329/lefa_test';
export const ORIGIN = 'http://localhost:3000';

export async function makeApp(): Promise<FastifyInstance> {
  const config = loadConfig({
    DATABASE_URL: TEST_DB,
    STORAGE_SIGNING_SECRET: 'test-secret',
    STORAGE_DIR: mkdtempSync(join(tmpdir(), 'lefa-storage-')),
    ALLOWED_ORIGINS: ORIGIN,
    LDRAW_DIR: process.env.LDRAW_DIR ?? '',
  } as NodeJS.ProcessEnv);
  return buildApp(config);
}

/** Owner connection for asserting DB state directly. */
export const sql = new pg.Pool({ connectionString: TEST_DB, max: 2 });

let n = 0;
const uniq = () => `${Date.now().toString(36)}${(n++).toString(36)}`;

export interface Client {
  cookie: string;
  userId: string;
  handle: string;
  req: (method: string, url: string, body?: unknown, headers?: Record<string, string>) => Promise<LightMyRequestResponse>;
}

export function guest(app: FastifyInstance): Client {
  return client(app, '', '', '');
}

function client(app: FastifyInstance, cookie: string, userId: string, handle: string): Client {
  return {
    cookie, userId, handle,
    req: (method, url, body, headers = {}) =>
      app.inject({
        method: method as any, url,
        headers: { origin: ORIGIN, ...(cookie && { cookie }), ...(body !== undefined && !Buffer.isBuffer(body) && { 'content-type': 'application/json' }), ...headers },
        payload: Buffer.isBuffer(body) ? body : body === undefined ? undefined : JSON.stringify(body),
      }),
  };
}

export async function signup(app: FastifyInstance, roles: string[] = []): Promise<Client> {
  const handle = `u_${uniq()}`.slice(0, 30);
  const res = await app.inject({
    method: 'POST', url: '/api/v1/auth/signup', headers: { origin: ORIGIN, 'content-type': 'application/json' },
    payload: JSON.stringify({ email: `${handle}@test.local`, password: 'correct-horse-battery', displayName: handle, handle }),
  });
  if (res.statusCode !== 201) throw new Error(`signup failed: ${res.body}`);
  const cookie = String(res.headers['set-cookie']).split(';')[0]!;
  const userId = res.json().user.id as string;
  for (const r of roles) await sql.query('INSERT INTO user_roles (user_id, role) VALUES ($1, $2) ON CONFLICT DO NOTHING', [userId, r]);
  return client(app, cookie, userId, handle);
}

export async function newCreation(c: Client, title = '테스트 작품') {
  const res = await c.req('POST', '/api/v1/creations', { title, summary: 'summary', category: 'vehicle' });
  if (res.statusCode !== 201) throw new Error(`create failed: ${res.statusCode} ${res.body}`);
  return res.json() as { id: string; slug: string; lifecycleStatus: string };
}

// Minimal valid files
function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** 1x1 RGBA PNG; `withText` adds a tEXt chunk carrying a location string. */
export function png(withText = false): Buffer {
  const ihdr = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    ...(withText ? [pngChunk('tEXt', Buffer.from('Location\0Seoul 37.56,126.97', 'latin1'))] : []),
    pngChunk('IDAT', deflateSync(Buffer.from([0, 255, 0, 0, 255]))),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
export const PNG_1PX = png();

/** 8x4 JPEG with EXIF orientation 6 (rotate 90°) and a GPS-looking description string. */
export async function jpegWithExif(): Promise<Buffer> {
  return sharp({ create: { width: 8, height: 4, channels: 3, background: { r: 200, g: 80, b: 60 } } })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .withExifMerge({ IFD0: { ImageDescription: 'GPSLatitude=37.5665;GPSLongitude=126.9780' } })
    .toBuffer();
}

export const PDF_CLEAN = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n', 'latin1');
export const PDF_JS = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog /OpenAction << /S /Java#53cript /JS (app.alert(1)) >> >> endobj\n%%EOF\n', 'latin1');

export async function upload(c: Client, file: Buffer, opts: { filename: string; mime: string; purpose: string; visibility?: string }) {
  const pre = await c.req('POST', '/api/v1/assets/presign', { filename: opts.filename, mime: opts.mime, byteSize: file.length, purpose: opts.purpose, visibility: opts.visibility ?? 'private' });
  if (pre.statusCode !== 201) return { pre, put: null as LightMyRequestResponse | null };
  const { upload: u, assetId } = pre.json();
  const put = await c.req('PUT', u.url, file, { 'content-type': opts.mime });
  return { pre, put, assetId: assetId as string };
}

/** Uploads a gallery image and attaches it, so the creation can be published (COM-01). */
export async function addImage(c: Client, creationId: string, opts: { caption?: string } = {}) {
  const up = await upload(c, png(), { filename: 'photo.png', mime: 'image/png', purpose: 'gallery' });
  if (up.put?.statusCode !== 200) throw new Error(`image upload failed: ${up.put?.body ?? up.pre.body}`);
  const res = await c.req('POST', `/api/v1/creations/${creationId}/media`, { assetId: up.assetId, caption: opts.caption ?? '' });
  if (res.statusCode !== 201) throw new Error(`add media failed: ${res.body}`);
  return res.json() as { id: string; assetId: string; url: string };
}

export async function publish(c: Client, creationId: string, visibility: 'public' | 'unlisted' = 'public') {
  await addImage(c, creationId);
  const res = await c.req('POST', `/api/v1/creations/${creationId}/publish`, { visibility });
  if (res.statusCode !== 200) throw new Error(`publish failed: ${res.body}`);
  return res.json();
}

// ---------------------------------------------------------------- S2 builders
import { makeLdrModel, makePdf } from '../src/dev/pdf-writer.js';

export const SAMPLE_LDR = makeLdrModel({
  name: 'Test Tower',
  layers: [
    { part: '3001.dat', color: 4, positions: [[0, 0], [80, 0]] },
    { part: '3001.dat', color: 1, positions: [[40, 0]] },
    { part: '3003.dat', color: 14, positions: [[20, 0], [60, 0]] },
  ],
});
// Expected BOM for SAMPLE_LDR: 3001/red ×2, 3001/blue ×1, 3003/yellow ×2.
export const SAMPLE_PDF = makePdf([{ title: 'Step 1', lines: ['Place two red 2x4 bricks'] }, { title: 'Step 2' }, { title: 'Step 3' }]);

/** Catalog rows the tests rely on (the real catalog comes from LDRAW_DIR via catalog:import). */
export async function seedCatalog() {
  await sql.query(`INSERT INTO parts (id, name) VALUES ('3001', 'Brick  2 x  4'), ('3003', 'Brick  2 x  2'), ('3004', 'Brick  1 x  2')
                   ON CONFLICT DO NOTHING`);
  await sql.query(`INSERT INTO colors (id, name, rgb) VALUES (1, 'Blue', '#1E5AA8'), (4, 'Red', '#B40000'), (14, 'Yellow', '#FAC80A'), (0, 'Black', '#1B2A34')
                   ON CONFLICT DO NOTHING`);
}

export async function uploadModel(c: Client, text = SAMPLE_LDR, filename = 'tower.ldr') {
  const up = await upload(c, Buffer.from(text, 'utf8'), { filename, mime: filename.endsWith('.io') ? 'application/x-bricklink-studio' : 'application/x-ldraw', purpose: 'model' });
  if (up.put?.statusCode !== 200) throw new Error(`model upload failed: ${up.put?.body ?? up.pre.body}`);
  return up.assetId!;
}
export async function uploadInstructions(c: Client, pdf = SAMPLE_PDF) {
  const up = await upload(c, pdf, { filename: 'instructions.pdf', mime: 'application/pdf', purpose: 'instructions' });
  if (up.put?.statusCode !== 200) throw new Error(`pdf upload failed: ${up.put?.body ?? up.pre.body}`);
  return up.assetId!;
}

/** Approves a rights record with the given scopes for a creation (owner submits, moderator approves). */
export async function approveRights(owner: Client, mod: Client, creationId: string, scope: Record<string, boolean>) {
  const r = await owner.req('POST', `/api/v1/rights/${creationId}`, { rightsType: 'original', scope, declaration: '직접 설계한 오리지널' });
  await owner.req('PATCH', `/api/v1/rights/record/${r.json().id}`, { reviewState: 'submitted' });
  const ok = await mod.req('PATCH', `/api/v1/admin/reviews/rights/${r.json().id}`, { reviewState: 'approved', note: '확인' });
  if (ok.statusCode !== 200) throw new Error(`rights approval failed: ${ok.body}`);
  return r.json().id as string;
}

/** Draft release with model + PDF + BOM extracted from the model. */
export async function draftBuildRelease(owner: Client, creationId: string, version = '1.0') {
  const rel = (await owner.req('POST', `/api/v1/creations/${creationId}/releases`, { version, changelog: 'first' })).json();
  await owner.req('POST', `/api/v1/releases/${rel.id}/assets`, { assetId: await uploadModel(owner), kind: 'model' });
  await owner.req('POST', `/api/v1/releases/${rel.id}/assets`, { assetId: await uploadInstructions(owner), kind: 'instructions' });
  const imp = await owner.req('POST', `/api/v1/releases/${rel.id}/bom/import`, { source: 'model', apply: true });
  if (imp.statusCode !== 200) throw new Error(`bom import failed: ${imp.body}`);
  return rel.id as string;
}

/** Full happy path: published creation + rights + submitted + published release. */
export async function publishedBuild(owner: Client, mod: Client, title = '빌드 가능한 작품') {
  const c = await newCreation(owner, title);
  await publish(owner, c.id);
  await approveRights(owner, mod, c.id, { photo_display: true, model_publish: true, instructions_distribution: true, paid_sale: false, physical_kit: false });
  const releaseId = await draftBuildRelease(owner, c.id);
  const sub = await owner.req('POST', `/api/v1/releases/${releaseId}/submit-review`, {});
  if (sub.statusCode !== 200) throw new Error(`submit failed: ${sub.body}`);
  const pub = await mod.req('PATCH', `/api/v1/admin/reviews/releases/${releaseId}`, { status: 'published', note: '검토 완료' });
  if (pub.statusCode !== 200) throw new Error(`publish failed: ${pub.body}`);
  return { creation: c, releaseId };
}

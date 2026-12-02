// Litor API v1 계약 (07-19): docs/litor-api.md를 OpenAPI 3.1로. docs/litor-openapi.json은 이것을 그대로 쓴 것이다 (test/litor-contract.int.test.ts가 맞는지 본다).
// 응답 모양은 엄격하다(적지 않은 필드가 오면 계약 테스트가 깨진다) — 필드를 더하면 여기와 docs/litor-api.md, Litor의 types.rs를 같이 고친다
import { ERROR_CODES } from './auth';
import { API } from './account';

type Schema = Record<string, unknown>;
const str: Schema = { type: 'string' };
const int: Schema = { type: 'integer' };
const num: Schema = { type: 'number' };
const bool: Schema = { type: 'boolean' };
const time: Schema = { type: 'string', format: 'date-time' };
const uuid: Schema = { type: 'string', format: 'uuid' };
const oneOf = (...values: string[]): Schema => ({ type: 'string', enum: values });
const list = (items: Schema): Schema => ({ type: 'array', items });
const vec3: Schema = { type: 'array', items: num, minItems: 3, maxItems: 3 };
const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });
/** null도 되는 것 (JSON Schema 2020-12 — OpenAPI 3.1) */
const orNull = (s: Schema): Schema => (s.$ref ? { anyOf: [s, { type: 'null' }] } : { ...s, type: [s.type as string, 'null'] });
/** 닫힌 객체: 적힌 필드만. optional에 적은 것만 빠질 수 있다 */
const obj = (properties: Record<string, Schema>, optional: string[] = [], open = false): Schema => ({
  type: 'object', properties, required: Object.keys(properties).filter((k) => !optional.includes(k)), additionalProperties: open,
});

const schemas: Record<string, Schema> = {
  Error: obj({ error: str, code: oneOf(...ERROR_CODES), conflict: obj({ latest: ref('Revision') }), revision: ref('Revision') }, ['conflict', 'revision']),
  Me: obj({
    user: obj({ id: uuid, handle: orNull(str), displayName: str, avatarUrl: orNull(str) }),
    token: obj({ name: str, prefix: str, createdAt: time, lastUsedAt: orNull(time) }),
    api: obj({ version: { type: 'integer', const: API.version }, features: list(str) }),
  }),
  Exchange: obj({ token: str }),
  LatestRevision: obj({ number: int, status: ref('RevisionStatus'), partCount: orNull(int), createdAt: time, label: str }),
  Project: obj({
    id: uuid, title: str, slug: str, url: str, status: oneOf('draft', 'published', 'private', 'archived'), kind: oneOf('showcase', 'buildable'),
    coverUrl: orNull(str), hasModel: bool, photoCount: int, unpublishedMedia: bool, currentRevision: orNull(int),
    latestRevision: orNull(ref('LatestRevision')), updatedAt: time, createdAt: time,
  }),
  ProjectOne: obj({ project: ref('Project') }),
  Projects: obj({ projects: list(ref('Project')) }),
  RevisionStatus: oneOf('uploaded', 'converting', 'ready', 'failed'),
  Revision: obj({
    id: uuid, number: int, label: str, status: ref('RevisionStatus'),
    failure: orNull(obj({ step: str, message: str, detail: {} }, ['detail'])),
    progress: orNull(obj({ stage: oneOf('submit', 'parse', 'convert', 'map', 'preview', 'publish'), pct: num, at: time })),
    partCount: orNull(int), modelHash: orNull(str), isCurrent: bool, createdAt: time,
  }),
  RevisionOne: obj({ revision: ref('Revision') }),
  Revisions: obj({ revisions: list(ref('Revision')) }),
  /** GET …/revisions: the list, or with ?id= the one revision itself */
  RevisionsOrOne: { oneOf: [ref('Revisions'), ref('Revision')] },
  Uploaded: obj({ revision: obj({ id: uuid, number: int, status: oneOf('uploaded') }), status_url: str, page: str }),
  Feedback: obj({
    number: int, status: oneOf('open', 'resolved', 'needs_review'),
    part: { ...orNull(str), pattern: '^[0-9]{1,20}$', description: 'Litor PartInstanceId (u64) as decimal text' }, other_part: orNull(str),
    anchor_kind: oneOf('part', 'surface', 'connection'), local_point: vec3, local_normal: orNull(vec3),
    camera: obj({ position: vec3, target: vec3, fov: num }, [], true),
    pose: orNull(obj({ poseId: str, joints: { type: 'object', additionalProperties: vec3 } }, ['poseId', 'joints'])),
    rebase: orNull(obj({ fromRevisionId: uuid, reason: oneOf('carried', 'removed', 'replaced', 'moved', 'recolored', 'no_stable_id') })),
    revision: int, model_hash: orNull(str), comment_id: uuid, body: str, created_at: time, author: str,
    target_kind: oneOf('project', 'post'), target_id: uuid, replies: list(ref('Reply')),
  }),
  FeedbackList: obj({ project: uuid, feedback: list(ref('Feedback')) }),
  Reply: obj({ id: uuid, author: str, body: str, created_at: time }),
  ReplyOne: obj({ reply: ref('Reply') }),
  PinImpact: obj({
    impact: obj({
      from: orNull(int), to: orNull(int), ready: bool, total: int, stay: int, move: int, orphaned: int,
      pins: list(obj({ comment_id: uuid, number: int, part: orNull(str), reason: oneOf('carried', 'removed', 'replaced', 'moved', 'recolored', 'no_stable_id'), outcome: oneOf('stay', 'move', 'orphaned'), body: str, author: str })),
    }),
  }),
  Stored: obj({ id: uuid, url: str }),
  MediaUploaded: obj({ media: list(ref('Stored')), post: ref('Stored') }, ['post']),
  Instructions: obj({ instructions: obj({ id: uuid, url: str, bytes: int }) }),
  Wanted: obj({ wanted: ref('Stored') }),
};

// 요청 본문 (문서용 — 서버가 직접 확인한다)
const wantedLines = obj({ part: str, color: int, qty: int });
const localPart = obj({ id: { type: 'string', pattern: '^[0-9]{1,20}$' }, part: str, color: int, transform: { type: 'array', items: num, minItems: 16, maxItems: 16 } });

type Op = { summary: string; auth?: false; body?: Schema; multipart?: Schema; ok: [number, string | null, Record<string, string>?]; errors: number[]; feature?: (typeof API.features)[number] };
const ops: Record<string, Partial<Record<'get' | 'post' | 'patch' | 'put' | 'delete', Op>>> = {
  '/me': { get: { summary: 'The token’s account, the token, and this server’s API version and features', ok: [200, 'Me'], errors: [401] } },
  '/token': { delete: { summary: 'Revoke the token that made the request (Disconnect account)', ok: [204, null], errors: [401] } },
  '/connect/exchange': { post: { summary: 'Trade a browser sign-in code (with its PKCE verifier) for a token', auth: false, body: obj({ code: str, code_verifier: str }), ok: [200, 'Exchange'], errors: [400] } },
  '/projects': {
    get: { summary: 'My projects, most recently updated first', ok: [200, 'Projects'], errors: [401] },
    post: { summary: 'Create a private draft', body: obj({ title: str }), ok: [201, 'ProjectOne'], errors: [400, 401, 413, 422, 429] },
  },
  '/projects/{id}': {
    get: { summary: 'One project', ok: [200, 'ProjectOne'], errors: [401, 404] },
    patch: { summary: 'Rename, and/or publish a revision (the only act that changes what others see)', body: obj({ title: str, publish: obj({ revision: int, visibility: oneOf('public', 'private'), note: str }, ['note']) }, ['title', 'publish']), ok: [200, 'ProjectOne'], errors: [400, 401, 404, 409] },
  },
  '/projects/{id}/revisions': {
    get: { summary: 'Revisions, newest first; with ?id= one revision (for polling a conversion)', ok: [200, 'RevisionsOrOne'], errors: [401, 404] },
    post: { summary: 'Upload a revision (Sync, or Publish’s upload with current=true)', multipart: obj({ file: { type: 'string', format: 'binary' }, label: str, current: oneOf('true', 'false'), base: str, force: oneOf('true') }, ['label', 'current', 'base', 'force']), ok: [202, 'Uploaded'], errors: [400, 401, 404, 409, 413, 429] },
  },
  '/projects/{id}/revisions/{number}/source': { get: { summary: 'The uploaded original file (application/octet-stream, Content-Disposition: attachment)', ok: [200, null, { 'content-disposition': 'attachment; filename="…"' }], errors: [401, 404] } },
  '/projects/{id}/revisions/{number}/retry': { post: { summary: 'Convert a failed or cancelled revision again from its upload. 202 when queued, 200 when it already waits or runs. Never makes it current', ok: [202, 'RevisionOne'], errors: [401, 404, 409, 429], feature: 'conversion_retry' } },
  '/projects/{id}/revisions/{number}/cancel': { post: { summary: 'Stop a waiting or running conversion: failed with failure.step "cancelled". The file stays', ok: [200, 'RevisionOne'], errors: [401, 404, 409], feature: 'conversion_cancel' } },
  '/projects/{id}/pin-impact': { post: { summary: 'What publishing would do to the open pins on the current revision. Changes nothing', body: { oneOf: [obj({ revision: int }), obj({ parts: list(localPart) })] }, ok: [200, 'PinImpact'], errors: [400, 401, 404], feature: 'pin_impact' } },
  '/projects/{id}/feedback': { get: { summary: 'Part-pinned comments. Sends an ETag; with If-None-Match and nothing changed, 304 with no body', ok: [200, 'FeedbackList', { etag: '"…"' }], errors: [304, 400, 401, 404], feature: 'feedback_etag' } },
  '/projects/{id}/feedback/{commentId}/replies': { post: { summary: 'Reply as the token’s user', body: obj({ body: str }), ok: [201, 'ReplyOne'], errors: [400, 401, 404] } },
  '/projects/{id}/feedback/{commentId}': { patch: { summary: 'Resolve, reopen, or re-attach a needs_review pin to a part', body: obj({ status: oneOf('open', 'resolved'), partId: str, localPoint: vec3, localNormal: orNull(vec3) }, ['status', 'partId', 'localPoint', 'localNormal']), ok: [200, 'Feedback'], errors: [400, 401, 403, 404, 409] } },
  '/projects/{id}/media': { post: { summary: 'Photos to the gallery, the cover, or a draft post', multipart: obj({ files: list({ type: 'string', format: 'binary' }), to: oneOf('gallery', 'cover', 'post_draft') }), ok: [201, 'MediaUploaded'], errors: [400, 401, 404, 409, 413] } },
  '/projects/{id}/instructions': { put: { summary: 'Set the instructions PDF for a model version (the current one unless `revision` is given), replacing that version’s earlier PDF', multipart: obj({ file: { type: 'string', format: 'binary' }, revision: { type: 'integer', description: 'Version number to attach it to' } }, ['revision']), ok: [200, 'Instructions'], errors: [400, 401, 404, 413] } },
  '/projects/{id}/wanted': { post: { summary: 'A Wanted list from Litor’s parts list, linked to the project', body: obj({ name: str, revision: int, lines: list(wantedLines) }, ['name', 'revision']), ok: [201, 'Wanted'], errors: [400, 401, 404] } },
  '/wanted': { post: { summary: 'A Wanted list with no project: parts only, the model never leaves the Mac', body: obj({ name: str, lines: list(wantedLines) }, ['name']), ok: [201, 'Wanted'], errors: [400, 401], feature: 'wanted_unlinked' } },
};

const ERROR_TEXT: Record<number, string> = { 304: 'Not modified (no body)', 400: 'Bad request', 401: 'No token, or a revoked or expired one', 403: 'Not allowed', 404: 'Not found, or not yours (never 403 for that)', 409: 'Conflict: see the error code', 413: 'Too large', 422: 'Idempotency-Key used for a different request', 429: 'Too many requests' };
const PARAMS: Record<string, Schema> = { id: uuid, number: int, commentId: uuid };

function operation(path: string, op: Op) {
  const content = (name: string | null) => (name ? { content: { 'application/json': { schema: ref(name) } } } : {});
  const [okStatus, okSchema, okHeaders] = op.ok;
  const responses: Record<string, unknown> = {
    [okStatus]: { description: 'OK', ...content(okSchema), ...(okHeaders ? { headers: Object.fromEntries(Object.entries(okHeaders).map(([k, v]) => [k, { schema: str, example: v }])) } : {}) },
  };
  if (path.endsWith('/retry')) responses[200] = { description: 'Already waiting or converting: unchanged', ...content('RevisionOne') };
  for (const s of op.errors) responses[s] = s === 304 ? { description: ERROR_TEXT[s] } : { description: ERROR_TEXT[s] ?? 'Error', ...content('Error') };
  responses[500] = { description: 'Server error', ...content('Error') };
  return {
    summary: op.summary,
    ...(op.feature ? { 'x-lefa-feature': op.feature } : {}),
    ...(op.auth === false ? { security: [] } : {}),
    parameters: [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({ name, in: 'path', required: true, schema: PARAMS[name!] })),
    ...(op.body ? { requestBody: { required: true, content: { 'application/json': { schema: op.body } } } } : {}),
    ...(op.multipart ? { requestBody: { required: true, content: { 'multipart/form-data': { schema: op.multipart } } } } : {}),
    responses,
  };
}

export const OPENAPI = {
  openapi: '3.1.0',
  info: {
    title: 'Lefa Litor API', version: `${API.version}`,
    description: 'What Litor (the desktop editor) uses to talk to Lefa. Prose: docs/litor-api.md. v1 only ever grows: new routes, fields and error codes are added, nothing is removed or changes meaning; that would be /api/litor/v2. GET /me lists the features added since v1 (x-lefa-feature on each route).',
  },
  servers: [{ url: '/api/litor/v1' }],
  security: [{ token: [] }],
  paths: Object.fromEntries(Object.entries(ops).map(([path, methods]) => [path, Object.fromEntries(Object.entries(methods).map(([m, op]) => [m, operation(path, op!)]))])),
  components: {
    securitySchemes: { token: { type: 'http', scheme: 'bearer', description: 'lefa_… from Settings › Connections or the browser sign-in' } },
    schemas,
  },
};

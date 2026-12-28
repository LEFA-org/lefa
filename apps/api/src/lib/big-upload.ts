// 큰 업로드의 서버 쪽 (조각으로 받는다). 설명과 설정은 big-upload-config.ts.
//   start    → 키 · 조각 올리기를 서버가 정하고, 상태(state.json)를 저장소에 둔다. DB 행도 서명 토큰도 없다 (상태는 저장소 객체 하나)
//   part     → 조각 하나 (길이는 서버가 정한 값과 정확히 같아야 한다)
//   finish   → 이어 붙이고, 크기 · 앞 바이트(ZIP이면 PK…)를 다시 검사하고, 쓸 수 있는 파일로 표시한다
//   StoredFile → 액션이 받는 File 자리에 끼우는 값 (읽을 때 저장소에서 가져온다 — 메모리에 미리 올리지 않는다)
// 키 배치: uploads/<사용자>/<id>/state.json · uploads/<사용자>/<id>/file. 사용자 id가 경로에 있어 남의 업로드는 찾을 수도 없다.
// 가져오기 압축(purpose=import-archive)은 파일이 곧장 imports/<작업>/archive-N.zip 자리로 간다 (복사가 없다 — 4GB를 옮기지 않는다)
import { randomBytes } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { importJobs } from '@lefa/db';
import { isNotFound, type MultipartPart } from '@lefa/pipeline/storage';
import { db } from './db';
import { ARCHIVE_QUOTA_FULL, diskShort, STORAGE_LOW, withArchiveRoom } from './import/quota';
import { BIG_UPLOAD, MAGIC_BYTES, UPLOAD_CLASSES, magicOk, partCount, partLength, uploadClassOf, type UploadClass } from './big-upload-config';
import { rateLimited, SLOW_DOWN } from './limits';
import { getStorage, put, read, readJson, removeObject, remove, stream, head, list } from './storage';

type State = {
  v: 1; id: string; userId: string; name: string; type: string; size: number; cls: UploadClass;
  /** 파일이 놓일 키 */ key: string; /** 저장소가 정한 조각 올리기 id */ mp: string;
  partBytes: number; parts: number;
  purpose?: 'import-archive'; importId?: string;
  status: 'open' | 'done'; createdAt: number; doneAt?: number;
};
export type UploadFail = { ok: false; status: 400 | 404 | 409 | 411 | 413 | 415 | 429 | 507; error: string; code: string };
const fail = (status: UploadFail['status'], code: string, error: string): UploadFail => ({ ok: false, status, code, error });

const ID = /^[0-9a-f]{32}$/;
const dirOf = (userId: string, id: string) => `uploads/${userId}/${id}`;
const stateKey = (userId: string, id: string) => `${dirOf(userId, id)}/state.json`;
const putState = (s: State) => put(stateKey(s.userId, s.id), JSON.stringify(s), { contentType: 'application/json' });
async function getState(userId: string, id: string): Promise<State | null> {
  if (!ID.test(id)) return null;
  try { const s = await readJson<State>(stateKey(userId, id)); return s.userId === userId && s.id === id ? s : null; } catch (e) { if (isNotFound(e)) return null; throw e; }
}
const cleanName = (n: string) => n.replace(/[\u0000-\u001f/\\]/g, '').slice(-200);

export type Started = { ok: true; id: string; partBytes: number; parts: number };

/** 올리기를 연다. 크기 · 종류는 여기서 한 번 정하고 이후 조각 · 완료가 그 값과 어긋나면 거절한다 */
export async function startUpload(userId: string, input: Record<string, unknown>): Promise<Started | UploadFail> {
  const name = typeof input.name === 'string' ? cleanName(input.name) : '';
  const size = typeof input.size === 'number' && Number.isSafeInteger(input.size) ? input.size : 0;
  if (!name || size <= 0) return fail(400, 'bad_request', 'Choose a file to upload.');
  const purpose = input.purpose === 'import-archive' ? 'import-archive' as const : undefined;
  if (input.purpose !== undefined && !purpose) return fail(400, 'bad_request', 'Bad request.');
  const cls = uploadClassOf(name, purpose);
  if (!cls) return fail(415, 'unsupported_type', 'This kind of file can’t be uploaded.');
  if (size > UPLOAD_CLASSES[cls].max) return fail(413, 'too_large', `That file is larger than ${Math.round(UPLOAD_CLASSES[cls].max / 1048576)} MB.`);
  const [limit, win] = BIG_UPLOAD.startsPerUser;
  if (await rateLimited(`upload-start:${userId}`, limit, win)) return fail(429, 'rate_limited', SLOW_DOWN);
  if ((await list(`uploads/${userId}/`)).filter((o) => o.key.endsWith('/state.json')).length >= BIG_UPLOAD.heldPerUser) return fail(429, 'rate_limited', SLOW_DOWN);

  const id = randomBytes(16).toString('hex');
  let key = `${dirOf(userId, id)}/file`; let importId: string | undefined;
  if (purpose === 'import-archive') {
    // routes/import-archive.ts와 같은 확인: 내 가져오기이고, 지금 파일을 더할 수 있는 상태일 때만
    importId = typeof input.importId === 'string' && /^[0-9a-f-]{36}$/.test(input.importId) ? input.importId : undefined;
    if (!importId) return fail(400, 'bad_request', 'Bad request.');
    const [j] = await db.select().from(importJobs).where(and(eq(importJobs.id, importId), eq(importJobs.userId, userId)));
    if (!j) return fail(404, 'not_found', 'This import was deleted, or it isn’t yours. Start a new import.');
    if (!['created', 'ready', 'failed'].includes(j.status)) return fail(409, 'busy', 'This import is still being read, so it can’t take another file now. Wait until it finishes, or cancel it first.');
    key = `imports/${importId}/archive-${randomBytes(4).toString('hex')}.zip`; // 같은 가져오기에 동시에 올려도 겹치지 않는 이름 (stats.archives에 적히는 이름이 곧 키)
  }
  const type = typeof input.type === 'string' ? input.type.slice(0, 100) : '';
  const parts = partCount(size);
  const open = async (): Promise<Started> => {
    const store = await getStorage();
    const mp = await store.multipart.create(key, { contentType: type || undefined });
    await putState({ v: 1, id, userId, name, type, size, cls, key, mp, partBytes: BIG_UPLOAD.partBytes, parts, purpose, importId, status: 'open', createdAt: Date.now() });
    return { ok: true, id, partBytes: BIG_UPLOAD.partBytes, parts };
  };
  if (purpose !== 'import-archive') return open();
  // 가져오기 압축: 한 사람의 개수 · 크기 한도와 디스크 여유를 본 뒤에 연다. 연 업로드는 말한 크기만큼 한도를 차지한다
  if (await diskShort(size)) return fail(507, 'storage_low', STORAGE_LOW);
  return (await withArchiveRoom(userId, size, {}, open)) ?? fail(429, 'import_quota', ARCHIVE_QUOTA_FULL);
}

/** 조각 하나. body는 요청 본문 그대로(스트림) — 길이는 Content-Length로 미리 알려야 한다 */
export async function uploadPart(userId: string, id: string, n: number, contentLength: number | null, body: ReadableStream<Uint8Array> | null): Promise<{ ok: true; etag: string } | UploadFail> {
  const s = await getState(userId, id);
  if (!s) return fail(404, 'not_found', 'This upload was not found. Start it again.');
  if (s.status !== 'open') return fail(409, 'closed', 'This upload is already finished.');
  if (!Number.isInteger(n) || n < 1 || n > s.parts) return fail(400, 'bad_part', 'Bad part number.');
  const want = partLength(s.size, n, s.partBytes);
  if (contentLength === null) return fail(411, 'length_required', 'Send the part with its length.');
  if (contentLength !== want) return fail(400, 'bad_part_size', `Part ${n} must be ${want} bytes.`);
  if (!body) return fail(400, 'bad_part', 'No data was sent.');
  const store = await getStorage();
  const p = await store.multipart.uploadPart(s.key, s.mp, n, body);
  return { ok: true, etag: p.etag };
}

export type Finished = { ok: true; id: string; name: string; type: string; size: number };

/** 이어 붙여 끝낸다. 크기가 처음 말한 값과 같은지, 앞 바이트가 확장자와 맞는지 다시 본다 — 안 맞으면 파일을 남기지 않는다 */
export async function finishUpload(userId: string, id: string, parts: unknown): Promise<Finished | UploadFail> {
  const s = await getState(userId, id);
  if (!s) return fail(404, 'not_found', 'This upload was not found. Start it again.');
  if (s.status === 'done') return { ok: true, id, name: s.name, type: s.type, size: s.size }; // 응답을 못 받아 다시 부른 경우
  const list_: MultipartPart[] = Array.isArray(parts) ? parts.map((p: { partNumber?: unknown; etag?: unknown }) => ({ partNumber: Number(p?.partNumber), etag: String(p?.etag ?? '') })) : [];
  if (list_.length !== s.parts || list_.some((p, i) => p.partNumber !== i + 1 || !/^[\x21-\x7e]{1,200}$/.test(p.etag))) return fail(400, 'bad_parts', 'Some parts are missing. Upload the file again.');
  const store = await getStorage();
  const abandon = async () => { await store.multipart.abort(s.key, s.mp).catch(() => {}); await removeObject(s.key).catch(() => {}); await remove(dirOf(userId, id)).catch(() => {}); };
  let done;
  try { done = await store.multipart.complete(s.key, s.mp, list_); } catch (e) {
    // 같은 완료가 동시에 두 번 오면 진 쪽이 여기로 온다. 이긴 쪽이 만든 파일(키는 이 업로드만 쓴다)은 지우지 않는다
    if ((await head(s.key).catch(() => null))?.size === s.size) return fail(409, 'closed', 'This upload is already finished.');
    await abandon(); return fail(400, 'incomplete', `The upload didn’t finish (${(e as Error).message.slice(0, 120)}). Try again.`);
  }
  if (done.size !== s.size) { await abandon(); return fail(400, 'size_mismatch', 'The upload was cut short. Try again.'); }
  const first = await store.get(s.key, { start: 0, end: MAGIC_BYTES - 1 }).catch(() => new Uint8Array(0));
  if (!magicOk(s.name, first)) { await abandon(); return fail(400, 'bad_content', `${s.name} doesn’t look like the kind of file its name says.`); }
  if (s.purpose === 'import-archive') {
    // 가져오기의 압축 목록에 올린다 (한 문장으로, 동시에 두 개가 와도 서로를 지우지 않게)
    const rows = await db.execute(sql`update import_jobs set stats = jsonb_set(coalesce(stats, '{}'::jsonb), '{archives}', case when coalesce(stats->'archives', '[]'::jsonb) ? ${s.key}::text then stats->'archives' else coalesce(stats->'archives', '[]'::jsonb) || to_jsonb(${s.key}::text) end), updated_at = now()
      where id = ${s.importId} and user_id = ${userId} and status in ('created', 'ready', 'failed') returning id`) as unknown as { id: string }[];
    if (!rows.length) { await abandon(); return fail(409, 'busy', 'This import is still being read, so it can’t take another file now. Wait until it finishes, or cancel it first.'); }
    await remove(dirOf(userId, id)).catch(() => {}); // 파일은 이미 제자리 — 상태만 치운다
    return { ok: true, id, name: s.name, type: s.type, size: s.size };
  }
  await putState({ ...s, status: 'done', doneAt: Date.now() });
  return { ok: true, id, name: s.name, type: s.type, size: s.size };
}

/** 올리다 말기 (사용자가 취소하거나 오류가 났을 때) */
export async function abortUpload(userId: string, id: string): Promise<void> {
  const s = await getState(userId, id);
  if (!s) return;
  const store = await getStorage();
  if (s.status === 'open') await store.multipart.abort(s.key, s.mp).catch(() => {});
  if (s.purpose !== 'import-archive' || s.status === 'open') await remove(dirOf(userId, id)).catch(() => {});
}

// ── 액션이 쓰는 쪽
/**
 * 액션이 File 자리에서 받는 값. 이름 · 종류 · 크기는 올릴 때 정한 것이고 내용은 읽을 때 저장소에서 가져온다 (arrayBuffer · stream · text).
 * 액션 코드는 일반 File과 같게 쓴다 — slice만 지원하지 않는다 (서버 쪽에서 쓰는 곳이 없다)
 */
export class StoredFile extends File {
  constructor(private readonly storedKey: string, private readonly storedSize: number, name: string, type: string) { super([], name, { type }); }
  override get size(): number { return this.storedSize; }
  override async arrayBuffer(): Promise<ArrayBuffer> {
    const b = await read(this.storedKey);
    return b.byteOffset === 0 && b.byteLength === b.buffer.byteLength ? b.buffer as ArrayBuffer : b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  }
  override async bytes(): Promise<Uint8Array<ArrayBuffer>> { return new Uint8Array(await this.arrayBuffer()); }
  override async text(): Promise<string> { return new TextDecoder().decode(await read(this.storedKey)); }
  override stream(): ReadableStream<Uint8Array<ArrayBuffer>> { return new ReadableStream({ start: async (c) => { try { const s = (await stream(this.storedKey)).getReader(); for (;;) { const r = await s.read(); if (r.done) break; c.enqueue(r.value as Uint8Array<ArrayBuffer>); } c.close(); } catch (e) { c.error(e); } } }); }
  override slice(): Blob { throw new Error('slice() is not supported on an uploaded file; read it with arrayBuffer().'); }
}

/** 끝낸 업로드를 File처럼. 내 것이 아니거나 끝나지 않았거나 시간이 지났으면 null */
export async function resolveUpload(userId: string, id: string): Promise<StoredFile | null> {
  const s = await getState(userId, id);
  if (!s || s.status !== 'done' || s.purpose || Date.now() - (s.doneAt ?? 0) > BIG_UPLOAD.refMs) return null;
  const h = await head(s.key);
  if (!h || h.size !== s.size) return null;
  return new StoredFile(s.key, s.size, s.name, s.type);
}

/** 액션이 끝나면 쓴 업로드를 지운다 (액션은 필요한 만큼 자기 키로 복사해 둔다) */
export async function releaseUploads(userId: string, ids: string[]): Promise<void> {
  for (const id of ids) if (ID.test(id)) await remove(dirOf(userId, id)).catch(() => {});
}

// ── 정리
/** 끝나지 않은 업로드와 쓰이지 않은 파일을 치운다. staleMs보다 오래된 state.json의 폴더를 지우고(열려 있던 조각 올리기는 먼저 버린다), 로컬 디스크의 오래된 임시 조각 폴더도 치운다 */
/** UPLOADS_STALE_MS (설정)가 있으면 그것을, 없으면 BIG_UPLOAD.staleMs. 시험 · 점검에서 짧게 줄여 치우는 일을 보려고 둔 것 */
export const staleMsFromEnv = (): number => { const n = Number(process.env.UPLOADS_STALE_MS); return Number.isFinite(n) && n >= 1000 ? n : BIG_UPLOAD.staleMs; };
export async function sweepUploads(staleMs: number = staleMsFromEnv(), now: number = Date.now()): Promise<{ removed: number }> {
  const store = await getStorage();
  let removed = 0;
  for (const o of await list('uploads/')) {
    if (!o.key.endsWith('/state.json') || now - o.modified < staleMs) continue;
    const dir = o.key.slice(0, -'/state.json'.length);
    const s = await readJson<State>(o.key).catch(() => null);
    if (s?.status === 'open') await store.multipart.abort(s.key, s.mp).catch(() => {});
    await remove(dir).catch(() => {}); removed++;
  }
  removed += (await store.multipart.sweep?.(staleMs)) ?? 0;
  return { removed };
}

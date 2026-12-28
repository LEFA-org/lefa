import { and, desc, eq } from 'drizzle-orm';
import { revisions } from '@lefa/db';
import { db } from '@api/lib/db';
import { cancelConversion, retryConversion, type ConversionResult } from '@api/lib/conversions';
import { createRevision, uploadBlocked } from '@api/lib/revision-upload';
import { clearRefusedSync, recordBaseConflict, recordNotFound } from '@api/lib/refused-syncs';
import { exists, stream } from '@api/lib/storage';
import { contentError } from '@api/lib/content-filter';
import { authed, authedToken, json, problem } from './auth';
import { ownProject, toRevision } from './shape';

const MAX = 64 * 1024 * 1024;

/**
 * POST /api/litor/v1/projects/:id/revisions — Litor에서 바로 새 버전 올리기
 * multipart: file (.litor/.io/.ldr/.mpd), label?, current? ("true"면 변환이 끝나는 대로 현재 버전으로. 없거나 "false"면 Sync — 남에게 보이는 것을 바꾸지 않는다),
 * base? (Litor가 마지막으로 맞춘 버전 번호), force? ("true"면 base 확인을 건너뛴다)
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const token = await authedToken(req);
  if (token instanceof Response) return token;
  const user = token.userId;
  const p = await ownProject(user, (await params).id);
  // 거절된 Sync는 응답을 정한 뒤 기다리지 않고 남긴다 (lib/refused-syncs) — not_found는 작품이 아니라 보낸 계정에
  if (!p) { recordNotFound({ userId: user, device: token.name }); return problem(404, 'Project not found.'); }
  const id = p.id;
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File) || !file.size) return problem(400, 'Send the model as a multipart field named "file".');
  if (!/\.(litor|io|ldr|mpd)$/i.test(file.name)) return problem(400, 'Use a .litor, .io, .ldr or .mpd file.');
  if (file.size > MAX) return problem(413, 'Model files can be up to 64 MB.');
  const baseField = form!.get('base');
  const base = baseField === null || baseField === '' ? null : Number(baseField);
  if (base !== null && (!Number.isInteger(base) || base < 0)) return problem(400, '"base" must be a revision number.');
  // 현재 버전으로 만들지는 "true"라고 분명히 말할 때만 — 빠지면 Sync (Publish만이 남에게 보이는 것을 바꾼다)
  const cur = form!.get('current');
  if (cur !== null && cur !== '' && cur !== 'true' && cur !== 'false') return problem(400, '"current" must be "true" or "false".');
  const makeCurrent = cur === 'true';
  const rude = contentError(String(form!.get('label') ?? '').slice(0, 120));
  if (rude) return problem(400, rude);
  const blocked = await uploadBlocked(user);
  if (blocked) return problem(429, blocked);
  const r = await createRevision(id, { bytes: Buffer.from(await file.arrayBuffer()), fileName: file.name, label: String(form!.get('label') ?? ''), source: 'litor', base, force: form!.get('force') === 'true', job: { makeCurrent, sync: !makeCurrent } });
  if (r.kind === 'conflict') {
    const n = r.latest.number;
    recordBaseConflict({ userId: user, projectId: id, device: token.name, base: base!, latest: n });
    return problem(409, `Version ${n} was uploaded after version ${base}, which this file is based on. Download it first, or upload anyway to make this version ${n + 1}.`, 'base_conflict', { conflict: { latest: toRevision(r.latest, p.currentRevisionId) } });
  }
  clearRefusedSync(id);
  return json({ revision: { id: r.id, number: r.number, status: 'uploaded' }, status_url: `/api/litor/v1/projects/${id}/revisions?id=${r.id}`, page: `/projects/${id}?tab=3d&v=${r.number}` }, 202);
}

// GET — 버전 목록 (최신부터), ?id= 이면 그 하나 (변환 상태 확인)
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await authed(req);
  if (user instanceof Response) return user;
  const p = await ownProject(user, (await params).id);
  if (!p) return problem(404, 'Project not found.');
  const rid = new URL(req.url).searchParams.get('id');
  const rows = await db.select().from(revisions).where(eq(revisions.projectId, p.id)).orderBy(desc(revisions.number));
  const list = rows.map((r) => toRevision(r, p.currentRevisionId));
  if (rid === null) return json({ revisions: list });
  const one = list.find((r) => r.id === rid);
  return one ? json(one) : problem(404, 'Version not found.');
}

// GET /:number/source — 올린 원본 그대로 ("Download & open". 변환된 3D 패키지로는 Litor 프로젝트를 되살릴 수 없다)
export async function SOURCE(req: Request, { params }: { params: Promise<{ id: string; number: string }> }) {
  const user = await authed(req);
  if (user instanceof Response) return user;
  const { id, number } = await params;
  const p = await ownProject(user, id);
  if (!p) return problem(404, 'Project not found.');
  const [rv] = /^\d{1,9}$/.test(number) ? await db.select().from(revisions).where(and(eq(revisions.projectId, p.id), eq(revisions.number, Number(number)))) : [];
  if (!rv) return problem(404, 'Version not found.');
  const size = await exists(rv.sourceFileKey);
  const body = size === null ? null : await stream(rv.sourceFileKey).catch(() => null); // 64MB까지 올라오는 원본 — 메모리에 올리지 않고 흘려 보낸다
  if (!body) return problem(404, 'The uploaded file for this version is missing.');
  return new Response(body, {
    headers: {
      'content-type': 'application/octet-stream', 'content-length': String(size), 'cache-control': 'private, no-store',
      'content-disposition': `attachment; filename="${rv.sourceFileName.replace(/["\\]/g, '_')}"`,
    },
  });
}

type NumberCtx = { params: Promise<{ id: string; number: string }> };

/** :number가 이 토큰 주인의 프로젝트 버전 번호인지 (아니면 응답) */
async function ownedNumber(req: Request, params: NumberCtx['params']) {
  const user = await authed(req);
  if (user instanceof Response) return user;
  const { id, number } = await params;
  const p = await ownProject(user, id);
  if (!p) return problem(404, 'Project not found.');
  if (!/^[1-9][0-9]{0,8}$/.test(number)) return problem(404, 'Version not found.');
  return { user, project: p, number: Number(number) };
}

const answer = (r: ConversionResult, currentRevisionId: string | null, accepted: number) =>
  r.ok
    ? json({ revision: toRevision(r.revision, currentRevisionId) }, r.changed ? accepted : 200)
    : problem(r.status, r.error, r.code, r.revision ? { revision: toRevision(r.revision, currentRevisionId) } : undefined);

/**
 * POST /projects/:id/revisions/:number/retry — 실패하거나 취소한 변환을 다시 (처음 올릴 때의 current · Sync 그대로).
 * 202 { revision } (다시 넣었다) · 200 (이미 기다리거나 도는 중) · 409 (변환이 끝났다 · 취소한 변환이 아직 멈추는 중 · 원본이 없다) · 429 (올리기와 같은 한도: 변환 대기 5개 · 한 시간 30번 · 전체 대기열)
 */
export async function RETRY(req: Request, { params }: NumberCtx) {
  const t = await ownedNumber(req, params);
  if (t instanceof Response) return t;
  return answer(await retryConversion(t.user, t.project.id, t.number), t.project.currentRevisionId, 202);
}

/**
 * POST /projects/:id/revisions/:number/cancel — 기다리거나 도는 변환을 멈춘다. 버전은 failed(failure.step "cancelled")로 남아 다시 할 수 있다.
 * 200 { revision } (멈췄다, 또는 이미 취소돼 있었다) · 409 (변환이 끝났거나 이미 실패했다)
 */
export async function CANCEL(req: Request, { params }: NumberCtx) {
  const t = await ownedNumber(req, params);
  if (t instanceof Response) return t;
  return answer(await cancelConversion(t.project.id, t.number), t.project.currentRevisionId, 200);
}

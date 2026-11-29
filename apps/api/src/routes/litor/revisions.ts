import { and, desc, eq } from 'drizzle-orm';
import { revisions } from '@lefa/db';
import { enqueue } from '@lefa/pipeline';
import { db } from '@api/lib/db';
import { createRevision, uploadBlocked } from '@api/lib/revision-upload';
import { read } from '@api/lib/storage';
import { authed, json, problem } from './auth';
import { ownProject, toRevision } from './shape';

const MAX = 64 * 1024 * 1024;

/**
 * POST /api/litor/v1/projects/:id/revisions — Litor에서 바로 새 버전 올리기
 * multipart: file (.litor/.io/.ldr/.mpd), label?, current? ("true"면 변환이 끝나는 대로 현재 버전으로. 없거나 "false"면 Sync — 남에게 보이는 것을 바꾸지 않는다),
 * base? (Litor가 마지막으로 맞춘 버전 번호), force? ("true"면 base 확인을 건너뛴다)
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await authed(req);
  if (user instanceof Response) return user;
  const p = await ownProject(user, (await params).id);
  if (!p) return problem(404, 'Project not found.');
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
  const blocked = await uploadBlocked(user);
  if (blocked) return problem(429, blocked);
  const r = await createRevision(id, { bytes: Buffer.from(await file.arrayBuffer()), fileName: file.name, label: String(form!.get('label') ?? ''), source: 'litor', base, force: form!.get('force') === 'true' });
  if (r.kind === 'conflict') {
    const n = r.latest.number;
    return json({ error: `Version ${n} was uploaded after version ${base}, which this file is based on. Download it first, or upload anyway to make this version ${n + 1}.`, conflict: { latest: toRevision(r.latest, p.currentRevisionId) } }, 409);
  }
  await enqueue(db, 'convert_revision', { revisionId: r.id, makeCurrent, sync: !makeCurrent });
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
  const bytes = await read(rv.sourceFileKey).catch(() => null);
  if (!bytes) return problem(404, 'The uploaded file for this version is missing.');
  return new Response(new Uint8Array(bytes), {
    headers: {
      'content-type': 'application/octet-stream', 'content-length': String(bytes.length), 'cache-control': 'private, no-store',
      'content-disposition': `attachment; filename="${rv.sourceFileName.replace(/["\\]/g, '_')}"`,
    },
  });
}

import { and, eq, max } from 'drizzle-orm';
import { projects, revisions } from '@lefa/db';
import { enqueue } from '@lefa/pipeline';
import { db } from '@/lib/db';
import { put } from '@/lib/storage';
import { authed, json, problem } from '../../../auth';

const MAX = 64 * 1024 * 1024;

/**
 * POST /api/litor/v1/projects/:id/revisions — Litor에서 바로 새 버전 올리기
 * multipart: file (.litor/.io/.ldr/.mpd), label?, current? ("false"면 현재 버전으로 만들지 않는다)
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await authed(req);
  if (user instanceof Response) return user;
  const { id } = await params;
  const [p] = /^[0-9a-f-]{36}$/.test(id) ? await db.select().from(projects).where(and(eq(projects.id, id), eq(projects.ownerId, user))) : [];
  if (!p) return problem(404, 'Project not found.');
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File) || !file.size) return problem(400, 'Send the model as a multipart field named "file".');
  if (!/\.(litor|io|ldr|mpd)$/i.test(file.name)) return problem(400, 'Use a .litor, .io, .ldr or .mpd file.');
  if (file.size > MAX) return problem(413, 'Model files can be up to 64 MB.');
  const [{ n }] = await db.select({ n: max(revisions.number) }).from(revisions).where(eq(revisions.projectId, id)) as [{ n: number | null }];
  const number = (n ?? 0) + 1;
  const name = file.name.replace(/[^\w.\- ]+/g, '_').slice(-120);
  const key = `sources/${id}/${number}/${name}`;
  await put(key, Buffer.from(await file.arrayBuffer()));
  const [rv] = await db.insert(revisions).values({ projectId: id, number, label: String(form!.get('label') ?? '').slice(0, 120), source: 'litor', sourceFileKey: key, sourceFileName: name }).returning({ id: revisions.id });
  await enqueue(db, 'convert_revision', { revisionId: rv!.id, makeCurrent: form!.get('current') !== 'false' });
  return json({ revision: { id: rv!.id, number, status: 'uploaded' }, status_url: `/api/litor/v1/projects/${id}/revisions?id=${rv!.id}`, page: `/projects/${id}?tab=3d&v=${number}` }, 202);
}

// GET ?id= — 변환 상태 확인
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await authed(req);
  if (user instanceof Response) return user;
  const { id } = await params;
  const rid = new URL(req.url).searchParams.get('id');
  const rows = await db.select({ r: revisions, owner: projects.ownerId }).from(revisions).innerJoin(projects, eq(projects.id, revisions.projectId)).where(eq(revisions.projectId, id));
  if (!rows.length || rows[0]!.owner !== user) return problem(404, 'Project not found.');
  const list = rows.map(({ r }) => ({ id: r.id, number: r.number, label: r.label, status: r.status, failure: r.failure, partCount: r.partCount, modelHash: r.modelHash }));
  return json(rid ? list.find((r) => r.id === rid) ?? { error: 'Not found' } : { revisions: list.sort((a, b) => b.number - a.number) });
}

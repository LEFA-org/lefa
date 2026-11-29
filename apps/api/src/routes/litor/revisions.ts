import { and, desc, eq, max } from 'drizzle-orm';
import { revisions } from '@lefa/db';
import { enqueue } from '@lefa/pipeline';
import { db } from '@api/lib/db';
import { put, read } from '@api/lib/storage';
import { authed, json, problem } from './auth';
import { ownProject, toRevision } from './shape';

const MAX = 64 * 1024 * 1024;

/**
 * POST /api/litor/v1/projects/:id/revisions — Litor에서 바로 새 버전 올리기
 * multipart: file (.litor/.io/.ldr/.mpd), label?, current? ("false"면 Sync — 현재 버전으로 만들지 않는다),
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
  const [{ n }] = await db.select({ n: max(revisions.number) }).from(revisions).where(eq(revisions.projectId, id)) as [{ n: number | null }];
  // 그 사이 다른 곳(웹 · 다른 Mac)에서 새 버전이 올라왔으면 아무것도 저장하지 않고 알린다
  if (base !== null && (n ?? 0) > base && form!.get('force') !== 'true') {
    const [latest] = await db.select().from(revisions).where(and(eq(revisions.projectId, id), eq(revisions.number, n!)));
    return json({ error: `Version ${n} was uploaded after version ${base}, which this file is based on. Download it first, or upload anyway to make this version ${n! + 1}.`, conflict: { latest: toRevision(latest!, p.currentRevisionId) } }, 409);
  }
  const number = (n ?? 0) + 1;
  const name = file.name.replace(/[^\w.\- ]+/g, '_').slice(-120);
  const key = `sources/${id}/${number}/${name}`;
  await put(key, Buffer.from(await file.arrayBuffer()));
  const sync = form!.get('current') === 'false';
  const [rv] = await db.insert(revisions).values({ projectId: id, number, label: String(form!.get('label') ?? '').slice(0, 120), source: 'litor', sourceFileKey: key, sourceFileName: name }).returning({ id: revisions.id });
  await enqueue(db, 'convert_revision', { revisionId: rv!.id, makeCurrent: !sync, sync });
  return json({ revision: { id: rv!.id, number, status: 'uploaded' }, status_url: `/api/litor/v1/projects/${id}/revisions?id=${rv!.id}`, page: `/projects/${id}?tab=3d&v=${number}` }, 202);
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

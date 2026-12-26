import { and, eq } from 'drizzle-orm';
import { DEFAULT_PERMISSIONS, projects, revisions } from '@lefa/db';
import { setCurrentRevision } from '@lefa/pipeline/revisions';
import { audit } from '@api/lib/moderation';
import { contentError } from '@api/lib/content-filter';
import { db } from '@api/lib/db';
import { statusChange, uniqueSlug } from '@api/lib/projects';
import { publishMedia } from '@api/lib/published-media';
import { authed, json, problem } from './auth';
import { listProjects, ownProject, projectOf } from './shape';

type Ctx = { params: Promise<{ id: string }> };
const body = (req: Request) => req.json().then((b: unknown) => (b && typeof b === 'object' && !Array.isArray(b) ? b as Record<string, unknown> : null)).catch(() => null);
const publishNote = (b: Record<string, unknown>) => { const n = (b.publish as Record<string, unknown> | null | undefined)?.note; return typeof n === 'string' ? n.trim().slice(0, 120) : null; };
const titleOf = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 120) : '');

// GET /api/litor/v1/projects — 내 프로젝트, 최근에 바뀐 것부터 (Litor에서 올릴 곳을 고를 때)
export async function GET(req: Request) {
  const user = await authed(req);
  if (user instanceof Response) return user;
  return json({ projects: await listProjects(user) });
}

// POST /api/litor/v1/projects { title } — 비공개 초안. Studio의 새 프로젝트와 같은 규칙 (주소 이름 · 기본 권한)
export async function POST(req: Request) {
  const user = await authed(req);
  if (user instanceof Response) return user;
  const b = await body(req);
  const title = titleOf(b?.title);
  if (!title) return problem(400, 'Give your project a title.');
  const rude = contentError(title);
  if (rude) return problem(400, rude);
  const [p] = await db.insert(projects).values({ ownerId: user, slug: await uniqueSlug(user, title), title, kind: 'showcase', status: 'draft', permissions: DEFAULT_PERMISSIONS }).returning({ id: projects.id });
  return json({ project: await projectOf(user, p!.id) }, 201);
}

// GET /api/litor/v1/projects/:id
export async function GET_ONE(req: Request, { params }: Ctx) {
  const user = await authed(req);
  if (user instanceof Response) return user;
  const project = await projectOf(user, (await params).id);
  return project ? json({ project }) : problem(404, 'Project not found.');
}

/**
 * PATCH /api/litor/v1/projects/:id { title?, publish?: { revision, visibility: public|private, note? } }
 * publish = 그 버전을 현재 버전으로 (Studio의 "Make current"와 같다: 핀을 옮기고 저장한 사람에게 알린다) + 공개 상태
 */
export async function PATCH(req: Request, { params }: Ctx) {
  const user = await authed(req);
  if (user instanceof Response) return user;
  const p = await ownProject(user, (await params).id);
  if (!p) return problem(404, 'Project not found.');
  const b = await body(req);
  if (!b) return problem(400, 'Send a JSON object.');
  const title = b.title === undefined ? null : titleOf(b.title);
  if (title === '') return problem(400, 'Give your project a title.');
  const rude = contentError(title !== p.title ? title : null, publishNote(b));
  if (rude) return problem(400, rude);

  let publish: { revision: typeof revisions.$inferSelect; visibility: 'public' | 'private'; note: string } | null = null;
  if (b.publish !== undefined) {
    const pb = b.publish as Record<string, unknown> | null;
    const n = pb?.revision;
    if (!pb || typeof pb !== 'object' || typeof n !== 'number' || !Number.isInteger(n)) return problem(400, 'publish.revision must be a revision number.');
    if (pb.visibility !== 'public' && pb.visibility !== 'private') return problem(400, 'publish.visibility must be "public" or "private".');
    if (pb.note !== undefined && typeof pb.note !== 'string') return problem(400, 'publish.note must be text.');
    const [rv] = await db.select().from(revisions).where(and(eq(revisions.projectId, p.id), eq(revisions.number, n)));
    if (!rv) return problem(404, `Version ${n} not found.`);
    if (rv.status !== 'ready') return problem(409, rv.status === 'failed' ? `Version ${n} failed to convert, so it can't be published.` : `Version ${n} is still converting. Publish it once it's ready.`, 'not_ready');
    publish = { revision: rv, visibility: pb.visibility, note: String(pb.note ?? '').trim().slice(0, 120) };
  }

  if (title !== null && title !== p.title) await db.update(projects).set({ title, updatedAt: new Date() }).where(eq(projects.id, p.id));
  if (publish) {
    const { revision: rv, visibility, note } = publish;
    if (note && !rv.label) await db.update(revisions).set({ label: note }).where(eq(revisions.id, rv.id));
    await setCurrentRevision(db, p.id, rv.id);
    const to = visibility === 'public' ? 'published' : p.publishedAt ? 'private' : 'draft';
    // Litor의 Publish는 권리 확인을 겸한다 (Litor의 Publish 대화상자가 그렇게 말한다 — 13-06)
    await db.update(projects).set({ ...statusChange(p, to), ...(p.rights ? {} : { rights: { by: user, at: new Date().toISOString(), via: 'litor' as const } }) }).where(eq(projects.id, p.id));
    await audit(user, 'revision.publish', 'project', p.id, { version: rv.number, via: 'litor', status: to });
    if (visibility === 'public') await publishMedia(p.id); // Litor에서 올린 사진 · 설명서도 이때 같이 공개
  }
  return json({ project: await projectOf(user, p.id) });
}

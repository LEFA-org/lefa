import { desc, eq } from 'drizzle-orm';
import { projects } from '@lefa/db';
import { db } from '@api/lib/db';
import { authed, json } from './auth';

// GET /api/litor/v1/projects — 내 프로젝트 (Litor에서 올릴 곳을 고를 때)
export async function GET(req: Request) {
  const user = await authed(req);
  if (user instanceof Response) return user;
  const list = await db.select({ id: projects.id, title: projects.title, status: projects.status, currentRevisionId: projects.currentRevisionId, updatedAt: projects.updatedAt })
    .from(projects).where(eq(projects.ownerId, user)).orderBy(desc(projects.updatedAt));
  return json({ projects: list.map((p) => ({ ...p, url: `/projects/${p.id}` })) });
}

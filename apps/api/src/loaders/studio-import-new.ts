import { and, eq } from 'drizzle-orm';
import { projects } from '@lefa/db';
import { requireViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import type { LoadArgs } from '@api/wire';

/** 프로젝트 편집기의 "Import to this project" — 그 프로젝트 이름 */
export async function targetProject(userId: string, id: string | undefined) {
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) return null;
  const [p] = await db.select({ id: projects.id, title: projects.title }).from(projects).where(and(eq(projects.id, id), eq(projects.ownerId, userId)));
  return p ?? null;
}

// IMP-02 출처 고르기
export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio/import/new');
  return { target: await targetProject(v.id, sp.project) };
}

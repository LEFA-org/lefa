import { and, eq } from 'drizzle-orm';
import { projects } from '@lefa/db';
import { db } from '@api/lib/db';
import { studioWork } from '@api/lib/visibility';

export const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

/** 토큰 주인의 프로젝트. 남의 것이거나 없으면 null (부르는 쪽이 404 — 있는지조차 알리지 않는다). Media Lab 업로드를 담는 숨은 작품도 없는 것과 같다 */
export async function ownedProject(userId: string, id: string) {
  if (!isUuid(id)) return null;
  const [p] = await db.select().from(projects).where(and(eq(projects.id, id), eq(projects.ownerId, userId), studioWork('projects')));
  return p ?? null;
}

/** JSON 본문. 객체가 아니면 null */
export async function jsonBody(req: Request): Promise<Record<string, unknown> | null> {
  const b = await req.json().catch(() => null);
  return b && typeof b === 'object' && !Array.isArray(b) ? b as Record<string, unknown> : null;
}

// Media Lab v2 · 장면 그래프 저장 (자동 저장). 규칙은 lib/media-project-save — 주인만, revision이 맞을 때만.
// MEDIA_LAB_V2가 꺼져 있으면 server.ts가 이 모듈을 열지 않는다 (액션도 404)
import { sql } from 'drizzle-orm';
import { getViewer } from '@api/lib/auth';
import { db } from '@api/lib/db';
import { duplicateProject } from '@api/lib/media-projects';
import { saveProjectSnapshot } from '@api/lib/media-project-save';
import { validateSnapshot } from '@api/lib/media-scene';
import { revalidatePath } from '@api/request';

/** 자동 저장. 화면을 다시 읽지 않는다 (편집 중인 상태를 덮지 않게) */
export async function saveMediaProjectSnapshot(id: string, snapshot: unknown, baseRevision: number) {
  const v = await getViewer(); if (!v) return { ok: false as const, code: 'not_found' as const };
  return saveProjectSnapshot(v.id, id, snapshot, baseRevision);
}

/** 이 스냅샷으로 복제본을 만든다 (원래 프로젝트는 그대로). 복제본의 파일 id로 바꿔 저장한다 */
export async function saveMediaProjectAsCopy(id: string, snapshot: unknown): Promise<{ ok: true; id: string } | { ok: false; code: 'not_found' | 'invalid' }> {
  const v = await getViewer(); if (!v) return { ok: false, code: 'not_found' };
  if (!validateSnapshot(snapshot).ok) return { ok: false, code: 'invalid' };
  const d = await duplicateProject(v.id, id);
  if (!('ok' in d)) return { ok: false, code: 'not_found' };
  const rows = (pid: string) => db.execute(sql`select id from media_project_assets where project_id = ${pid} order by position, kind, created_at, id`) as unknown as Promise<{ id: string }[]>;
  const [from, to] = await Promise.all([rows(id), rows(d.id)]);
  let json = JSON.stringify(snapshot);
  from.forEach((r, i) => { if (to[i]) json = json.split(`"${r.id}"`).join(`"${to[i]!.id}"`); });
  await db.execute(sql`update media_projects set snapshot = ${json}::jsonb where id = ${d.id} and owner_id = ${v.id}`);
  revalidatePath('/studio/media');
  return { ok: true, id: d.id };
}

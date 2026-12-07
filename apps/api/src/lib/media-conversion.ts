// Media Lab v2 · 올린 모델의 변환 취소 (S-1 · MLST "Model is still converting → Cancel conversion"): 창작자가 파일 확인 화면에서 누른다.
// 이 프로젝트에 올린 모델(숨은 작품 origin 'media_lab'의 버전)만 — 작품에서 고른 모델은 Studio 작품의 버전이라 여기서 멈추지 않는다.
// 멈추는 방법은 Litor API의 취소와 같다 (lib/conversions cancelConversion): 버전은 failed(step cancelled)로 남고, 기다리는 큐 줄은 failed,
// 도는 워커는 다음 진행 확인(1.5초마다)에서 변환기를 멈추고 만든 것을 버린다 — 반쯤 쓴 패키지는 남지 않는다 (pipeline convertRevision).
// 이미 취소된 것은 그대로 성공 (두 번 눌러도 된다). 다 됐거나 실패한 것은 멈출 것이 없다
import { sql } from 'drizzle-orm';
import { isUuid } from './analytics-events';
import { cancelConversion, isCancelled } from './conversions';
import { db } from './db';
import type { ProjectError } from './media-projects';
import { MEDIA_LAB_ORIGIN } from './visibility';

export const NOTHING_TO_CANCEL = 'This file isn’t being read any more, so there is nothing to cancel.';

export async function cancelProjectConversion(userId: string, projectId: unknown): Promise<{ ok: true; changed: boolean } | ProjectError> {
  const gone: ProjectError = { error: 'That project wasn’t found.', code: 'NOT_FOUND' };
  if (!isUuid(projectId)) return gone;
  const [m] = await db.execute(sql`select w.id as work_id, rv.number, rv.status::text as status, rv.failure
    from media_projects mp join media_project_assets a on a.project_id = mp.id and a.kind = 'model' and a.meta->>'from' = 'upload'
    join revisions rv on rv.id = a.revision_id join projects w on w.id = rv.project_id and w.owner_id = ${userId} and w.origin = ${MEDIA_LAB_ORIGIN}
    where mp.id = ${projectId} and mp.owner_id = ${userId} order by a.position limit 1`) as unknown as { work_id: string; number: number; status: string; failure: { step: string; message: string } | null }[];
  if (!m) {
    const [mine] = await db.execute(sql`select 1 from media_projects where id = ${projectId} and owner_id = ${userId}`) as unknown as unknown[];
    return mine ? { error: NOTHING_TO_CANCEL, code: 'BAD_INPUT' } : gone;
  }
  if (isCancelled({ status: m.status as 'failed', failure: m.failure })) return { ok: true, changed: false };
  const r = await cancelConversion(m.work_id, m.number);
  if (!r.ok) return { error: NOTHING_TO_CANCEL, code: 'BAD_INPUT' };
  return { ok: true, changed: r.changed };
}

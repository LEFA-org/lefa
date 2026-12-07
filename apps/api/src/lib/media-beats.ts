// 음원 비트 저장 (ML-109): 편집기가 브라우저에서 찾은 비트를 그 음원 파일(media_project_assets.meta.beats)에 붙인다 — 서버는 소리를 풀지 않고 모양 · 범위만 본다.
// 주인만, 이 프로젝트의 준비된 음원만. 장면 그래프(revision)는 바꾸지 않는다 — 열린 편집기의 자동 저장과 부딪히지 않는다. null이면 지운다.
// 프로젝트를 지우면(계정 삭제 포함) 행과 함께 사라지고, 복제하면 meta째 따라간다. 데이터 내려받기는 파일 목록에 비트를 함께 싣는다 (lib/data-export)
import { sql } from 'drizzle-orm';
import { isUuid } from './analytics-events';
import { db } from './db';
import { LIMITS, rateLimited, SLOW_DOWN } from './limits';
import { parseAudioBeats, type AudioBeats } from './media-scene/beats';
import type { ProjectResult } from './media-projects';

const GONE = { error: 'That file wasn’t found.', code: 'NOT_FOUND' as const };

export async function setAudioBeats(userId: string, id: unknown, assetId: unknown, beats: unknown): Promise<ProjectResult<{ beats: AudioBeats | null }>> {
  if (!isUuid(id) || !isUuid(assetId)) return GONE;
  const parsed = beats === null ? null : parseAudioBeats(beats);
  if (beats !== null && !parsed) return { error: 'Those beats couldn’t be saved. Try finding them again.', code: 'BAD_INPUT' };
  if (await rateLimited(`media-beats:${userId}`, ...LIMITS.mediaSavesPerUser)) return { error: SLOW_DOWN, code: 'RATE_LIMITED' };
  const json = parsed ? JSON.stringify(parsed) : null;
  const rows = await db.execute(sql`
    update media_project_assets a set meta = case when ${json}::jsonb is null then a.meta - 'beats' else a.meta || jsonb_build_object('beats', ${json}::jsonb) end
    from media_projects p
    where a.id = ${assetId} and a.project_id = ${id} and p.id = a.project_id and p.owner_id = ${userId} and a.kind = 'audio' and a.status = 'ready'
    returning a.id`) as unknown as unknown[];
  if (!rows.length) return GONE;
  return { ok: true, beats: parsed };
}

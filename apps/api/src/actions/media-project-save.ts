// Media Lab v2 편집기 저장 (MLE01 · MLM03): 장면 그래프 저장 · 충돌 때 "복제로 저장". 규칙은 lib/media-project-save — 주인만, revision을 맞춰야 한다.
// MEDIA_LAB_V2가 꺼져 있으면 server.ts가 이 모듈을 열지 않는다 (액션도 404)
import { getViewer } from '@api/lib/auth';
import { isUuid } from '@api/lib/analytics-events';
import { LIMITS, rateLimited } from '@api/lib/limits';
import { assetsBelong, loadProjectSnapshot, saveProjectSnapshot, tooLarge, type SaveResult } from '@api/lib/media-project-save';
import { duplicateProject } from '@api/lib/media-projects';
import { validateSnapshot } from '@api/lib/media-scene';

export type { SaveResult } from '@api/lib/media-project-save';

/**
 * 자동 저장. baseRevision = 마지막으로 받은 revision. 다르면 conflict와 지금 것 (덮어쓰지 않는다).
 * 너무 잦으면(LIMITS.mediaSavesPerUser) rate_limited — 편집기는 편집을 이 탭에 둔 채 조금 뒤에 다시 보낸다
 */
export async function saveMediaProjectSnapshot(id: string, snapshot: unknown, baseRevision: number): Promise<SaveResult> {
  const v = await getViewer(); if (!v) return { ok: false, code: 'not_found' };
  if (await rateLimited(`media-save:${v.id}`, ...LIMITS.mediaSavesPerUser)) return { ok: false, code: 'rate_limited' };
  return saveProjectSnapshot(v.id, id, snapshot, baseRevision);
}

/** 충돌 → "Keep mine as a copy": 내 편집을 새 프로젝트(복제)에 담는다. 원래 프로젝트는 그대로. 복제와 같은 한도 (프로젝트 수 limit · 한 시간 횟수 rate_limited — error는 화면에 보일 말) */
export async function saveMediaProjectAsCopy(id: string, snapshot: unknown, suffix?: string): Promise<{ ok: true; id: string } | { ok: false; code: 'not_found' | 'invalid' | 'limit' | 'rate_limited'; error?: string }> {
  const v = await getViewer(); if (!v) return { ok: false, code: 'not_found' };
  if (tooLarge(JSON.stringify(snapshot ?? null))) return { ok: false, code: 'invalid' }; // 자동 저장과 같은 크기 한도
  const s = validateSnapshot(snapshot);
  if (!s.ok) return { ok: false, code: 'invalid' };
  if (!isUuid(id) || !(await loadProjectSnapshot(v.id, id))) return { ok: false, code: 'not_found' };
  if (!(await assetsBelong(id, s.snapshot.assets))) return { ok: false, code: 'invalid' };
  const r = await duplicateProject(v.id, id, s.snapshot, suffix);
  if ('ok' in r) return { ok: true, id: r.id };
  return r.code === 'LIMIT' ? { ok: false, code: 'limit', error: r.error } : r.code === 'RATE_LIMITED' ? { ok: false, code: 'rate_limited', error: r.error } : { ok: false, code: 'not_found' };
}

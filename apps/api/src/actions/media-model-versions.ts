// Media Lab v2 · 모델 버전 바꾸기 (ML-119). 규칙은 lib/media-model-versions — 주인만, 연결한 작품의 준비된 버전만, revision을 맞춰야 한다.
// MEDIA_LAB_V2가 꺼져 있으면 server.ts가 이 모듈을 열지 않는다 (액션도 404)
import { getViewer } from '@api/lib/auth';
import { switchModelVersion } from '@api/lib/media-model-versions';
import type { ProjectError } from '@api/lib/media-projects';
import { revalidatePath } from '@api/request';

const SIGNED_OUT: ProjectError = { error: 'Log in first.', code: 'NOT_FOUND' };

/**
 * 프로젝트의 모델을 연결한 작품의 다른 버전으로 (확인 화면에서 고른 뒤). revision = 화면이 본 프로젝트 revision.
 * restore = Undo: 바꾸기 전 장면 (이 액션이 previous로 돌려준 것) — 그 장면 그대로 예전 버전으로 돌아간다
 */
export async function switchMediaProjectModel(id: string, revisionId: string, revision: number, restore?: unknown) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await switchModelVersion(v.id, id, revisionId, revision, restore);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

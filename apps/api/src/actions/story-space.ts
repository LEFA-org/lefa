// 선택형 3D 스토리의 액션: 장면 캡처 올리기 · 버전 확인. 문서 저장 · 게시는 actions/stories. STORY_3D_ENABLED가 꺼져 있으면 app.ts가 이 모듈을 열지 않는다
import { getViewer } from '@api/lib/auth';
import * as x from '@api/lib/story-space-server';

const LOGIN = { error: 'Log in first.', code: 'NOT_FOUND' as const };

/** form의 file = 캡처 이미지 (PNG · JPEG · WebP). 문서 version은 올리지 않는다 */
export async function uploadSceneCapture(workId: string, form: FormData) {
  const v = await getViewer(); if (!v) return LOGIN;
  return x.uploadSceneCapture(v.id, workId, form.get('file'));
}

export async function checkStorySpace(workId: string) {
  const v = await getViewer(); if (!v) return LOGIN;
  return x.checkStorySpace(v.id, workId);
}

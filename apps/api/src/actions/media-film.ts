// 영상 프리셋으로 새 작업 (시안 7-10). 규칙은 lib/media-film — 내 작품만. MEDIA_LAB_V2가 꺼져 있으면 app.ts가 이 모듈을 열지 않는다
import { getViewer } from '@api/lib/auth';
import { createFilm, type CreateFilmInput } from '@api/lib/media-film';
import { revalidatePath } from '@api/request';

export async function createMediaFilm(input: CreateFilmInput) {
  const v = await getViewer(); if (!v) return { error: 'Log in first.', code: 'NOT_FOUND' as const };
  const r = await createFilm(v.id, input);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

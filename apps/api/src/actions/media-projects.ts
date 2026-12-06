// Media Lab v2 프로젝트 (slice 1): 만들기 · 파일 더하기 · 이름 바꾸기 · 복제 · 지우기 · 작품 연결. 규칙은 lib/media-projects — 주인만, 수정은 revision을 맞춰야 한다.
// MEDIA_LAB_V2가 꺼져 있으면 server.ts가 이 모듈을 열지 않는다 (액션도 404)
import { getViewer } from '@api/lib/auth';
import * as p from '@api/lib/media-projects';
import type { CreateInput } from '@api/lib/media-project-config';
import { revalidatePath } from '@api/request';

export type { ProjectError, ProjectErrorCode } from '@api/lib/media-projects';
export type { CreateInput } from '@api/lib/media-project-config';
const SIGNED_OUT: p.ProjectError = { error: 'Log in first.', code: 'NOT_FOUND' };

/** 새 프로젝트. 사진 · 동영상으로 시작하면 files('files')에, 모델 파일로 시작하면 files('model')에 파일을 담아 보낸다 */
export async function createMediaProject(input: CreateInput, files?: FormData | null) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await p.createProject(v.id, input, files);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

/** 있는 프로젝트에 파일 더하기 (개요의 Add files · Audio 패널): files('files') + 같은 순서의 'durations'(음원이면 브라우저가 풀어 본 길이 초, 모르면 빈 값) */
export async function addMediaProjectFiles(id: string, files: FormData) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await p.addProjectFiles(v.id, id, files);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

/** 사진만 있는 프로젝트에 3D 모델 더하기 (files('model')). revision = 지금 화면이 본 프로젝트 revision */
export async function addMediaProjectModel(id: string, revision: number, files: FormData | null) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await p.addModel(v.id, id, files, revision);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

export async function renameMediaProject(id: string, title: string, revision: number) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await p.renameProject(v.id, id, title, revision);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

/** 작품 연결(workId) · 풀기(null) */
export async function linkMediaProjectWork(id: string, workId: string | null, revision: number) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await p.linkWork(v.id, id, workId, revision);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

/** 편집기를 열 때 그 편집기(quick | advanced)를 기억한다 — 다음에 프로젝트를 열면 그것으로. revision을 올리지 않는다 */
export async function setMediaProjectMode(id: string, mode: 'quick' | 'advanced') {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  return p.setProjectMode(v.id, id, mode);
}

/** suffix: 이름 뒤에 붙일 화면 언어의 " (copy)" */
export async function duplicateMediaProject(id: string, suffix?: string) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await p.duplicateProject(v.id, id, undefined, suffix);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

export async function deleteMediaProject(id: string) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await p.deleteProject(v.id, id);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

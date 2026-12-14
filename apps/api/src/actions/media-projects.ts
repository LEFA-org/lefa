// Media Lab v2 프로젝트 (slice 1): 만들기 · 파일 더하기 · 이름 바꾸기 · 복제 · 지우기 · 작품 연결. 규칙은 lib/media-projects — 주인만, 수정은 revision을 맞춰야 한다.
// MEDIA_LAB_V2가 꺼져 있으면 server.ts가 이 모듈을 열지 않는다 (액션도 404)
import { getViewer } from '@api/lib/auth';
import * as p from '@api/lib/media-projects';
import { cancelProjectConversion } from '@api/lib/media-conversion';
import type { CreateInput } from '@api/lib/media-project-config';
import { buildLogPhotos } from '@api/lib/media-buildlog';
import { isUuid } from '@api/lib/analytics-events';
import { revalidatePath } from '@api/request';

export type { ProjectError, ProjectErrorCode } from '@api/lib/media-projects';
export type { CreateInput } from '@api/lib/media-project-config';
const SIGNED_OUT: p.ProjectError = { error: 'Log in first.', code: 'NOT_FOUND' };
const NOT_FOUND_WORK: p.ProjectError = { error: 'That work wasn’t found.', code: 'NOT_FOUND' };

/** 새 프로젝트. 사진 · 동영상으로 시작하면 files('files')에, 모델 파일로 시작하면 files('model')에 파일을 담아 보낸다 */
export async function createMediaProject(input: CreateInput, files?: FormData | null) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await p.createProject(v.id, input, files);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

/** 새 프로젝트 "Build Log photos (n)" (실물 창작자 P1): 내 작품의 진행 글 사진을 날짜순으로. 내 작품이 아니면 NOT_FOUND */
export async function listBuildLogPhotos(workId: string) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  if (!isUuid(workId)) return NOT_FOUND_WORK;
  const r = await buildLogPhotos(v.id, workId);
  return r ? ({ ok: true, ...r } as const) : NOT_FOUND_WORK;
}
/** 편집기 "Choose photos": 이어진 작품의 Build Log 사진과 이미 이 프로젝트에 든 것 (media id → 파일 행 id) */
export async function listProjectBuildLog(id: string) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  return p.projectBuildLog(v.id, id);
}
/** 편집기 "Choose photos": 고른 Build Log 사진을 프로젝트에 더한다 (같은 사진을 가리킨다 — 복사 없음) */
export async function addMediaProjectBuildLog(id: string, mediaIds: string[]) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await p.addBuildLogPhotos(v.id, id, mediaIds);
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

/** 있는 프로젝트에 사진 · 영상 · 음원(로고면 role='logo') 더하기 — 폼은 lib/media-projects addProjectAssets ('files' + 같은 순서의 'posters' · 'durations') */
export async function addMediaProjectAssets(id: string, form: FormData) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await p.addProjectAssets(v.id, id, form);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

/** 프로젝트에서 파일 하나 빼기 (영상에서 쓰고 있으면 IN_USE) */
export async function removeMediaProjectAsset(id: string, assetId: string) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await p.removeProjectAsset(v.id, id, assetId);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

/** 로고 정하기 (assetId) · 풀기 (null) */
export async function setMediaProjectLogo(id: string, assetId: string | null) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await p.setProjectLogo(v.id, id, assetId);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

export async function deleteMediaProject(id: string) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await p.deleteProject(v.id, id);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

/** 올린 모델 파일의 변환 멈추기 (S-1 · 파일 확인 화면의 Cancel). 규칙은 lib/media-conversion — 주인만, 이 프로젝트에 올린 모델만 */
export async function cancelMediaProjectConversion(id: string) {
  const v = await getViewer(); if (!v) return SIGNED_OUT;
  const r = await cancelProjectConversion(v.id, id);
  if ('ok' in r) revalidatePath('/studio/media');
  return r;
}

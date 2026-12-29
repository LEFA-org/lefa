// 작업실: 자동 저장 · 사본 · 게시 · 게시 해제. 규칙은 lib/work-draft · lib/work-publish. CREATOR_SPACE_ENABLED가 꺼져 있으면 app.ts가 이 모듈을 열지 않는다
import { getViewer } from '@api/lib/auth';
import * as d from '@api/lib/work-draft';
import type { Changes } from '@api/lib/work-draft-rules';
import * as p from '@api/lib/work-publish';
import { revalidatePath } from '@api/request';

const LOGIN = { error: 'Log in first.', code: 'NOT_FOUND' as const };
const changed = (id: string) => { revalidatePath(`/studio/projects/${id}`); revalidatePath(`/projects/${id}`); revalidatePath('/studio/projects'); revalidatePath('/explore'); };

export async function saveWorkDraft(projectId: string, changes: Changes, area?: string) {
  const v = await getViewer(); if (!v) return LOGIN;
  const r = await d.saveWork(v.id, projectId, changes, area);
  if ('ok' in r && r.applied.length) changed(projectId);
  return r;
}

export async function copyWork(projectId: string, changes?: Changes) {
  const v = await getViewer(); if (!v) return LOGIN;
  const r = await d.copyWork(v.id, projectId, changes);
  if ('ok' in r) revalidatePath('/studio/projects');
  return r;
}

export async function publishWork(projectId: string, input: p.PublishInput) {
  const v = await getViewer(); if (!v) return LOGIN;
  const r = await p.publishWork(v.id, projectId, input);
  if ('ok' in r) changed(projectId);
  return r;
}

export async function unpublishWork(projectId: string) {
  const v = await getViewer(); if (!v) return LOGIN;
  const r = await p.unpublishWork(v.id, projectId);
  if ('ok' in r) changed(projectId);
  return r;
}

// 제작 일지 (J01). 규칙은 lib/journal. CREATOR_SPACE_ENABLED가 꺼져 있으면 app.ts가 이 모듈을 열지 않는다
import { getViewer } from '@api/lib/auth';
import * as j from '@api/lib/journal';
import { revalidatePath } from '@api/request';

const LOGIN = { error: 'Log in first.', code: 'NOT_FOUND' as const };

export async function createJournalEntry(projectId: string) {
  const v = await getViewer(); if (!v) return LOGIN;
  return j.createEntry(v.id, projectId);
}
export async function saveJournalEntry(id: string, version: number, data: unknown) {
  const v = await getViewer(); if (!v) return LOGIN;
  return j.saveEntry(v.id, id, version, data);
}
export async function selectJournalEntry(id: string, selected: boolean) {
  const v = await getViewer(); if (!v) return LOGIN;
  return j.selectEntry(v.id, id, selected);
}
export async function pullJournalExcerpt(id: string) {
  const v = await getViewer(); if (!v) return LOGIN;
  return j.pullExcerpt(v.id, id);
}
export async function confirmJournalExcerpt(id: string) {
  const v = await getViewer(); if (!v) return LOGIN;
  return j.confirmExcerpt(v.id, id);
}
export async function orderJournal(projectId: string, ids: string[]) {
  const v = await getViewer(); if (!v) return LOGIN;
  return j.orderEntries(v.id, projectId, ids);
}
export async function deleteJournalEntry(id: string) {
  const v = await getViewer(); if (!v) return LOGIN;
  return j.deleteEntry(v.id, id);
}
export async function journalImpact(id: string) {
  const v = await getViewer(); if (!v) return LOGIN;
  return j.journalImpact(v.id, id);
}
export async function uploadJournalMedia(projectId: string, form: FormData) {
  const v = await getViewer(); if (!v) return LOGIN;
  return j.uploadMedia(v.id, projectId, form.get('file'));
}
export async function addJournalToStory(projectId: string, ids: string[]) {
  const v = await getViewer(); if (!v) return LOGIN;
  const r = await j.addToStory(v.id, projectId, ids);
  if ('ok' in r) revalidatePath(`/studio/projects/${projectId}`);
  return r;
}

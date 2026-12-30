// 공개 승인 (주인): 제출 · 취소 · 항목 끄기 · 철회 · 공개 보류 해제. 규칙은 lib/publication-write — 남의 것은 없는 것과 같다
import { getViewer } from '@api/lib/auth';
import * as x from '@api/lib/publication-write';
import { revalidatePath } from '@api/request';

const LOGIN = { error: 'Log in first.', code: 'NOT_FOUND' as const };
async function run<T extends object>(f: (userId: string) => Promise<x.PublicationResult<T>>) {
  const v = await getViewer();
  if (!v) return LOGIN;
  const r = await f(v.id);
  if ('ok' in r) revalidatePath('/studio');
  return r;
}

export async function submit(projectId: string, selection: unknown, consent: unknown) { return run((me) => x.submitWork(me, projectId, selection, consent)); }
export async function submitCreator(selection: unknown, consent: unknown) { return run((me) => x.submitCreator(me, selection, consent)); }
export async function cancel(publicationId: string) { return run((me) => x.cancelPublication(me, publicationId)); }
export async function narrow(publicationId: string, items: unknown) { return run((me) => x.narrowPublication(me, publicationId, items)); }
export async function withdraw(publicationId: string) { return run((me) => x.withdrawPublication(me, publicationId)); }
export async function releaseHold(projectId: string) { return run((me) => x.releaseHold(me, projectId)); }
export async function releaseProfileHold() { return run((me) => x.releaseProfileHold(me)); }

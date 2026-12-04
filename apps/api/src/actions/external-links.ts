// 작품의 판매 · 받기 링크 (S1 · EXT-01 ~ 03 · 06): Studio 프로젝트 편집의 Links에서 더하기 · 고치기 · 빼기 · 순서. 주인만 (lib/external-links)
import { getViewer } from '@api/lib/auth';
import { addLink, removeLink, reorderLinks, saveLinks, updateLink, type LinkRowInput } from '@api/lib/external-links';
import type { ExternalLinkInput } from '@api/lib/link-policy';
import { revalidatePath } from '@api/request';

export type LinkState = { ok?: true; error?: string; message?: string; id?: string } | undefined;

async function run(message: string, f: (userId: string) => Promise<{ ok: true; id: string } | { error: string }>): Promise<LinkState> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  const r = await f(v.id);
  if ('error' in r) return { error: r.error };
  revalidatePath('/studio/projects');
  return { ok: true, message, id: r.id };
}

export async function addExternalLink(projectId: string, input: ExternalLinkInput): Promise<LinkState> {
  return run('Link added', (u) => addLink(u, projectId, input));
}

export async function updateExternalLink(linkId: string, input: ExternalLinkInput): Promise<LinkState> {
  return run('Link saved', (u) => updateLink(u, linkId, input));
}

export async function removeExternalLink(linkId: string): Promise<LinkState> {
  return run('Link removed', (u) => removeLink(u, linkId));
}

/** 편집기 Links 탭의 줄 전부 (WE04): 틀린 줄이 있으면 아무것도 바꾸지 않고 row(0부터)로 알려 준다 */
export async function saveExternalLinks(projectId: string, rows: LinkRowInput[]): Promise<LinkState & { row?: number; ids?: string[] }> {
  const v = await getViewer();
  if (!v) return { error: 'Log in first.' };
  const r = await saveLinks(v.id, projectId, rows);
  if ('error' in r) return r;
  revalidatePath('/studio/projects'); revalidatePath(`/projects/${projectId}`);
  return { ok: true, message: 'Links saved', ids: r.ids };
}

export async function reorderExternalLinks(projectId: string, ids: string[]): Promise<LinkState> {
  return run('Order saved', (u) => reorderLinks(u, projectId, ids));
}

// 전시 만들기 · 고치기 · 지우기 (X02). CREATOR_SPACE_ENABLED일 때만 있는 액션 (app.ts) — 주인만, 남의 것은 404
import { getViewer } from '@api/lib/auth';
import { STALE } from '@api/lib/creator-works';
import * as e from '@api/lib/exhibitions';
import { notFound, revalidatePath } from '@api/request';

export type ExhibitionState = { ok?: true; id?: string; version?: string; error?: string } | undefined;

export async function saveExhibition(form: FormData): Promise<ExhibitionState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const r = await e.saveExhibition(v.id, form);
  if (r === 'missing') notFound();
  if (typeof r === 'object' && 'ok' in r) revalidatePath('/', 'layout');
  return r as ExhibitionState;
}

export async function deleteExhibition(id: string, version: string): Promise<ExhibitionState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const r = await e.deleteExhibition(v.id, String(id), String(version));
  if (!r) notFound();
  if (r === 'stale') return { error: STALE };
  return { ok: true };
}

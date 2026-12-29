// 시리즈 만들기 · 고치기 · 지우기 (A04). CREATOR_SPACE_ENABLED일 때만 있는 액션 (app.ts) — 주인만, 남의 것은 404
import { getViewer } from '@api/lib/auth';
import { STALE } from '@api/lib/creator-works';
import * as s from '@api/lib/series';
import { notFound, revalidatePath } from '@api/request';

export type SeriesState = { ok?: true; id?: string; version?: string; error?: string } | undefined;

export async function saveSeries(form: FormData): Promise<SeriesState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const r = await s.saveSeries(v.id, form);
  if (r === 'missing') notFound();
  if (typeof r === 'object' && 'ok' in r) revalidatePath('/', 'layout');
  return r as SeriesState;
}

export async function deleteSeries(id: string, version: string): Promise<SeriesState> {
  const v = await getViewer(); if (!v) return { error: 'Log in first.' };
  const r = await s.deleteSeries(v.id, String(id), String(version));
  if (!r) notFound();
  if (r === 'stale') return { error: STALE };
  return { ok: true };
}

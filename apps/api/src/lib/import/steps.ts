// 가져오기 작업이 지금 있어야 할 화면 (웹도 쓴다 — 순수 함수만)
export type JobLike = { id: string; source: string; status: string; step: string };
export const IMPORT_STEPS = ['Source', 'Select', 'Organize', 'Review', 'Done'] as const;

/** 상태 → 화면 경로. ready면 사용자가 마지막에 머문 단계 */
export function importPath(j: JobLike): string {
  const base = `/studio/import/${j.id}`;
  if (j.status === 'created') return `/studio/import/new/${j.source === 'instagram' ? 'instagram' : 'files'}?job=${j.id}`;
  if (j.status === 'fetching') return base;
  if (j.status === 'ready') return `${base}/${['select', 'organize', 'review'].includes(j.step) ? j.step : 'select'}`;
  if (j.status === 'processing') return `${base}/processing`;
  return `${base}/complete`;
}

export const STATUS_LABEL: Record<string, [string, 'neutral' | 'info' | 'success' | 'warning' | 'danger']> = {
  created: ['Waiting for files', 'neutral'], fetching: ['Collecting', 'info'], ready: ['In progress', 'info'], processing: ['Creating drafts', 'info'],
  complete: ['Completed', 'success'], partial: ['Partly done', 'warning'], failed: ['Failed', 'danger'], cancelled: ['Cancelled', 'neutral'],
};
export const stepLabel = (j: JobLike) => (j.status === 'ready' ? ({ select: 'Selecting', organize: 'Organizing', review: 'Reviewing' } as Record<string, string>)[j.step] ?? 'Selecting' : STATUS_LABEL[j.status]?.[0] ?? j.status);
export const isActive = (s: string) => ['created', 'fetching', 'ready', 'processing'].includes(s);
export const SOURCE_LABEL: Record<string, string> = { instagram: 'Instagram', files: 'Local files', flickr: 'Flickr', rebrickable: 'Rebrickable', url: 'External link' };

import { requireViewer } from '@api/lib/auth';
import { notFound, redirect } from '@api/request';
import { importJobDetail, myProjectChoices } from '@api/lib/queries/imports';
import { INTEREST_CATEGORIES } from '@api/lib/categories';
import { categories } from '@api/lib/queries/projects';
import { importPath } from '@api/lib/import/steps';
import { aiProvider } from '@api/lib/ai/provider';
import type { LoadArgs } from '@api/wire';

// 고르기 · 묶기 · 검토 · 만드는 중 · 완료 (한 작업의 모든 것). 지금 상태에 맞지 않는 단계로 오면 맞는 곳으로 보낸다
export async function load({ params, url }: LoadArgs) {
  const v = await requireViewer(url.pathname);
  const d = await importJobDetail(v.id, params.jobId ?? '');
  if (!d) notFound();
  const step = url.pathname.split('/').pop() ?? '';
  const s = d.job.status;
  const ok = s === 'ready' ? ['select', 'organize', 'review'].includes(step) : s === 'processing' ? step === 'processing' : step === 'complete';
  if (!ok) redirect(importPath(d.job));
  const [projects, cats] = await Promise.all([['organize', 'review', 'processing', 'complete'].includes(step) ? myProjectChoices(v.id) : [], step === 'review' ? categories() : []]);
  return { ...d, ai: !!aiProvider(), projects, categories: [...new Set([...INTEREST_CATEGORIES, ...cats.map((c) => c.name)])] };
}

import { requireViewer } from '@api/lib/auth';
import { activeJob, mediaWorks, usageFor } from '@api/lib/media-jobs';
import type { LoadArgs } from '@api/wire';

// New media: ?work= 없으면 작품 고르기 (MED12), 있으면 이미지 · 회전 영상 편집 (MED13 · MED14 · MEDM02)
export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio/media/new');
  if (!sp.work) return { mode: 'pick' as const, works: await mediaWorks(v.id), work: null, usage: null, active: null, creator: v.displayName };
  const [work] = await mediaWorks(v.id, sp.work);
  return { mode: 'edit' as const, works: [], work: work ?? null, usage: await usageFor(v.id), active: await activeJob(v.id), creator: v.displayName };
}

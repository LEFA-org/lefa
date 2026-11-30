import { requireViewer } from '@api/lib/auth';
import { creatorStats, type StatsPeriod } from '@api/lib/stats';
import type { LoadArgs } from '@api/wire';

// Studio › Stats (04-10, Figma ST01): 주인만 본다
export async function load({ sp }: LoadArgs) {
  const v = await requireViewer('/studio/stats');
  const days = ([7, 30, 90] as const).find((d) => String(d) === sp.days) ?? 30;
  return { stats: await creatorStats(v.id, days as StatsPeriod) };
}

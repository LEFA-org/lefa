import { requireStaff } from '@api/lib/auth';
import { periodOf, PERIODS } from '@api/lib/analytics';
import { funnel } from '@api/lib/funnel';
import { mediaFunnel, seriesByOf } from '@api/lib/media-funnel';
import type { LoadArgs } from '@api/wire';

// Ops › Funnel (GLB-10): staff만 (아니면 404). ?days=7|30|90 (기본 30, UTC). 사이트 전체의 수만 — 누가인지는 없다.
// Media Lab 부분 (E-18 · N-13): ?by=day|week (기본 7일은 날, 30 · 90일은 주)
export async function load({ sp }: LoadArgs) {
  await requireStaff();
  const period = periodOf(PERIODS.find((d) => String(d) === sp.days) ?? 30);
  const [site, media] = await Promise.all([funnel(period), mediaFunnel(period, seriesByOf(sp.by, period.days))]);
  return { period, ...site, media };
}

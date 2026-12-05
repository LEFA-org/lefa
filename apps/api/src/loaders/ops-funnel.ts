import { requireStaff } from '@api/lib/auth';
import { periodOf, PERIODS } from '@api/lib/analytics';
import { funnel } from '@api/lib/funnel';
import type { LoadArgs } from '@api/wire';

// Ops › Funnel (GLB-10): staff만 (아니면 404). ?days=7|30|90 (기본 30, UTC). 사이트 전체의 수만 — 누가인지는 없다
export async function load({ sp }: LoadArgs) {
  await requireStaff();
  const period = periodOf(PERIODS.find((d) => String(d) === sp.days) ?? 30);
  return { period, ...(await funnel(period)) };
}

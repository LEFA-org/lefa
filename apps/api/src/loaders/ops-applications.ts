import { requireStaff } from '@api/lib/auth';
import { APPLICATION_TABS, opsApplications, type ApplicationTab } from '@api/lib/founding';
import type { LoadArgs } from '@api/wire';

// Ops › Applications (OPS-A1): staff만. 상태 거르기 · @핸들이나 링크로 찾기 · 라운드 자리
export async function load({ sp }: LoadArgs) {
  await requireStaff();
  const tab = APPLICATION_TABS.find((t) => t === sp.s) ?? ('all' as ApplicationTab);
  return { tab, q: sp.q ?? '', ...(await opsApplications(tab, sp.q ?? '')) };
}

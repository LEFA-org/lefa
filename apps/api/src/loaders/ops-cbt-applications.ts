// Ops › CBT 신청 목록: staff만 (아니면 404). ?s=pending|approved|rejected|all (기본 pending) · ?q=메일이나 메모의 일부. 메일은 운영자에게만 보인다
import { requireStaff } from '@api/lib/auth';
import { APPLICATION_FILTERS, applicationRows, type ApplicationFilter } from '@api/lib/cbt-apply';
import { cbtApplyOn } from '@api/lib/cbt-config';
import type { LoadArgs } from '@api/wire';

export async function load({ sp }: LoadArgs) {
  await requireStaff();
  const filter: ApplicationFilter = APPLICATION_FILTERS.find((f) => f === sp.s) ?? 'pending';
  const q = sp.q ?? '';
  return { filter, q, accepting: cbtApplyOn(), ...(await applicationRows(filter, q)) };
}

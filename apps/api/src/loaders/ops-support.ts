import { requireStaff } from '@api/lib/auth';
import { opsRequests } from '@api/lib/support';
import type { LoadArgs } from '@api/wire';

// Ops › Support (13-11)
export async function load({ sp }: LoadArgs) {
  await requireStaff();
  const tab = (['open', 'waiting', 'closed'] as const).find((t) => t === sp.s) ?? 'open';
  return { tab, ...(await opsRequests(tab)) };
}

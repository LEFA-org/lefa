import { safeNext } from '@api/lib/auth';
import { returnContext } from '@api/lib/queries/returnContext';
import type { LoadArgs } from '@api/wire';

export async function load({ sp }: LoadArgs) {
  const next = safeNext(sp.next);
  return { next, ctx: await returnContext(next) };
}

// Ops › Testers › Applied › 한 건: ?id=<신청 id>. 유입 · 언어 · 동의 · 이전 결정 · 이력. staff만 (아니면 404), 없는 id도 404
import { requireStaff } from '@api/lib/auth';
import { applicationDetail } from '@api/lib/cbt-apply';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

export async function load({ sp }: LoadArgs) {
  await requireStaff();
  return (await applicationDetail(sp.id)) ?? notFound();
}

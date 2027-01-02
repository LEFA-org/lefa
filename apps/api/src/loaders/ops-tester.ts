// Ops › Testers › 한 사람: ?id=<참여 권한 줄 id> (ops-testers 목록의 accessId). 작품 수 · 업로드 상태 · 누락 부품 · 미디어 작업 실패 · 문의 · 피드백 · 이력. 읽기 전용, staff만
import { requireStaff } from '@api/lib/auth';
import { testerSummary } from '@api/lib/ops-dashboard';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

export async function load({ sp }: LoadArgs) {
  await requireStaff();
  return (await testerSummary(sp.id)) ?? notFound();
}

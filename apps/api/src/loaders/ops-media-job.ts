import { requireStaff } from '@api/lib/auth';
import { opsMediaJob } from '@api/lib/media-ops';
import { notFound } from '@api/request';
import type { LoadArgs } from '@api/wire';

// Ops › Media › 작업 하나: 설정 · 오류 코드와 문장 · 시간 · 프로젝트의 id · 상태 · 크기 · 개수 (장면 · 글자 · 파일은 없다). staff만
export async function load({ params }: LoadArgs) {
  await requireStaff();
  const job = await opsMediaJob(params.id ?? '');
  if (!job) notFound();
  return { job };
}

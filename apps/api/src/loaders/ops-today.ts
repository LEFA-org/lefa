// Ops › Today: 처리할 일(항목별 개수 · 가장 오래된 시각) · 테스터 요약 · 최근 7일 업로드 문제 · 최근 메시지. 읽기 전용, staff만 (아니면 404)
import { requireStaff } from '@api/lib/auth';
import { today } from '@api/lib/ops-dashboard';

export async function load() {
  await requireStaff();
  return today();
}

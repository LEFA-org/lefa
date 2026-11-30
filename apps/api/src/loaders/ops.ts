import { requireStaff } from '@api/lib/auth';
import { commerceOn } from '@api/lib/commerce/flag';

// 운영 화면 — staff만 (아니면 404). 신고 · 감사 로그는 늘, 견적 · 주문 · 공급 · 결제 탭은 직접 판매가 켜져 있을 때만
export async function load() {
  await requireStaff();
  return { commerce: commerceOn() };
}

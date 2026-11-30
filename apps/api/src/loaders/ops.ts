import { commerceOn } from '@api/lib/commerce/flag';
import { notFound } from '@api/request';
import { requireStaff } from '@api/lib/auth';

// 운영 화면 — staff만 (아니면 404)
export async function load() {
  if (!commerceOn()) notFound(); // 직접 판매는 꺼져 있다 (lib/commerce/flag)
  await requireStaff();
  return {};
}

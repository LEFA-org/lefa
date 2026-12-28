import { requireStaff } from '@api/lib/auth';
import { adminFeedbacks } from '@api/lib/user-feedback';
import type { LoadArgs } from '@api/wire';

// Ops › Feedback Dashboard: 전체 · 검색 · 거르기
export async function load({ sp }: LoadArgs) {
  await requireStaff();
  const filters = { q: sp.q ?? '', type: sp.type ?? '', category: sp.category ?? '', status: sp.status ?? '', priority: sp.priority ?? '', user: sp.user ?? '' };
  return { filters, ...(await adminFeedbacks(filters)) };
}

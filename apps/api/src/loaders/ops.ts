import { requireStaff } from '@api/lib/auth';

// 운영 화면 — staff만 (아니면 404)
export async function load() {
  await requireStaff();
  return {};
}

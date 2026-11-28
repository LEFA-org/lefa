import { requireStaff } from '@api/lib/auth';
import { opsSuppliers } from '@api/lib/commerce/queries';

export async function load() {
  await requireStaff(); // 레이아웃과 화면 데이터는 함께 읽힌다 — 여기서도 막는다
  return { list: await opsSuppliers() };
}

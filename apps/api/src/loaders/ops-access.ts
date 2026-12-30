// Ops › Access: CBT 참여자 · 초대 · 변경 이력. staff만. 단계와 상관없이 열린다 (CBT를 켜기 전에 권한을 준다)
import { requireStaff } from '@api/lib/auth';
import { accessHistory, accessRows } from '@api/lib/cbt-access';

export async function load() {
  await requireStaff();
  return { rows: await accessRows(), history: await accessHistory() };
}

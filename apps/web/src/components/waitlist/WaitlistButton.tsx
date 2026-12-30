// 대기 신청 버튼 (작업 B가 채운다). entry는 어느 화면에서 열었는지. 채우기 전에는 아무것도 그리지 않는다
import type { WAITLIST_ENTRIES } from '@lefa/db';

export function WaitlistButton(_props: { entry: (typeof WAITLIST_ENTRIES)[number] }) {
  return null;
}

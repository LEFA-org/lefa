import { apiLoader } from '@/lib/api.server';
import type { load } from '@api/loaders/waitlist-confirm';

// 작업 B가 채우는 화면 자리. loader가 404라 아직 열리지 않는다
export const loader = apiLoader<typeof load>('waitlist-confirm');
// 주소에 토큰이 있다 (계약 §1.5)
export const headers = () => ({ 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' });

export default function WaitlistConfirm() {
  return null;
}

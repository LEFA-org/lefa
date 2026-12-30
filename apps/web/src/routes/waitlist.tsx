import { apiLoader } from '@/lib/api.server';
import type { load } from '@api/loaders/waitlist';

// 작업 B가 채우는 화면 자리. loader가 404라 아직 열리지 않는다
export const loader = apiLoader<typeof load>('waitlist');

export default function Waitlist() {
  return null;
}

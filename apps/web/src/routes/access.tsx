import { apiClientLoader } from '@/lib/api';
import type { load } from '@api/loaders/access';

// 작업 A가 채우는 화면 자리. loader가 404라 아직 열리지 않는다
export const clientLoader = apiClientLoader<typeof load>('access');
export { HydrateFallback } from '@/components/PageLoading';

export default function Access() {
  return null;
}

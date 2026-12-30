import { apiClientLoader } from '@/lib/api';
import type { load } from '@api/loaders/ops-access';

// 작업 A가 채우는 화면 자리. loader가 404라 아직 열리지 않는다
export const clientLoader = apiClientLoader<typeof load>('ops-access');
export { HydrateFallback } from '@/components/PageLoading';

export default function OpsAccess() {
  return null;
}

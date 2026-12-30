import { apiClientLoader } from '@/lib/api';
import type { load } from '@api/loaders/studio-project-public';

// 작업 C가 채우는 화면 자리. loader가 404라 아직 열리지 않는다
export const clientLoader = apiClientLoader<typeof load>('studio-project-public');
export { HydrateFallback } from '@/components/PageLoading';

export default function StudioProjectPublic() {
  return null;
}

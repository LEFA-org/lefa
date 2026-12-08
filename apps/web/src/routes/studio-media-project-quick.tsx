// 예전 Quick Create 주소 (/studio/media/projects/:id/quick) → 편집기 하나(/edit, Template 모드)로 넘긴다 (D5). 주소의 다른 값은 그대로.
// 남의 것 · 없는 것 · MEDIA_LAB_V2 꺼짐은 넘어간 편집기의 로더가 404로 답한다
import { redirect, type ClientLoaderFunctionArgs } from 'react-router';

export const clientLoader = ({ params, request }: ClientLoaderFunctionArgs) => {
  const q = new URL(request.url).searchParams; q.delete('mode');
  throw redirect(`/studio/media/projects/${params.id ?? ''}/edit${q.size ? `?${q}` : ''}`);
};
export { HydrateFallback } from '@/components/PageLoading';
export default function QuickRedirect() { return null; }

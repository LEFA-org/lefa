// Media Lab v2 · 편집기 (D5 한 화면, /studio/media/projects/:id/edit). Template 모드가 기본, ?mode=fine이면 Fine-tune. ?export=1이면 내보내기 패널.
// 주인만 (남의 것 · 없는 것은 404), MEDIA_LAB_V2가 꺼져 있으면 404 (로더가). 화면 전체 — Studio 사이드바 · 머리 없이, 어두운 편집기 테마 하나.
// 예전 /quick은 여기(Template)로, /export는 내보내기 패널이 생기면 여기(?export=1)로 넘어온다. 껍데기 · 상태 · 자리는 components/media/editor-shell
import type { ShouldRevalidateFunctionArgs } from 'react-router';
import { useLoaderData } from 'react-router';
import { BrandContext } from '@/components/media/BrandApply';
import { EditorShell } from '@/components/media/editor-shell/EditorShell';
import { StudioPhoneNotice } from '@/components/studio/StudioPhoneNotice';
import { apiClientLoader } from '@/lib/api';
import { useMediaOpened } from '@/lib/events';
import { studioTitle } from '@/lib/meta';
import type { load } from '@api/loaders/studio-media-project-edit';

export const clientLoader = apiClientLoader<typeof load>('studio-media-project-edit');
export { HydrateFallback } from '@/components/PageLoading';
// 화면 전체 경로라 Studio 틀의 오류 화면이 없다 — 404(남의 것 · 없는 것 · 꺼짐)를 여기서 그린다 (root까지 올라가면 앱 틀이 사라진다)
export { ErrorPage as ErrorBoundary } from '@/components/ErrorPage';
export const meta = () => studioTitle('Media editor');

/** 모드 · 내보내기 패널만 바뀌면 다시 읽지 않는다 — 고치던 것 · 3D 미리보기가 그대로 남는다 */
const SHELL_PARAMS = ['mode', 'export', 'job', 'points', 'tour'];
export function shouldRevalidate({ currentUrl, nextUrl, formMethod, defaultShouldRevalidate }: ShouldRevalidateFunctionArgs) {
  const rest = (u: URL) => { const q = new URLSearchParams(u.search); for (const k of SHELL_PARAMS) q.delete(k); return q.toString(); };
  if (!formMethod && currentUrl.pathname === nextUrl.pathname && currentUrl.search !== nextUrl.search && rest(currentUrl) === rest(nextUrl)) return false;
  return defaultShouldRevalidate;
}

export default function MediaEditorRoute() {
  const d = useLoaderData<typeof clientLoader>();
  useMediaOpened(d.project.id); // 퍼널: 열기 · 다시 열기
  // 다른 프로젝트(복제본)로 가면 상태를 새로. 브랜드 프리셋은 Scene · Text 패널 · Template의 "Use this kit"가 읽는다
  // 편집기는 컴퓨터에서 쓰기 좋아서 휴대폰으로 열면 안내한다 (Studio의 다른 화면에는 띄우지 않는다 — 작품 등록은 폰에서도 끝낼 수 있어야 한다)
  return <><BrandContext.Provider value={{ projectId: d.project.id, presets: d.brands }}><EditorShell key={d.project.id} d={d} /></BrandContext.Provider><StudioPhoneNotice /></>;
}

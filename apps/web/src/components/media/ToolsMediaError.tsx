// /tools/media* 화면의 오류 경계: Media Lab이 꺼져 있으면 "준비 중" 안내, 켜져 있으면 없는 주소(없는 템플릿 등)는 사이트 틀 안의 "Page not found".
// 그 밖은 위(루트) 경계로 넘긴다 — 404를 다시 던지면 서버 렌더가 실패해 500이 됐다
import { isRouteErrorResponse, useRouteError } from 'react-router';
import { NotFound } from '@/components/NotFound';
import { useRoot } from '@/lib/root';
import { MediaComingSoon } from './MediaComingSoon';

export function ToolsMediaError() {
  const e = useRouteError(); const { mediaLab } = useRoot();
  if (isRouteErrorResponse(e) && e.status === 404) return mediaLab ? <NotFound /> : <MediaComingSoon />;
  throw e;
}

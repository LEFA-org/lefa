// /tools/media* 화면의 오류 경계: Media Lab이 꺼져 있으면 "준비 중" 안내, 그 밖은 위(루트) 경계로 넘긴다
import { isRouteErrorResponse, useRouteError } from 'react-router';
import { useRoot } from '@/lib/root';
import { MediaComingSoon } from './MediaComingSoon';

export function ToolsMediaError() {
  const e = useRouteError(); const { mediaLab } = useRoot();
  if (!mediaLab && isRouteErrorResponse(e) && e.status === 404) return <MediaComingSoon />;
  throw e;
}

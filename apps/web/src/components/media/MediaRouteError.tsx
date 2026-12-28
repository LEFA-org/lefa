// Studio › Media 화면의 오류 (D4 MLST "No access" · 연결이 끊김). Studio 틀(사이드바) 안에서 그린다 — 오류가 레이아웃까지 올라가 틀이 사라지지 않게.
// 404(없는 것 · 남의 것 · 지운 것)는 하나의 문구 — 남의 프로젝트가 있는지 드러내지 않는다. 그 밖(오프라인 · 서버 오류)은 다시 읽기를 건넨다.
// MEDIA_LAB=0이면 "준비 중" 안내(MediaComingSoon). MEDIA_LAB_V2가 꺼져 있으면 새 경로는 없는 주소 — 늘 쓰던 "Page not found" 그대로
import { CloudOff, Lock } from 'lucide-react';
import { isRouteErrorResponse, useRouteError } from 'react-router';
import { Button, EmptyState } from 'ultima-ds';
import { FeedbackButton } from '@/components/feedback/Feedback';
import { LinkButton } from '@/components/LinkButton';
import { NotFound } from '@/components/NotFound';
import { useT } from '@/lib/i18n';
import { useRouter } from '@/lib/navigation';
import { useRoot } from '@/lib/root';
import { MediaComingSoon } from './MediaComingSoon';

export function MediaRouteError() {
  const e = useRouteError(); const t = useT(); const router = useRouter(); const { mediaLab, mediaV2 } = useRoot();
  const missing = isRouteErrorResponse(e) && (e.status === 404 || e.status === 403);
  if (missing && !mediaLab) return <MediaComingSoon />; // MEDIA_LAB=0: 준비 중 안내
  if (missing && !mediaV2) return <NotFound />;
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  return (
    <div className="lf-stack lf-mv2" data-testid="media-error" data-kind={missing ? 'no-access' : offline ? 'offline' : 'failed'}>
      {missing ? (
        <EmptyState icon={<Lock size={20} />} title={t('You can’t open this project')}
          description={t('It may have been deleted, or it belongs to another account. Private projects, models, exports and jobs can only be opened by their owner.')}
          actions={<LinkButton href="/studio/media" variant="primary">{t('Back to my Media')}</LinkButton>} />
      ) : (
        <EmptyState icon={<CloudOff size={20} />} title={offline ? t('You’re offline') : t('This page didn’t load')}
          description={offline ? t('Your projects are safe. Connect to the internet and try again.') : t('Your projects are safe. Try again in a moment.')}
          actions={<><Button variant="primary" onClick={() => router.refresh()}>{t('Try again')}</Button><LinkButton href="/studio/media">{t('Back to my Media')}</LinkButton><FeedbackButton variant="button" type="bug" /></>} />
      )}
    </div>
  );
}

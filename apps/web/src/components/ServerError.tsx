import { useEffect } from 'react';
import { FeedbackButton } from '@/components/feedback/Feedback';
import { noteError } from '@/lib/feedback-log';
import { useT } from '@/lib/i18n';

// 화면을 그리다 서버 쪽에서 실패했을 때
export function ServerError() {
  const t = useT();
  useEffect(() => { noteError(`page failed: ${location.pathname}`, 'page_failed'); }, []);
  return (
    <main className="lf-page lf-stack" style={{ alignItems: 'center', textAlign: 'center', paddingTop: 96 }}>
      <h1 className="lf-h2">{t('Something went wrong')}</h1>
      <FeedbackButton variant="button" type="bug" />
      <p className="lf-caption">{t('Try again in a moment. If it keeps happening, contact {email}.', { email: 'help@lefa.kr' })}</p>
    </main>
  );
}

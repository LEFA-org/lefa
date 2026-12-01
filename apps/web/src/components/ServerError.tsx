import { useT } from '@/lib/i18n';

// 화면을 그리다 서버 쪽에서 실패했을 때
export function ServerError() {
  const t = useT();
  return (
    <main className="lf-page lf-stack" style={{ alignItems: 'center', textAlign: 'center', paddingTop: 96 }}>
      <h1 className="lf-h2">{t('Something went wrong')}</h1>
      <p className="lf-caption">{t('Try again in a moment. If it keeps happening, contact {email}.', { email: 'help@lefa.kr' })}</p>
    </main>
  );
}

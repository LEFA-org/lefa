import { CircleCheck } from 'lucide-react';
import { LinkButton } from '@/components/LinkButton';
import { useT } from '@/lib/i18n';
import { title } from '@/lib/meta';

export const meta = () => title('Account deleted');

// 탈퇴 뒤 (Figma A02. Account deleted) — 로그아웃된 상태로 온다
export default function AccountDeleted() {
  const t = useT();
  return (
    <main className="lf-page lf-goodbye">
      <section className="lf-panel lf-stack lf-goodbye__box">
        <CircleCheck size={32} className="lf-goodbye__icon" aria-hidden />
        <h1 className="lf-title">{t('Your account is deleted')}</h1>
        <p className="lf-caption">{t('Everything you shared is gone from Lefa. Order records stay for 5 years with your details hidden. Thanks for building with us.')}</p>
        <div><LinkButton href="/explore" variant="primary">{t('Back to Lefa')}</LinkButton></div>
      </section>
    </main>
  );
}
